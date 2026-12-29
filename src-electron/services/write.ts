import { chmod, link, open, readFile, realpath, rename, stat, unlink, mkdir, lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Req } from '../../src-shared/host-api';

async function existing(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

/** Stage on the destination volume. Never truncate the previous revision. */
export async function writeDocument({ path, content, expected }: Req<'fs:writeFile'>) {
  const entry = await existing(path);
  const target = entry?.isSymbolicLink() ? await realpath(path) : path;
  const info = entry?.isSymbolicLink() ? await stat(target) : entry;
  if (info && (!info.isFile() || info.nlink > 1 || !(info.mode & 0o222))) {
    throw new Error('Cannot safely replace this file. Save a copy instead.');
  }
  const dir = dirname(target);
  if (!info) await mkdir(dir, { recursive: true });
  const temp = join(dir, '.mm-' + randomUUID() + '.tmp');
  const file = await open(temp, 'wx', 0o600);
  try {
    try {
      await file.writeFile(content, 'utf8');
      if (info) await chmod(temp, info.mode & 0o777);
      await file.sync();
    } finally {
      await file.close();
    }
    if (typeof expected === 'string' && (!info || await readFile(target, 'utf8') !== expected)) {
      throw new Error('The file changed on disk. Your edits are still open. Save a copy or reload.');
    }
    if (expected === null || !info) {
      // Publish a new name exclusively, including restores and explorer creation.
      await link(temp, target);
    } else {
      await rename(temp, target);
    }
  } finally {
    await unlink(temp).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') console.warn('Could not remove temporary document', error);
    });
  }
}
