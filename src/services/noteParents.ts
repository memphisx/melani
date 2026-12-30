import { db } from './db';
import { folderPrefix } from './related';

export async function parentChoices(path: string) {
  const folder = folderPrefix(path);
  const rows = await db.noteParents.where('path').startsWith(folder).toArray();
  return new Map(rows.filter(row => folderPrefix(row.path) === folder).map(row => [row.path, row.parent]));
}
