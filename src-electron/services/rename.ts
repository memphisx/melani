import { link, lstat, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';

// Reserve all destinations before removing any source. link() fails on an
// existing destination, even if it appeared after the user reviewed the list.
export async function renameFiles(moves: { from: string; to: string }[]) {
  const reserved: { from: string; to: string; dev: number; ino: number }[] = [];
  const same = async (path: string, entry: typeof reserved[number]) => {
    const info = await lstat(path);
    return info.dev === entry.dev && info.ino === entry.ino;
  };
  let removed = 0;
  try {
    for (const { from, to } of moves) {
      const info = await lstat(from);
      if (dirname(from) !== dirname(to) || !info.isFile() || info.nlink !== 1) {
        throw new Error('Cannot safely rename ' + from);
      }
      await link(from, to);
      reserved.push({ from, to, dev: info.dev, ino: info.ino });
    }
    for (const entry of reserved) {
      if (!await same(entry.from, entry) || !await same(entry.to, entry)) throw new Error('File changed during rename.');
      await unlink(entry.from);
      removed++;
    }
  } catch (error) {
    const failed: string[] = [];
    for (const [i, entry] of reserved.entries()) {
      try {
        if (!await same(entry.to, entry)) throw new Error();
        if (i < removed) await link(entry.to, entry.from);
        if (!await same(entry.from, entry)) throw new Error();
        await unlink(entry.to);
      } catch { failed.push(entry.to); }
    }
    if (failed.length) throw new Error('Rename interrupted. Check these files before continuing: ' + failed.join(', '));
    throw error;
  }
}
