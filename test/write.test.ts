import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtemp, readFile, writeFile, readdir, rm, stat, symlink, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeDocument } from '../src-electron/services/write';

let dir: string;
let path: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mm-write-'));
  path = join(dir, 'note.md');
  await writeFile(path, 'initial');
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

it('replaces a revision without leaving staging files', async () => {
  await chmod(path, 0o640);
  await writeDocument({ path, expected: 'initial', content: 'Καλημέρα' });
  expect(await readFile(path, 'utf8')).toBe('Καλημέρα');
  if (process.platform !== 'win32') expect((await stat(path)).mode & 0o777).toBe(0o640);
  expect(await readdir(dir)).toEqual(['note.md']);
});

it('keeps the current revision on a conflict or exclusive-create failure', async () => {
  for (const expected of ['outdated', null]) {
    await expect(writeDocument({ path, expected, content: 'mine' })).rejects.toThrow();
    expect(await readFile(path, 'utf8')).toBe('initial');
    expect(await readdir(dir)).toEqual(['note.md']);
  }
});

it('creates a missing directory and restores a deleted document', async () => {
  const restored = join(dir, 'sub', 'restored.md');
  await writeDocument({ path: restored, content: 'recover', expected: null });
  expect(await readFile(restored, 'utf8')).toBe('recover');
});

it.skipIf(process.platform === 'win32')('retains a symbolic link when saving through it', async () => {
  const alias = join(dir, 'alias.md');
  await symlink(path, alias);
  await writeDocument({ path: alias, content: 'edited', expected: 'initial' });
  expect(await readFile(path, 'utf8')).toBe('edited');
});
