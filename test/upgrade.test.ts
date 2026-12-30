import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, test } from 'vitest';
import { db } from '@/services/db';
import { emptyReview } from '@/services/review';

test('upgrading a populated pre-review library keeps drafts, notes and revisions',async () => {
  const old = new Dexie(db.name);
  old.version(4).stores({
    files:'++id, &path, project, deletedAt, updatedAt',
    versions:'++id, fileId, ts, [fileId+ts]',
    annotations:'id, path, status, updatedAt',
    drafts:'key, updatedAt',library:'path, updatedAt', notes:'id, updatedAt',noteParents:'path',
  });
  const path = 'browser/test/chapter.md';
  await old.table('library').add({path,content:'Saved',updatedAt:1});
  await old.table('drafts').add({key:'one',content:'Working'});
  await old.table('notes').add({id:'note',content:'Research'});
  await old.table('versions').add({fileId:1,content:'Original',ts:1});
  old.close();
  await db.open();
  expect((await db.library.get(path))?.content).toBe('Saved');
  expect((await db.drafts.get('one'))?.content).toBe('Working');
  expect((await db.notes.get('note'))?.content).toBe('Research');
  expect((await db.versions.get(1))?.content).toBe('Original');
  await db.reviews.add(emptyReview(path));
  await db.pageNotes.add({file:'scan',page:1,text:'Annotation'});
  expect(await db.reviews.count()).toBe(1);
  expect(await db.pageNotes.count()).toBe(1);
  db.close();
});
