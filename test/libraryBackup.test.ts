import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { db } from '@/services/db';
import { backupLibrary, parseBackup, restoreLibrary } from '@/services/libraryBackup';
import { relatedNotes } from '@/services/related';

beforeEach(async () => { await db.library.clear(); });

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
