import { db, type LibraryEntry, type QuickNote } from './db';
import { baseName } from './drop';
import { folderPrefix } from './related';

import { noteTitle } from './notes';

const format = 'melani-library';
type Entry = { name: string; content: string } & (
  { group: number; pinned?: never } | { pinned: boolean; group?: never }
);

// The local parent directory is a private library ID. Export only the grouping.
export async function backupLibrary() {
  const groups = new Map<string, number>();
  const [files, notes] = await db.transaction('r', db.library, db.notes, () =>
    Promise.all([db.library.toArray(), db.notes.toArray()]));
  const entries: Entry[] = files.map(({ path, content }) => {
    const folder = folderPrefix(path);
    if (!groups.has(folder)) groups.set(folder, groups.size);
    return { group: groups.get(folder)!, name: baseName(path), content };
  });
  for (const { content, pinned } of notes) entries.push({ name: noteTitle(content), content, pinned });
  if (!entries.length) throw new Error('There are no saved files to back up.');
  return JSON.stringify({ format, version: notes.length ? 2 : 1, entries });
}

export function parseBackup(text: string): Entry[] {
  const data = JSON.parse(text);
  if (data?.format !== format || ![1, 2].includes(data.version) || !Array.isArray(data.entries) || !data.entries.length) {
    throw new Error('Choose a Melani library backup.');
  }
  const seen = new Set<string>();
  return data.entries.map((entry: Entry) => {
    if (data.version === 2 && typeof entry?.pinned === 'boolean' && entry.group === undefined && typeof entry.content === 'string') {
      return { name: noteTitle(entry.content), content: entry.content, pinned: entry.pinned };
    }
    if (!entry || entry.pinned !== undefined || entry.group === undefined || !Number.isSafeInteger(entry.group) || entry.group < 0 ||
        typeof entry.name !== 'string' || !entry.name.trim() || /[\\/\x00]/.test(entry.name) ||
        ['.', '..'].includes(entry.name) || typeof entry.content !== 'string') {
      throw new Error('Invalid library entry. No files were restored.');
    }
    const key = entry.group + '/' + entry.name;
    if (seen.has(key)) throw new Error('Duplicate file in backup. No files were restored.');
    seen.add(key);
    return { group: entry.group, name: entry.name, content: entry.content };
  });
}

export async function restoreLibrary(entries: Entry[]) {
  const groups = new Map<number, string>();
  const updatedAt = Date.now();
  const copies: LibraryEntry[] = [];
  const notes: QuickNote[] = [];
  for (const { group, name, content, pinned } of entries) {
    if (pinned !== undefined) {
      notes.push({ id: crypto.randomUUID(), content, pinned, updatedAt });
      continue;
    }
    if (!groups.has(group)) groups.set(group, crypto.randomUUID());
    copies.push({ path: 'browser/' + groups.get(group) + '/' + name, content, updatedAt });
  }
  // An explicit transaction rolls back even the successful inserts on a failed bulkAdd.
  await db.transaction('rw', db.library, db.notes, async () => {
    await db.notes.bulkAdd(notes);
    await db.library.bulkAdd(copies);
  });
}
