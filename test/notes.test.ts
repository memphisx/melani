import 'fake-indexeddb/auto';
import { previewRename, renameNote } from '@/services/renameNote';
import { beforeEach, expect, it } from 'vitest';
import { db } from '@/services/db';
import { checklist, toggleTask } from '@/services/markdown';
import { replaceNoteText, dailyNote, linkedNotes, matchingNotes, noteTags, noteTitle, writeNote } from '@/services/notes';
import { backupLibrary, parseBackup, restoreLibrary } from '@/services/libraryBackup';

const a = { id: 'a', content: '# Project\n[[Draft]] #Ιδέες #ideas', pinned: true, updatedAt: 1 };
const b = { id: 'b', content: 'Draft\n#ideas2 [[PROJECT]]', pinned: false, updatedAt: 2 };

beforeEach(async () => { await db.notes.clear(); await db.library.clear(); });

it('matches whole Unicode tags, searches text and orders pins first', () => {
  expect(noteTitle(a.content)).toBe('Project');
  expect(noteTags(a.content)).toEqual(['ιδέες', 'ideas']);
  expect(matchingNotes([b, a], '')).toEqual([a, b]);
  expect(matchingNotes([a, b], '#ideas DRAFT')).toEqual([a]);
  expect(matchingNotes([a, b], '#ΙΔΈΕΣ')).toEqual([a]);
  expect(linkedNotes([a, b], a)).toEqual({ incoming: [b], outgoing: [b] });
});

it('serializes typing and refuses stale edits and deletes', async () => {
  const edit = { ...a, content: 'Edit' };
  await Promise.all([writeNote(null, a), writeNote(a, edit)]);
  await expect(writeNote(a, null)).rejects.toThrow('another window');
  await expect(writeNote(a, a)).rejects.toThrow('another window');
  expect(await db.notes.get(a.id)).toEqual(edit);
  await writeNote(edit, null);
  await expect(writeNote(edit, a)).rejects.toThrow('another window');
});

it('restores pinned quick notes independently and accepts v0.3 backups', async () => {
  await writeNote(null, a);
  const backup = await backupLibrary();
  await restoreLibrary(parseBackup(backup));
  expect(await db.notes.count()).toBe(2);
  expect((await db.notes.toArray()).every(n => n.pinned && n.content === a.content)).toBe(true);
  await restoreLibrary(parseBackup('{"format":"melani-library","version":1,"entries":[{"group":0,"name":"old.md","content":"old"}]}'));
  expect(await db.library.count()).toBe(1);
});

it('rejects malformed quick notes before restoring any documents', () => {
  const entries = [{ group: 0, name: 'draft.md', content: 'draft' }, { pinned: 'false', content: 'invalid' }];
  expect(() => parseBackup(JSON.stringify({ format: 'melani-library', version: 2, entries }))).toThrow();
});

it('opens one daily entry per local date and keeps it after edits and restore', async () => {
  const when = new Date(2026, 0, 2, 0, 1);
  const [first, second] = await Promise.all([dailyNote(when), dailyNote(when)]);
  expect(first).toEqual(second);
  expect(first.content).toBe('# 2026-01-02\n\n');
  await writeNote(first, { ...first, content: 'Renamed journal' });
  const backup = await backupLibrary();
  await db.notes.clear();
  await restoreLibrary(parseBackup(backup));
  const restored = await dailyNote(when);
  expect(restored.content).toBe('Renamed journal');
  await writeNote(restored, { ...restored, content: 'Later edits' });
  await restoreLibrary(parseBackup(backup));
  expect((await dailyNote(when)).content).toBe('Later edits');
  expect(await db.notes.count()).toBe(2);
  expect((await dailyNote(new Date(2026, 0, 3))).id).not.toBe(first.id);
});

it('toggles only real Markdown tasks while preserving line endings and code', () => {
  const text = '📓\r\n\r\n- [ ] Read\r\n  * [X] Nested\r\n\r\n~~~\r\n- [ ] Sample\r\n~~~\r\n\r\n1. [x] Last';
  const tasks = checklist(text);
  expect(tasks.map(t => [t.label, t.checked])).toEqual([['Read', false], ['Nested', true], ['Last', true]]);
  expect(toggleTask(text, tasks[1]!)).toBe(text.replace('[X]', '[ ]'));
  expect(toggleTask(text, tasks[0]!)).toBe(text.replace('[ ] Read', '[x] Read'));
});

