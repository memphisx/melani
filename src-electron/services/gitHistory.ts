import { execFile } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { promisify } from 'node:util';
import type { GitRevision } from '../../src-shared/host-api';

const run = promisify(execFile);

// Invoke the local Git executable directly. Limit both
// runtime and output for large repositories. Git resolves ./ relative to cwd.
async function git(path: string, args: string[], maxBuffer: number) {
  try {
    const { stdout } = await run('git', [
      '--no-pager', '--literal-pathspecs', '--no-optional-locks', '--no-replace-objects',
      '-c', 'core.fsmonitor=false', ...args,
    ], {
      cwd: dirname(path), windowsHide: true, timeout: 10000, maxBuffer,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1' },
    });
    return stdout;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') throw new Error('Git or the document folder is unavailable.');
    if (code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') throw new Error('Git result is too large to display.');
    if (['commit','switch','branch','check-ref-format','ls-files'].includes(args[0]!))throw Error('Git operation failed. Check the branch name, tracked files and local Git configuration.');
    throw new Error('Cannot read Git history. Check that the file belongs to a local repository with commits.');
  }
}

export async function gitHistory({ path }: { path: string }): Promise<GitRevision[]> {
  const log = await git(path, ['log', '--no-show-signature', '--no-renames', '--diff-filter=AMT',
    '--max-count=100', '--format=%H%x00%ct%x00%s', '--', basename(path)], 1024 * 1024);
  return log.split('\n').filter(Boolean).map(line => {
    const [commit, seconds, subject] = line.split('\0');
    return { commit: commit!, ts: Number(seconds) * 1000, subject: subject ?? '' };
  });
}

export async function gitRevision({ path, commit }: { path: string; commit: string }) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) throw new Error('Invalid commit ID.');
  const content = await git(path, ['cat-file', 'blob', commit + ':./' + basename(path)], 4 * 1024 * 1024);
  if (content.includes('\0')) throw new Error('This revision contains binary data.');
  return content;
}

export async function localBranches({path}:{path:string}){
  const list=await git(path,['branch','--list','--format=%(HEAD)%(refname:short)'],512*1024);
  return list.trimEnd().split('\n').filter(Boolean).map(line=>({name:line.slice(1),current:line[0]==='*'}));
}

export async function gitChange(request:import('../../src-shared/host-api').Req<'git:change'>){
  const {path,action,value}=request;
  if(!value.trim()||value.length>500||/[\r\n\0]/.test(value))throw Error('Enter a single line of text.');
  if(action==='commit'){
    if(!/\.(md|markdown|mdx|txt)$/i.test(path))throw Error('Choose a Markdown or text document.');
    const tracked=await git(path,['ls-files','--error-unmatch','--',basename(path)],8192);
    if(!tracked)throw Error('Choose a tracked document.');
    if(await git(path,['diff','--cached','--name-only','--',basename(path)],8192))throw Error('This file already has staged changes. Finish the pending commit first.');
    await git(path,['commit','--only','-m',value,'--',basename(path)],256*1024);
    return;
  }
  if(!/^[\p{L}\d_][\p{L}\d_.\/-]*$/u.test(value))throw Error('Use a local branch name without spaces.');
  await git(path,['check-ref-format','--branch',value],8192);
  if(action==='create'){await git(path,['branch','--',value],8192);return;}
  if(action!=='switch'||!(await localBranches({path})).some(b=>b.name===value))throw Error('Select a local branch.');
  if((await git(path,['status','--porcelain','--untracked-files=normal'],256*1024)).trim())throw Error('Commit or move pending files before switching branches.');
  await git(path,['switch','--no-guess','--no-overwrite-ignore','--',value],256*1024);
}
