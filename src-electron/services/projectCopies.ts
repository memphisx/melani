import { cp, lstat, mkdtemp, realpath, rename, rm, writeFile, readFile } from 'node:fs/promises';
import { join, relative, isAbsolute, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Req } from '../../src-shared/host-api';

function contains(parent: string, path: string) {
  const child = relative(parent, path);
  return !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep);
}
export async function copyProject({ root, folder, restore, drafts }: Req<'backup:project'>) {
  const source = await realpath(root),
    destination = await realpath(folder);
  if (contains(source, destination)) throw Error('Choose a destination outside the source folder.');
  const tree = restore ? join(source, 'project') : source;
  if (restore && (await readFile(join(source, 'melani-backup.txt'), 'utf8')) !== 'melani-project-1')
    throw Error('Select a Melani project backup.');
  if (!(await lstat(tree)).isDirectory()) throw Error('Choose a project folder.');
  const stage = await mkdtemp(join(destination, '.melani-staging-'));
  const target = join(
    destination,
    (restore ? 'Restored-' : 'Melani-') +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '-' +
      randomUUID().slice(0, 8),
  );
  let skipped = 0;
  try {
    await cp(tree, join(stage, 'project'), {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      filter: async (p) => {
        const info = await lstat(p);
        if (info.isDirectory() || info.isFile()) return true;
        skipped++;
        return false;
      },
    });
    if (!restore) {
      if (drafts?.length) await writeFile(join(stage, 'drafts.zip'), drafts, { flag: 'wx', mode: 0o600 });
      await writeFile(join(stage, 'melani-backup.txt'), 'melani-project-1', { flag: 'wx' });
    }
    await rename(restore ? join(stage, 'project') : stage, target);
    return { path: target, skipped };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
