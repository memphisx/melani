import { Notify } from 'quasar';
import { browserMode, host } from '@/boot/host';
import { db } from '@/services/db';
import { baseName } from '@/services/drop';
import { noteTitle } from '@/services/notes';
import { indexEntry, type Page } from '@/services/knowledge';
import type { Destination } from '@/services/wiki';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { useUiStore } from '@/stores/ui';

// Resolve against indexed paths only. Never turn a wiki label into a filesystem path.
export async function workspacePages(cancelled: () => boolean) {
  const docs = useDocumentsStore(), ws = useWorkspaceStore();
  const index = new Map<string, Page>();
  let partial = false;
  for (const d of docs.docs) index.set(d.id, indexEntry(d));
  for (const note of await db.notes.toArray()) {
    const id = 'note:' + note.id;
    index.set(id, indexEntry({ id, note: true, name: noteTitle(note.content), content: note.content }));
  }
  if (browserMode) {
    for (const { path, content } of await db.library.toArray()) {
      if (!index.has(path)) index.set(path, indexEntry({ id: path, name: baseName(path), content }));
    }
  } else {
    for (const path of await ws.listFiles()) {
      if (cancelled()) break;
      if (index.has(path)) continue;
      try {
        const content = await host.call('fs:readFile', { path });
        index.set(path, indexEntry({ id: path, name: baseName(path), content }));
      } catch { partial = true; }
    }
  }
  return { pages: [...index.values()], partial };
}

export async function followReference({ page, range }: { page: Page; range: Destination }) {
  const docs = useDocumentsStore(), ui = useUiStore();
  try {
    if (page.note) {
      ui.linkedNote = { id: page.id.slice(5), offset: page.content.slice(0, range.start).replace(/\r\n/g, '\n').length };
      return;
    }
    const doc = await docs.open(page.id);
    if (doc.content !== page.content) throw new Error('The destination changed. Reopen the reference to find its new position.');
    ui.destination = { id: doc.id, range };
  } catch (e) { Notify.create({ message: (e as Error).message, type: 'negative' }); }
}
