import Dexie, { type Table } from 'dexie';
import { seal, unseal, type PrivatePage } from './privateWorkspace';
interface Revision {
  id?: number;
  group: string;
  at: number;
  bytes: Uint8Array;
}
const vault = new Dexie('melani-private-history');
vault.version(1).stores({ revisions: '++id,group' });
const rows: Table<Revision, number> = vault.table('revisions');
export async function openRevision(id: number, password: string) {
  const row = await rows.get(id);
  if (!row) throw Error('Revision no longer available.');
  return { group: row.group, pages: await unseal(row.bytes, password) };
}
export async function removePrivateHistory(group: string) {
  await rows.where({ group }).delete();
}
export async function saveRevision(group: string, pages: PrivatePage[], password: string) {
  const bytes = await seal(pages, password);
  return vault.transaction('rw', rows, async () => {
    const key = await rows.add({ group, bytes, at: Date.now() });
    await rows.bulkDelete(await rows.where({ group }).reverse().offset(20).primaryKeys());
    return key;
  });
}
export async function revisionLabels() {
  const data: { id: number; label: string }[] = [];
  await rows.reverse().each(({ id, group, at }) => {
    if (id) data.push({ id, label: group.slice(0, 6) + ' · ' + new Date(at).toLocaleString() });
  });
  return data;
}