it('renames the first line and only eligible wiki links, preserving Markdown and daily identity', async () => {
  const target = { ...a, id: 'daily:2026-12-30', content: '\r\n## Café  \r\n[[Café]]' };
  const samples = '\n`[[Café]]` \\[[Café]] [[Cafés]]\n\n~~~\n[[Café]]\n~~~';
  const source = { ...b, content: 'See [[Café]]\n[[ CAFE\u0301 ]] and [[café]]' + samples };
  await db.notes.bulkAdd([target, source]);
  const plan = previewRename([source, target], target);
  expect(plan.links.map(l => [l.inTitle, l.ranges.length])).toEqual([[true, 2], [false, 1]]);
  await renameNote(plan, 'Δοκιμή', true);
  expect(await db.notes.get(target.id)).toMatchObject({ pinned: true, content: '\r\n## Δοκιμή  \r\n[[Δοκιμή]]' });
  expect((await db.notes.get(b.id))?.content).toBe('See [[Café]]\n[[ Δοκιμή ]] and [[Δοκιμή]]' + samples);
});

it('rejects collisions and never redirects ambiguous references', async () => {
  const copy = { ...a, id: 'copy' };
  const notes = [a, b, copy];
  await db.notes.bulkAdd(notes);
  const plan = previewRename(notes, a);
  expect(plan.ambiguous).toBe(true);
  await expect(renameNote(plan, 'DRAFT', false)).rejects.toThrow('already');
  await expect(renameNote(plan, 'New name', true)).rejects.toThrow('Several');
  await renameNote(plan, 'New name', false);
  expect(await db.notes.get(b.id)).toEqual(b);
  expect(await db.notes.get(copy.id)).toEqual(copy);
});

it('aborts the entire rename if a backlink changes or appears after review', async () => {
  await db.notes.bulkAdd([a, b]);
  const plan = previewRename([a, b], a);
  await db.notes.add({ ...b, id: 'third' });
  await expect(renameNote(plan, 'Revised', true)).rejects.toThrow('another window');
  await db.notes.delete('third');
  await db.notes.update(b.id, { content: b.content + ' newer' });
  await expect(renameNote(plan, 'Revised', true)).rejects.toThrow('another window');
  expect(await db.notes.get(a.id)).toEqual(a);
  expect((await db.notes.get(b.id))?.content).toBe(b.content + ' newer');
});

it('leaves incoming references alone unless updating them was requested', async () => {
  await db.notes.bulkAdd([a, b]);
  const plan = previewRename([a, b], a);
  await renameNote(plan, 'New project', false);
  expect((await db.notes.get(a.id))?.content).toBe('# New project\n[[Draft]] #Ιδέες #ideas');
  expect(await db.notes.get(b.id)).toEqual(b);
});

it('rolls back a quick note batch when a later note has changed', async () => {
  await db.notes.bulkPut([a, b]);
  const first = { id: 'note:a', before: a.content, after: 'Edited' };
  await expect(replaceNoteText([first, { id: 'note:b', before: 'stale', after: 'Changed' }])).rejects.toThrow(/changed/);
  expect(await db.notes.get('a')).toEqual(a);
  await replaceNoteText([first]);
  expect(await db.notes.get('a')).toMatchObject({ pinned: true, content: 'Edited' });
});

it('retains wiki section and paragraph suffixes when renaming a note', async () => {
  const referring = { ...b, content: 'Report\n![[Project#Purpose]] [[Project#^id]]' };
  await db.notes.bulkPut([a, referring]);
  expect(linkedNotes([a, referring], a).incoming).toEqual([referring]);
  await renameNote(previewRename([a, referring], a), 'Project plan', true);
  expect((await db.notes.get(b.id))?.content).toBe('Report\n![[Project plan#Purpose]] [[Project plan#^id]]');
});
