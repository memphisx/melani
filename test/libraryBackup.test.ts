import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { snapshot, reconstruct, listVersions } from '@/services/history';
import { db } from '@/services/db';
import { backupLibrary, parseBackup, restoreLibrary } from '@/services/libraryBackup';
import { relatedNotes } from '@/services/related';

beforeEach(async () => {
  await Promise.all([db.pageNotes.clear(), db.words.clear(), db.reviews.clear(), db.library.clear(), db.noteParents.clear(), db.versions.clear(), db.files.clear(), db.annotations.clear(), db.notes.clear()]);
});

it('preserves note groups and same-name documents without exporting IDs or overwriting edits', async () => {
  const files = ['private/a.md', 'private/a.note.md', 'second/a.md'];
  await db.library.bulkAdd(files.map((name, i) => ({ path: 'browser/' + name, content: 'α' + i, updatedAt: 1 })));
  const backup = await backupLibrary();
  expect(backup).not.toContain('private');
  await db.library.update('browser/private/a.md', { content: 'newer' });
  await restoreLibrary(parseBackup(backup));
  const saved = await db.library.toArray();
  expect(saved).toHaveLength(6);
  expect(saved.find(f => f.path === 'browser/private/a.md')?.content).toBe('newer');
  const restored = saved.find(f => f.content === 'α0')!;
  expect(relatedNotes(restored.path, saved.map(f => f.path))).toHaveLength(1);
});

it('rolls back the entire batch when a destination already exists', async () => {
  const id = crypto.randomUUID();
  await db.library.add({ path: 'browser/' + id + '/b.md', content: 'original', updatedAt: 1 });
  const uuid = vi.spyOn(crypto, 'randomUUID').mockReturnValue(id);
  try {
    await expect(restoreLibrary(['a.md', 'b.md'].map(name => ({ group: 1, name, content: '' })))).rejects.toThrow();
    expect(await db.library.count()).toBe(1);
  } finally { uuid.mockRestore(); }
});

it('rejects malformed, unsupported, duplicate and nested entries', () => {
  const entry = { group: 1, name: 'a.md', content: 'ok' };
  expect(() => parseBackup('bad')).toThrow();
  expect(() => parseBackup('{"version":2}')).toThrow();
  for (const entries of [[entry, entry], [{ ...entry, name: '../a.md' }], [{ ...entry, content: null }]]) {
    expect(() => parseBackup(JSON.stringify({ format: 'melani-library', version: 1, entries }))).toThrow();
  }
});

async function historyFixture() {
  const path = 'browser/private-id/draft.md';
  await db.library.add({ path, content: 'Final', updatedAt: 1 });
  await snapshot(path, 'Deleted text', 'open', null);
  await snapshot(path, 'Final', 'user', null, 'Approved');
  await db.annotations.add({
    id: 'private-comment-id', path, exact: 'Final', prefix: '', suffix: '', start: 0, end: 5,
    note: 'Private feedback', status: 'resolved', createdAt: 2, updatedAt: 3,
  });
  await db.notes.add({ id: 'note-original', content: 'Research', pinned: true, updatedAt: 4 });
  return path;
}

it('keeps history private by default and restores patches and comments with fresh identities on request', async () => {
  const original = await historyFixture();
  expect(await backupLibrary()).not.toMatch(/Deleted text|Private feedback/);
  const backup = await backupLibrary(true);
  expect(backup).not.toMatch(/private-id|private-comment-id|note-original/);
  await restoreLibrary(parseBackup(backup));
  const copy = (await db.library.toArray()).find(f => f.path !== original)!;
  const versions = await listVersions(copy.path);
  expect(versions).toHaveLength(2);
  expect(versions[0]?.label).toBe('Approved');
  expect(await reconstruct(versions[1]!.id!)).toBe('Deleted text');
  expect(await snapshot(copy.path, 'Final', 'open', null)).toBeNull();
  const next = await snapshot(copy.path, 'Edited', 'user', null);
  expect(await reconstruct(next!)).toBe('Edited');
  expect(await listVersions(original)).toHaveLength(2);
  const comments = await db.annotations.where('path').equals(copy.path).toArray();
  expect(comments[0]).toMatchObject({ note: 'Private feedback', status: 'resolved', start: 0, end: 5 });
  expect(comments[0]?.id).not.toBe('private-comment-id');
  expect(await db.notes.count()).toBe(2);
});

it('rejects malformed annotations and damaged revisions before writing any copies', async () => {
  await historyFixture();
  const data = JSON.parse(await backupLibrary(true));
  const details = data.entries[0].details;
  details.annotations[0].start = -1;
  expect(() => parseBackup(JSON.stringify(data))).toThrow(/annotation/);
  details.annotations[0].start = 0;
  details.revisions[0].content = 'Corrupted';
  await expect(restoreLibrary(parseBackup(JSON.stringify(data)))).rejects.toThrow(/Damaged revision/);
  expect(await db.library.count()).toBe(1);
  expect(await db.notes.count()).toBe(1);
});

