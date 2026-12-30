import { execFile } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { promisify } from 'node:util';
import type { GitRevision } from '../../src-shared/host-api';

const run = promisify(execFile);

// No shell, network fetch, working-tree changes or checkout filters. Limit both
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
