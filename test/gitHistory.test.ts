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
