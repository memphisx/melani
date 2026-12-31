import { renameFiles } from '../src-electron/services/rename';
import { vi, afterEach, beforeEach, expect, it } from 'vitest';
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

it('leaves all sources intact if a later rename destination is taken', async () => {
  const child = join(dir, 'note.review.md');
  const next = join(dir, 'next.md');
  const taken = join(dir, 'next.review.md');
  await writeFile(child, 'original');
  await writeFile(taken, 'other');
  await expect(renameFiles([{ from: path, to: next }, { from: child, to: taken }])).rejects.toThrow();
  expect(await readFile(path, 'utf8')).toBe('initial');
  expect(await readFile(child, 'utf8')).toBe('original');
  expect(await readFile(taken, 'utf8')).toBe('other');
  expect(await readdir(dir)).not.toContain('next.md');
  expect((await stat(path)).nlink).toBe(1);
});

it('allows only one of many concurrent writers to replace the same revision', async () => {
  const results = await Promise.allSettled(Array.from({length: 24}, (_, i) =>
    writeDocument({path, expected: 'initial', content: String(i)})));
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const expected = String(results.findIndex(r => r.status === 'fulfilled'));
  expect(await readFile(path, 'utf8')).toBe(expected);
  await writeDocument({path, expected, content: 'next'});
  expect(await readdir(dir)).toEqual(['note.md']);
});

it('preserves the old revision and cleans staging when a flush runs out of space', async () => {
  const { open } = await import('node:fs/promises');
  const handle = await open(path, 'r');
  const prototype = Object.getPrototypeOf(handle);
  await handle.close();
  const sync = vi.spyOn(prototype, 'sync').mockRejectedValueOnce(Object.assign(new Error('disk full'), { code: 'ENOSPC' }));
  try {
    await expect(writeDocument({path, expected:'initial', content:'lost'})).rejects.toMatchObject({code:'ENOSPC'});
    expect(await readFile(path,'utf8')).toBe('initial');
    expect(await readdir(dir)).toEqual(['note.md']);
  } finally { sync.mockRestore(); }
});
