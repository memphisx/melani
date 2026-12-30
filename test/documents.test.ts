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

it('stages unopened files alongside unsaved edits without writing either', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValue('disk');
  await docs.open('/a.md');
  docs.update('/a.md', 'draft');
  const batch = await docs.stageReplacements([
    { id: '/a.md', before: 'draft', after: 'changed draft' },
    { id: '/b.md', before: 'disk', after: 'changed disk' },
  ]);
  expect(batch.map(item => item.canSave)).toEqual([false, true]);
  expect(docs.active?.content).toBe('changed draft');
  expect(docs.get('/b.md')).toMatchObject({ content: 'changed disk', savedContent: 'disk' });
  expect(call.mock.calls.every(([name]) => name === 'fs:readFile')).toBe(true);
});

it('aborts the entire preview when one document changes or disappears', async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValue('disk');
  await docs.open('/a.md');
  const batch = [{ id: '/a.md', before: 'disk', after: 'new' }, { id: '/b.md', before: 'old', after: 'new' }];
  await expect(docs.stageReplacements(batch)).rejects.toThrow(/changed on disk/);
  expect(docs.get('/a.md')?.content).toBe('disk');
  expect(docs.get('/b.md')).toBeUndefined();
  docs.update('/a.md', 'typing');
  await expect(docs.stageReplacements(batch.slice(0, 1))).rejects.toThrow(/workspace changed/);
  expect(docs.active?.content).toBe('typing');
});

it('rejects stale assistant edits and only undoes the exact applied revision',async () => {
  const docs = useDocumentsStore();
  call.mockResolvedValueOnce('old');
  await docs.open('/a.md');
  const pending = docs.replaceContent('/a.md','suggestion','agent');
  docs.update('/a.md','mine');
  await expect(pending).rejects.toThrow('changed');
  expect(docs.active?.content).toBe('mine');
  await docs.replaceContent('/a.md','suggestion','agent');
  expect(docs.canUndoAssistant).toBe(true);
  docs.undoAssistant();
  expect(docs.active?.content).toBe('mine');
  await docs.replaceContent('/a.md','second','agent');
  docs.update('/a.md','later');
  docs.undoAssistant();
  expect(docs.active?.content).toBe('later');
});
