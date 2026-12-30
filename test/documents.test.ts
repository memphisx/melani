import 'fake-indexeddb/auto';
import { db } from '@/services/db';
import { useAnnotationsStore } from '@/stores/annotations';
import { beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useDocumentsStore } from '@/stores/documents';

const { call, snapshot } = vi.hoisted(() => ({ call: vi.fn(), snapshot: vi.fn() }));
vi.mock('@/boot/host', () => ({ host: { call } }));
vi.mock('@/services/history', () => ({ snapshot }));
vi.mock('@/stores/workspace', () => ({ useWorkspaceStore: () => ({ root: null }) }));
vi.mock('quasar', () => ({ Notify: { create: vi.fn() } }));

beforeEach(() => {
  vi.resetAllMocks();
  snapshot.mockResolvedValue(null);
  setActivePinia(createPinia());
});

it('keeps edits made during a write dirty and records only the written revision', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValueOnce('old');
  await docs.open('/a.md');
  docs.update('/a.md', 'first');
  const saving = docs.save();
  docs.update('/a.md', 'second');
  expect(await saving).toBe(false);
  expect(docs.active?.savedContent).toBe('first');
  expect(docs.isDirty(docs.active!)).toBe(true);
  expect(snapshot).toHaveBeenLastCalledWith('/a.md', 'first', 'user', null);
});

it('preserves an untitled buffer on failure and retries with a new destination', async () => {
  const docs = useDocumentsStore();
  docs.newUntitled();
  const id = docs.activeId!;
  docs.update(id, 'draft');
  call.mockResolvedValueOnce('/a.md').mockRejectedValueOnce(new Error('write failed'));
  expect(await docs.save()).toBe(false);
  expect(docs.active).toMatchObject({ id, path: null, savedContent: '', content: 'draft' });
  call.mockResolvedValueOnce('/b.md');
  expect(await docs.save()).toBe(true);
  expect(docs.activeId).toBe('/b.md');
});

it('refuses Save As over another open tab', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValueOnce('original').mockResolvedValueOnce('/a.md');
  await docs.open('/a.md');
  docs.newUntitled();
  expect(await docs.save()).toBe(false);
  expect(call).toHaveBeenCalledTimes(2);
  expect(docs.active?.path).toBeNull();
});

it('tracks Windows directory renames without matching similarly named siblings', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValue('');
  await docs.open('C:\\ab\\b.md');
  await docs.open('C:\\a\\a.md');
  docs.renamed('C:\\a', 'C:\\new');
  expect(docs.activeId).toBe('C:\\new\\a.md');
  expect(docs.docs[0]?.path).toBe('C:\\ab\\b.md');
});

it('keeps a completed write clean even when saving history fails', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValueOnce('old');
  await docs.open('/note.md');
  docs.update('/note.md', 'new');
  snapshot.mockRejectedValueOnce(new Error('quota'));
  expect(await docs.save()).toBe(true);
  expect(docs.active?.savedContent).toBe('new');
  expect(call).toHaveBeenLastCalledWith('fs:writeFile', { path: '/note.md', expected: 'old', content: 'new' });
});

it('isolates untitled annotations across windows and moves them only after a successful first save', async () => {
  const docs = useDocumentsStore();
  docs.newUntitled();
  const first = docs.activeId!;
  const annotations = useAnnotationsStore();
  docs.update(first, 'A sentence');
  const note = await annotations.add({ start: 2, end: 10, text: 'sentence' }, 'Review');
  docs.newUntitled();
  expect(docs.activeId).not.toBe(first);
  call.mockResolvedValueOnce('/chapter.md').mockRejectedValueOnce(new Error('full'));
  expect(await docs.save(first)).toBe(false);
  expect((await db.annotations.get(note.id))?.path).toBe(first);
  call.mockResolvedValueOnce('/chapter.md').mockResolvedValueOnce(undefined);
  expect(await docs.save(first)).toBe(true);
  expect((await db.annotations.get(note.id))?.path).toBe('/chapter.md');
  expect(annotations.items).toHaveLength(0);
  await docs.open('/chapter.md');
  await annotations.reload();
  expect(annotations.resolved[0]).toMatchObject({ note: 'Review', range: { start: 2, end: 10 } });
});
