import { splitTarget } from './wiki';
import type { Edit } from './replacements';
import { db, type QuickNote } from './db';

export function noteTitle(text: string) {
  return text.trimStart().split('\n', 1)[0]?.replace(/^#{1,6}\s+/, '').trim() || 'Untitled note';
}

const fold = (s: string) => s.normalize().toLowerCase();

export function noteTags(text: string) {
  return [...new Set([...text.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)].map(m => fold(m[1]!)))];
}

export function noteLinks(text: string) {
  return [...new Set([...text.matchAll(/\[\[([^\[\]\n]+)\]\]/g)].map(m => splitTarget(m[1]!).name).filter(Boolean))];
}

export function matchingNotes(notes: QuickNote[], search: string) {
  const terms = fold(search).trim().split(/\s+/);
  return notes.filter(n => {
    const text = fold(n.content);
    return terms.every(term => term.startsWith('#') && term.length > 1
      ? noteTags(text).includes(term.slice(1)) : text.includes(term));
  }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
}

export function linkedNotes(notes: QuickNote[], active: QuickNote) {
  const title = fold(noteTitle(active.content));
  const links = noteLinks(active.content).map(fold);
  const others = notes.filter(n => n.id !== active.id);
  return {
    outgoing: others.filter(n => links.includes(fold(noteTitle(n.content)))),
    incoming: others.filter(n => noteLinks(n.content).some(link => fold(link) === title)),
  };
}

// Compare and write in one transaction, including when another tab has deleted the note.
export async function writeNote(previous: QuickNote | null, next: QuickNote | null) {
  const id = previous?.id ?? next?.id;
  if (!id) return;
  await db.transaction('rw', db.notes, async () => {
    const stored = await db.notes.get(id);
    if (stored?.updatedAt !== previous?.updatedAt || stored?.content !== previous?.content ||
        stored?.pinned !== previous?.pinned) {
      throw new Error('This note changed in another window. Open a copy in the editor to keep your changes.');
    }
    if (next) await db.notes.put(next);
    else await db.notes.delete(id);
  });
}

export async function dailyNote(now = new Date(),template='# {{date}}\n\n') {
  const day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const id = 'daily:' + day;
  return db.transaction('rw', db.notes, async () => {
    const existing = await db.notes.get(id);
    if (existing) return existing;
    const note = { id, content: (template||'# {{date}}').replaceAll('{{date}}',day).replaceAll('{{weekday}}',now.toLocaleDateString(undefined,{weekday:'long'})), pinned: false, updatedAt: Date.now() };
    await db.notes.add(note);
    return note;
  });
}

// Quick notes have no unsaved tab. Verify and commit all selected notes together.
export async function replaceNoteText(edits: Edit[]) {
  await db.transaction('rw', db.notes, async () => {
    for (const edit of edits) {
      const note = await db.notes.get(edit.id.slice('note:'.length));
      if (!note || note.content !== edit.before) throw new Error('A quick note changed. No notes were updated.');
      await db.notes.put({ ...note, content: edit.after, updatedAt: Date.now() });
    }
  });
}
