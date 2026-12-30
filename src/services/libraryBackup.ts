import { db, type LibraryEntry, type QuickNote } from './db';
import { baseName } from './drop';
import { folderPrefix } from './related';
import { noteTitle } from './notes';

const format = 'melani-library';
type Entry = { name: string; content: string } & (
  { group: number; pinned?: never } | { pinned: boolean; group?: never; day?: string }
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
  for (const { id, content, pinned } of notes) {
    const daily = id.startsWith('daily:') ? { day: id.slice(6) } : {};
    entries.push({ name: noteTitle(content), content, pinned, ...daily });
  }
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
      const note = { name: noteTitle(entry.content), content: entry.content, pinned: entry.pinned };
      if (entry.day === undefined) return note;
      if (typeof entry.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) ||
          !Number.isFinite(Date.parse(entry.day)) || new Date(entry.day).toISOString().slice(0, 10) !== entry.day) {
        throw new Error('Invalid daily note date.');
      }
      return { ...note, day: entry.day };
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
  for (const entry of entries) {
    const { group, name, content, pinned } = entry;
    if (pinned !== undefined) {
      const id = entry.day ? 'daily:' + entry.day : crypto.randomUUID();
      notes.push({ id, content, pinned, updatedAt });
      continue;
    }
    if (!groups.has(group)) groups.set(group, crypto.randomUUID());
    copies.push({ path: 'browser/' + groups.get(group) + '/' + name, content, updatedAt });
  }
  // An explicit transaction rolls back even the successful inserts on a failed bulkAdd.
  await db.transaction('rw', db.library, db.notes, async () => {
    // Preserve an existing daily note. Additional copies are ordinary quick notes.
    const days = new Set(await db.notes.where('id').startsWith('daily:').primaryKeys());
    for (const note of notes) {
      if (!note.id.startsWith('daily:')) continue;
      if (days.has(note.id)) note.id = crypto.randomUUID();
      else days.add(note.id);
    }
    await db.notes.bulkAdd(notes);
    await db.library.bulkAdd(copies);
  });
}
