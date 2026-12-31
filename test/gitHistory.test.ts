import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitHistory, gitRevision } from '../src-electron/services/gitHistory';

it('reads literal nested filenames and committed blobs without changing pending edits', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'melani-git-'));
  try {
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
      '-c', 'commit.gpgSign=false', '-c', 'core.autocrlf=false', ...args], { cwd: dir });
    git('init', '-q');
    await mkdir(join(dir, 'Sub folder'));
    const path = join(dir, 'Sub folder', '-[α].md');
    for (const value of ['First', 'Second']) {
      await writeFile(path, value + '\n');
      git('add', '.');
      git('commit', '-qm', value);
    }
    await writeFile(path, 'Pending');
    const log = await gitHistory({ path });
    expect(log.map(v => v.subject)).toEqual(['Second', 'First']);
    expect(await gitRevision({ path, commit: log[1]!.commit })).toBe('First\n');
    expect(await readFile(path, 'utf8')).toBe('Pending');
    expect(await gitHistory({ path: join(dir, 'untracked.md') })).toEqual([]);
    await expect(gitRevision({ path, commit: 'HEAD' })).rejects.toThrow('Invalid');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

import {gitChange,localBranches} from '../src-electron/services/gitHistory';
it('commits only the tracked file, preserves other staged changes and switches clean branches',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'melani-branches-'));
 try{
   const git=(...args:string[])=>execFileSync('git',args,{cwd:dir}).toString();
   git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.org');git('config','commit.gpgSign','false');
   const path=join(dir,'a.md'),other=join(dir,'b.md');
   await writeFile(path,'one');await writeFile(other,'two');git('add','.');git('commit','-qm','start');
   await gitChange({path,action:'create',value:'draft'});
   await writeFile(other,'staged');git('add','b.md');await writeFile(path,'three');
   await gitChange({path,action:'commit',value:'first only'});
   expect(git('diff','--cached','--name-only').trim()).toBe('b.md');
   await expect(gitChange({path,action:'switch',value:'draft'})).rejects.toThrow('pending');
   git('commit','-qm','second');
   await gitChange({path,action:'switch',value:'draft'});
   expect((await localBranches({path})).find(b=>b.current)?.name).toBe('draft');
   expect(await readFile(path,'utf8')).toBe('one');
 }finally{await rm(dir,{recursive:true,force:true});}
});
