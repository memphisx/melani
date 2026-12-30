import { db, type LibraryEntry } from './db';
import { baseName } from './drop';
import { folderPrefix } from './related';

const format = 'melani-library';
interface Entry { group: number; name: string; content: string }

// The local parent directory is a private library ID. Export only the grouping.
export async function backupLibrary() {
  const groups = new Map<string, number>();
  const entries = (await db.library.toArray()).map(({ path, content }) => {
    const folder = folderPrefix(path);
    if (!groups.has(folder)) groups.set(folder, groups.size);
    return { group: groups.get(folder)!, name: baseName(path), content };
  });
  if (!entries.length) throw new Error('There are no saved files to back up.');
  return JSON.stringify({ format, version: 1, entries });
}

export function parseBackup(text: string): Entry[] {
  const data = JSON.parse(text);
  if (data?.format !== format || data.version !== 1 || !Array.isArray(data.entries) || !data.entries.length) {
    throw new Error('Choose a Melani library backup (version 1).');
  }
  const seen = new Set<string>();
  return data.entries.map((entry: Entry) => {
    if (!entry || !Number.isSafeInteger(entry.group) || entry.group < 0 ||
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
  const copies: LibraryEntry[] = entries.map(({ group, name, content }) => {
    if (!groups.has(group)) groups.set(group, crypto.randomUUID());
    return { path: 'browser/' + groups.get(group) + '/' + name, content, updatedAt };
  });
  // An explicit transaction rolls back even the successful inserts on a failed bulkAdd.
  await db.transaction('rw', db.library, async () => {
    await db.library.bulkAdd(copies);
  });
}
