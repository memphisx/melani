import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { writingActivity, clearAll, latestContent, listDeleted, listVersions, markDeleted, pruneOlderThan, reconstruct, renamePath, renamePaths, snapshot } from '@/services/history';
import { db } from '@/services/db';

describe('history', () => {
  beforeEach(() => clearAll());

  it('counts user revisions across seven local dates without including imports or other files', async () => {
    const today = new Date(2026, 3, 8, 15);
    const path = '/p/week.md';
    for (const [i, day] of [1, 2, 8, 8].entries()) {
      const id = await snapshot(path, String(i), 'user');
      await db.versions.update(id!, { ts: new Date(2026, 3, day).getTime() });
    }
    const other = await snapshot('/p/other.md', 'other', 'user');
    const agent = await snapshot(path, 'assistant', 'agent');
    for (const id of [other, agent]) await db.versions.update(id!, { ts: today.getTime() });
    expect(await writingActivity(path, today)).toEqual({ days: 2, revisions: 3 });
  });

  it('dedupes identical snapshots and stores patches', async () => {
    expect(await snapshot('/p/a.md', 'one', 'open', '/p')).not.toBeNull();
    expect(await snapshot('/p/a.md', 'one', 'user', '/p')).toBeNull();
    await snapshot('/p/a.md', 'one two', 'user', '/p');
    const versions = await listVersions('/p/a.md');
    expect(versions).toHaveLength(2);
    expect(versions.find((v) => v.content === null)?.patch).toBeTruthy();
    expect(await latestContent('/p/a.md')).toBe('one two');
  });

  it('reconstructs every version through long patch chains', async () => {
    const texts = Array.from({ length: 45 }, (_, i) => `line ${i}\n`.repeat(i + 1));
    for (const t of texts) await snapshot('/p/b.md', t, 'user', '/p');
    const versions = (await listVersions('/p/b.md')).reverse();
    for (let i = 0; i < texts.length; i++) expect(await reconstruct(versions[i]!.id!)).toBe(texts[i]);
  });

  it('moves history with a renamed file or folder', async () => {
    await snapshot('/p/old.md', 'a', 'open', '/p');
    await snapshot('/p/old.md', 'a b', 'user', '/p');
    await snapshot('/p/dir/x.md', 'x', 'open', '/p');
    await markDeleted('/p/old.md'); // the watcher's unlink can arrive first
    await renamePath('/p/old.md', '/p/new.md');
    await renamePath('/p/dir', '/p/dir2');
    expect(await listVersions('/p/old.md')).toHaveLength(0);
    expect(await listVersions('/p/new.md')).toHaveLength(2);
    expect(await latestContent('/p/new.md')).toBe('a b');
    expect(await latestContent('/p/dir2/x.md')).toBe('x');
    expect(await listDeleted('/p')).toHaveLength(0);
  });

  it('keeps an older deleted file aside when a rename lands on its name', async () => {
    await snapshot('/p/t.md', 'stale', 'open', '/p');
    await markDeleted('/p/t.md');
    await snapshot('/p/s.md', 'fresh', 'open', '/p');
    await renamePath('/p/s.md', '/p/t.md');
    expect(await latestContent('/p/t.md')).toBe('fresh');
    const deleted = await listDeleted('/p');
    expect(deleted).toHaveLength(1);
    expect(deleted[0]!.path.startsWith('/p/t.md (replaced')).toBe(true);
  });

  it('recovers deleted files', async () => {
    await snapshot('/p/c.md', 'keep me', 'open', '/p');
    await markDeleted('/p/c.md');
    const deleted = await listDeleted('/p');
    expect(deleted.map((f) => f.path)).toEqual(['/p/c.md']);
    expect(await latestContent('/p/c.md')).toBe('keep me');
  });

  it('prune keeps the latest version reconstructable', async () => {
    await snapshot('/p/d.md', 'v1', 'user', '/p');
    await snapshot('/p/d.md', 'v1 v2', 'user', '/p');
    await db.versions.toCollection().modify({ ts: 0 }); // everything is "old"
    await pruneOlderThan(1);
    expect(await db.versions.count()).toBe(1);
    expect(await latestContent('/p/d.md')).toBe('v1 v2');
  });
});

it('moves Windows folder history without including similarly named folders', async () => {
  await snapshot('C:\\work\\a.md', 'moved', 'user', null);
  await snapshot('C:\\workshop\\b.md', 'unchanged', 'user', null);
  await renamePath('C:\\work', 'C:\\book');
  expect(await latestContent('C:\\book\\a.md')).toBe('moved');
  expect(await latestContent('C:\\workshop\\b.md')).toBe('unchanged');
});

it('keeps parent choices and revisions together across coordinated and folder renames', async () => {
  await db.noteParents.put({ path: '/draft/a.x.md', parent: '/draft/a.md' });
  await snapshot('/draft/a.x.md', 'Private', 'open', '/draft');
  await renamePaths([{ from: '/draft/a.md', to: '/draft/b.md' }, { from: '/draft/a.x.md', to: '/draft/b.x.md' }]);
  await renamePath('/draft', '/final');
  expect((await db.noteParents.get('/final/b.x.md'))?.parent).toBe('/final/b.md');
  expect(await latestContent('/final/b.x.md')).toBe('Private');
  expect(await db.noteParents.get('/draft/a.x.md')).toBeUndefined();
});
