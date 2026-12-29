import { writeDocument } from './write';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { shell } from 'electron';
import type { FileNode, FileStat } from '../../src-shared/host-api';

const IGNORED = new Set(['.git', 'node_modules', '.DS_Store']);

export const fsService = {
  readFile: ({ path: p }: { path: string }) => fsp.readFile(p, 'utf8'),
  writeFile: writeDocument,
  stat: async ({ path: p }: { path: string }): Promise<FileStat | null> => {
    try {
      const s = await fsp.stat(p);
      return { path: p, isDir: s.isDirectory(), size: s.size, mtimeMs: s.mtimeMs };
    } catch {
      return null;
    }
  },
  readDir: async ({ path: p }: { path: string }): Promise<FileNode[]> => {
    const entries = await fsp.readdir(p, { withFileTypes: true });
    return entries
      .filter((e) => !IGNORED.has(e.name) && (e.isFile() || e.isDirectory()))
      .map((e) => ({ name: e.name, path: path.join(p, e.name), isDir: e.isDirectory() }))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
  },
  rename: ({ from, to }: { from: string; to: string }) => fsp.rename(from, to),
  trash: ({ path: p }: { path: string }) => shell.trashItem(p),
  mkdir: async ({ path: p }: { path: string }) => {
    await fsp.mkdir(p, { recursive: true });
  },
};
