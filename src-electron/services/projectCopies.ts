import {
  cp,
  lstat,
  mkdtemp,
  realpath,
  rename,
  rm,
  writeFile,
  readFile,
  readdir,
  mkdir,
  copyFile,
  utimes,
} from 'node:fs/promises';
import { constants, createReadStream } from 'node:fs';
import { join, relative, isAbsolute, sep, dirname } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import type { Req } from '../../src-shared/host-api';

function contains(parent: string, path: string) {
  const child = relative(parent, path);
  return !isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep);
}
async function digest(path: string) {
  const h = createHash('sha256');
  for await (const part of createReadStream(path)) h.update(part);
  return h.digest('hex');
}
const marker = 'melani-project-1';
async function checkBackup(path: string) {
  if (
    (await readFile(join(path, 'melani-backup.txt'), 'utf8')) !== marker ||
    !(await lstat(join(path, 'project'))).isDirectory()
  )
    throw Error('Select a Melani project backup.');
}
export async function backupEntries({ root }: { root: string }) {
  await checkBackup(root);
  return (await readdir(join(root, 'project'), { withFileTypes: true }))
    .filter((e) => e.isFile() || e.isDirectory())
    .map((e) => e.name)
    .sort();
}
async function earlier(destination: string, project: string) {
  const matches: string[] = [];
  for (const entry of await readdir(destination, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^Melani-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[0-9a-f]{8}$/.test(entry.name))
      continue;
    const path = join(destination, entry.name);
    try {
      await checkBackup(path);
      if ((await readFile(join(path, 'project-id'), 'utf8')) === project) matches.push(path);
    } catch {
      /* Unrelated, incomplete or legacy backups stay untouched. */
    }
  }
  return matches.sort().reverse();
}
export async function copyProject(
  { root, folder, restore, drafts, selection, retain, incremental }: Req<'backup:project'>,
  trash?: (path: string) => Promise<void>,
) {
  const source = await realpath(root),
    destination = await realpath(folder);
  if (contains(source, destination)) throw Error('Choose a destination outside the source folder.');
  const tree = restore ? join(source, 'project') : source;
  if (restore) await checkBackup(source);
  if (!(await lstat(tree)).isDirectory()) throw Error('Choose a project folder.');
  if (
    selection &&
    (!restore || !selection.length || selection.some((s) => !s || s === '.' || s === '..' || s.includes(sep)))
  )
    throw Error('Select files or folders to restore.');
  const project = createHash('sha256').update(source).digest('hex');
  const older = !restore && (retain || incremental) ? await earlier(destination, project) : [];
  const previous = incremental && older[0] ? join(older[0], 'project') : undefined;
  const stage = await mkdtemp(join(destination, '.melani-staging-'));
  const target = join(
    destination,
    (restore ? 'Restored-' : 'Melani-') +
      new Date().toISOString().replace(/[:.]/g, '-') +
      '-' +
      randomUUID().slice(0, 8),
  );
  const output = join(stage, 'project');
  let skipped = 0,
    reused = 0,
    expired = 0,
    retentionFailed = false;
  try {
    await cp(tree, output, {
      recursive: true,
      force: false,
      errorOnExist: true,
      preserveTimestamps: true,
      filter: async (path) => {
        const rel = relative(tree, path);
        if (selection && rel && !selection.includes(rel.split(sep)[0]!)) return false;
        const info = await lstat(path);
        if (info.isDirectory()) return true;
        if (!info.isFile()) {
          skipped++;
          return false;
        }
        if (previous) {
          const candidate = join(previous, rel),
            next = join(output, rel);
          try {
            const old = await lstat(candidate);
            if (
              old.isFile() &&
              old.size === info.size &&
              old.mode === info.mode &&
              Math.abs(old.mtimeMs - info.mtimeMs) < 2 &&
              contains(previous, await realpath(candidate)) &&
              (await digest(candidate)) === (await digest(path))
            ) {
              await mkdir(dirname(next), { recursive: true });
              // A copy-on-write clone stays independent even if someone edits a snapshot.
              await copyFile(candidate, next, constants.COPYFILE_FICLONE_FORCE | constants.COPYFILE_EXCL);
              await utimes(next, info.atime, info.mtime);
              reused++;
              return false;
            }
          } catch {
            /* Missing previous file or no clone support. Copy the source normally. */
          }
        }
        return true;
      },
    });
    if (!restore) {
      if (drafts?.length) await writeFile(join(stage, 'drafts.zip'), drafts, { flag: 'wx', mode: 0o600 });
      await writeFile(join(stage, 'project-id'), project, { flag: 'wx' });
      await writeFile(join(stage, 'melani-backup.txt'), marker, { flag: 'wx' });
    }
    await rename(restore ? output : stage, target);
    if (!restore && trash && retain && [3, 7, 30].includes(retain)) {
      for (const path of older.slice(retain - 1)) {
        if (contains(path, source)) continue;
        try {
          await trash(path);
          expired++;
        } catch {
          retentionFailed = true;
          break;
        }
      }
    }
    return { path: target, skipped, reused, expired, retentionFailed };
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
