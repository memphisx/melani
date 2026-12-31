import { it, expect } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { copyProject } from '../src-electron/services/projectCopies';
it('preserves hidden metadata and binary assets, restores separately and rejects nested destinations', async () => {
  const base = await mkdtemp(join(tmpdir(), 'melani-copy-'));
  try {
    const root = join(base, 'book'),
      folder = join(base, 'copies');
    await mkdir(join(root, 'assets'), { recursive: true });
    await mkdir(folder);
    await writeFile(join(root, '.settings'), 'old');
    await writeFile(join(root, 'assets', 'a.bin'), new Uint8Array([0, 255]));
    await expect(copyProject({ root, folder: join(root, 'assets'), restore: false })).rejects.toThrow('outside');
    const result = await copyProject({ root, folder, restore: false });
    await writeFile(join(root, '.settings'), 'new');
    const restored = await copyProject({ root: result.path, folder: base, restore: true });
    expect(await readFile(join(restored.path, '.settings'), 'utf8')).toBe('old');
    expect([...(await readFile(join(restored.path, 'assets', 'a.bin')))]).toEqual([0, 255]);
    expect(await readFile(join(root, '.settings'), 'utf8')).toBe('new');
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