it('rolls back notes, annotations, files and history together on a late write failure', async () => {
  await historyFixture();
  const entries = parseBackup(await backupLibrary(true));
  const write = vi.spyOn(db.versions, 'bulkAdd').mockRejectedValueOnce(new Error('Storage full'));
  try {
    await expect(restoreLibrary(entries)).rejects.toThrow(/Storage full/);
    expect(await Promise.all([db.library.count(), db.notes.count(), db.annotations.count(), db.files.count(), db.versions.count()]))
      .toEqual([1, 1, 1, 1, 2]);
  } finally { write.mockRestore(); }
});

it.each([true, false])('restores parent decisions only within the new library group (history %s)', async details => {
  const folder = 'browser/private/';
  const names = ['book.md', 'book.x.md', 'book.x.a.md', 'book.x.b.md'];
  await db.library.bulkAdd(names.map(name => ({ path: folder + name, content: name, updatedAt: 1 })));
  await db.noteParents.bulkAdd([
    { path: folder + 'book.x.a.md', parent: folder + 'book.md' },
    { path: folder + 'book.x.b.md', parent: null },
  ]);
  const backup = await backupLibrary(details);
  expect(backup).not.toContain('private');
  await restoreLibrary(parseBackup(backup));
  const restored = (await db.noteParents.toArray()).filter(row => !row.path.startsWith(folder));
  expect(restored).toHaveLength(2);
  const prefix = restored[0]!.path.slice(0, -'book.x.a.md'.length);
  expect(restored[0]!.parent).toBe(prefix + 'book.md');
  expect(restored[1]!.parent).toBeNull();
  expect(() => parseBackup(backup.replace('"parentName":"book.md"', '"parentName":"../book.md"'))).toThrow('parent');
});

it('moves private review data to fresh IDs and merges reader notes and personal words only on opt-in',async () => {
  const path = await historyFixture();
  await db.reviews.add({path,revision:3,baseline:'Early',threads:[{id:'old-thread',exact:'Final',start:0,prefix:'',suffix:'',messages:['Question'],resolved:false}],
    versions:[{id:'old-id',name:'Alternative',body:'New draft',base:'Early',branch:true}]});
  await db.words.put({word:'Melani'});
  await db.pageNotes.put({file:'book',page:1,text:'Important',bookmark:true});
  expect(await backupLibrary()).not.toMatch(/Early|Important|Melani|Question/);
  const archive = await backupLibrary(true);
  expect(archive).not.toMatch(/old-thread|old-id|private-id/);
  await db.words.clear();
  await db.pageNotes.put({file:'book',page:1,text:'Local'});
  const entries = parseBackup(archive);
  const failure = vi.spyOn(db.reviews,'add').mockRejectedValueOnce(new Error('Quota exceeded'));
  await expect(restoreLibrary(entries)).rejects.toThrow('Quota');
  failure.mockRestore();
  expect(await db.words.count()).toBe(0);
  expect((await db.pageNotes.get(['book',1]))?.text).toBe('Local');
  await restoreLibrary(entries);
  expect(await db.words.get('Melani')).toBeTruthy();
  expect(await db.pageNotes.get(['book',1])).toMatchObject({text:'Local\n\nImportant',bookmark:true});
  const restored = (await db.reviews.toArray()).find(r => r.path !== path)!;
  expect(restored.threads[0]?.messages).toEqual(['Question']);
  expect(restored.versions[0]?.body).toBe('New draft');
});

it('round trips optional portable history and discussion under a new project path',async()=>{
  const {detailsFor,checkHistory,restoreDetails}=await import('@/services/libraryBackup');
  const {unpack}=await import('@/services/transfer');
  const {zipSync,strToU8}=await import('fflate');
  const {emptyReview}=await import('@/services/review');
  const source='private/author/story.md';
  await snapshot(source,'Early','user');
  await snapshot(source,'Final','user');
  await db.reviews.add({...emptyReview(source),baseline:'Early',threads:[{id:'th',exact:'Final',start:0,prefix:'',suffix:'',messages:['Check this'],resolved:false}]});
  const key='Documents/story.md';
  const details=await detailsFor(source);
  expect(JSON.stringify(details)).not.toContain(source);
  const bundle=unpack('book.zip',zipSync({[key]:strToU8('Final'),'melani.json':strToU8(JSON.stringify({format:1,materials:[],assets:[],views:[],details:{[key]:details}}))}),'library');
  const copy=bundle.documents[0]!.details!;
  const dest='new/story.md';
  const verify=()=>checkHistory([{group:0,name:dest,content:'Final',details:copy}]);
  await verify();
  await db.transaction('rw',[db.files,db.versions,db.annotations,db.reviews],()=>restoreDetails(new Map([[dest,copy]]),'new'));
  expect((await db.reviews.get(dest))?.threads[0]?.messages).toEqual(['Check this']);
  expect(await listVersions(dest)).toHaveLength(2);
  copy.revisions[0]!.content='Damaged';
  await expect(verify()).rejects.toThrow(/Damaged/);
});
