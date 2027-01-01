import {automate} from '@/services/automations';
import type { Edit } from '@/services/replacements';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { Notify } from 'quasar';
import { host } from '@/boot/host';
import { snapshot, markDeleted } from '@/services/history';
import { useWorkspaceStore } from './workspace';
import { db, type VersionSource } from '@/services/db';

export interface Doc {
  /** absolute path, or `untitled:UUID` */
  id: string;
  path: string | null;
  name: string;
  content: string;
  savedContent: string;
  deletedOnDisk: boolean;
  /** bumps when content is replaced from outside the editor (reload, agent, restore) */
  externalRev: number;
}

let untitledSeq = 0;
const basename = (p: string) => p.split(/[\\/]/).pop() ?? p;

export const useDocumentsStore = defineStore('documents', () => {
  const docs = ref<Doc[]>([]);
  const activeId = ref<string | null>(null);

  const active = computed(() => docs.value.find((d) => d.id === activeId.value) ?? null);
  const isDirty = (d: Doc) => d.content !== d.savedContent;
  const get = (id: string) => docs.value.find((d) => d.id === id);

  function project() {
    return useWorkspaceStore().root;
  }

  async function open(path: string, activate = true): Promise<Doc> {
    const existing = get(path);
    if (existing) {
      if (activate) activeId.value = path;
      return existing;
    }
    const content = await host.call('fs:readFile', { path });
    // Another view may have opened the same document while the read was pending.
    const opened = get(path);
    if (opened) {
      if (activate) activeId.value = path;
      return opened;
    }
    return openContent(path, content, activate);
  }

  function openContent(path: string, content: string, activate: boolean) {
    const doc: Doc = {
      id: path,
      path,
      name: basename(path),
      content,
      savedContent: content,
      deletedOnDisk: false,
      externalRev: 0,
    };
    docs.value.push(doc);
    automate('Opened',doc);
    if (activate) activeId.value = path;
    void snapshot(path, content, 'open', project()).catch(() => {
      Notify.create({ type: 'warning', message: 'Could not record this version in history.' });
    });
    return doc;
  }

  // Check every preview before changing any buffer. No filesystem writes here.
  async function stageReplacements(edits: Edit[]) {
    const root = project();
    const pending = edits.map(edit => ({ edit, original: get(edit.id) }));
    for (const { edit, original } of pending) {
      if (!original && edit.id.startsWith('untitled:')) throw new Error('A draft was closed. Refresh the workspace.');
      if ((!original || original.path) && await host.call('fs:readFile', { path: edit.id }) !== (original?.savedContent ?? edit.before)) {
        throw new Error(basename(edit.id) + ' changed on disk. Refresh the workspace before replacing.');
      }
    }
    if (project() !== root || pending.some(({ edit, original }) =>
      get(edit.id) !== original || (original && (original.content !== edit.before || original.deletedOnDisk || saving.has(original))))) {
      throw new Error('The workspace changed. Refresh the preview before replacing.');
    }
    const ready = pending.map(({ edit, original }) => {
      if (!original) openContent(edit.id, edit.before, false);
      const doc = get(edit.id)!;
      return { ...edit, doc, canSave: !!doc.path && !isDirty(doc) };
    });
    for (const item of ready) {
      item.doc.content = item.after;
      item.doc.externalRev++;
    }
    if (!activeId.value && ready.length) activeId.value = ready[0]!.id;
    return ready;
  }

  function newUntitled() {
    const id = `untitled:${crypto.randomUUID()}`;
    docs.value.push({
      id,
      path: null,
      name: `Untitled-${++untitledSeq}.md`,
      content: '',
      savedContent: '',
      deletedOnDisk: false,
      externalRev: 0,
    });
    activeId.value = id;
    automate('Created',get(id)!);
  }

  function update(id: string, content: string) {
    const d = get(id);
    if (d && d.content!==content) {
      d.content = content;
      automate('Edited',d);
    }
  }

  const assistantUndo = ref(new Map<string,{before:string;after:string}>());
  const canUndoAssistant = computed(() => !!active.value && assistantUndo.value.get(active.value.id)?.after === active.value.content);
  function undoAssistant() {
    const d = active.value;
    if (!d) return;
    const edit = assistantUndo.value.get(d.id);
    if (!edit || d.content !== edit.after) return;
    d.content = edit.before;
    d.externalRev++;
    assistantUndo.value.delete(d.id);
  }

  /** Replace content from outside the editor (agent / restore), snapshotting before and after. */
  async function replaceContent(id: string, content: string, source: VersionSource, label?: string, beforeApply?:()=>void) {
    const d = get(id);
    if (!d) return;
    const before = d.content;
    if (d.path) await snapshot(d.path, before, 'user', project(), `before ${source}`);
    beforeApply?.();
    if (get(id) !== d || d.content !== before) throw new Error('The document changed. Refresh it before applying the edit.');
    if (source === 'agent') assistantUndo.value.set(id,{before,after:content});
    else assistantUndo.value.delete(id);
    d.content = content;
    d.externalRev++;
    if (d.path) await snapshot(d.path, content, source, project(), label);
  }

  const saving = new Set<Doc>();
  const destinations = new Set<string>();

  async function save(id = activeId.value ?? '') {
    const d = get(id);
    if (!d || saving.has(d)) return false;
    saving.add(d);
    let reserved: string | undefined;
    try {
      const path = d.path ?? await host.call('dialog:saveAs', { defaultPath: d.name });
      if (!path || get(id) !== d) return false;
      if (destinations.has(path) || (get(path) && get(path) !== d)) {
        Notify.create({ type: 'warning', message: 'That file is already open or being saved.' });
        return false;
      }
      destinations.add(path);
      reserved = path;
      const content = d.content;
      await host.call('fs:writeFile', {
        path, content, ...(d.path ? { expected: d.deletedOnDisk ? null : d.savedContent } : {}),
      });
      if (!d.path) {
        // Move annotations only after a successful write, before the active document reloads them.
        try {
          await db.annotations.where('path').equals(id).modify({ path });
          await db.transaction('rw', db.reviews, async () => {
            const review = await db.reviews.get(id);
            if (!review) return;
            await db.reviews.add({ ...review, path });
            await db.reviews.delete(id);
          });
        } catch {
          Notify.create({ type: 'warning', message: 'File saved, but review data or annotations could not be moved to the new file.' });
        }
        const undo = assistantUndo.value.get(id);
        if (undo) { assistantUndo.value.delete(id); assistantUndo.value.set(path,undo); }
        d.path = d.id = path;
        d.name = basename(path);
        if (activeId.value === id) activeId.value = path;
      }
      d.savedContent = content;
      automate('Saved',{id:d.id,name:d.name,content});
      d.deletedOnDisk = false;
      try {
        await snapshot(path, content, 'user', project());
      } catch {
        Notify.create({ type: 'warning', message: 'Saved, but version history could not be updated.' });
      }
      return !isDirty(d);
    } catch (error) {
      Notify.create({
        type: 'negative', message: String(error),
        actions: [{ label: 'Save a copy', handler: () => void saveCopy(id) }],
      });
      return false;
    } finally {
      saving.delete(d);
      if (reserved) destinations.delete(reserved);
    }
  }

  async function saveCopy(id: string) {
    const d = get(id);
    if (!d) return;
    const path = await host.call('dialog:saveAs', { defaultPath: 'Copy of ' + d.name });
    if (!path) return;
    try {
      if (get(path) || destinations.has(path)) throw new Error('Choose a different filename.');
      await host.call('fs:writeFile', { path, content: d.content, expected: null });
      Notify.create({ type: 'positive', message: 'Saved a copy. The original tab is unchanged.' });
    } catch (error) {
      Notify.create({ type: 'negative', message: String(error) });
    }
  }

  function close(id: string) {
    assistantUndo.value.delete(id);
    const i = docs.value.findIndex((d) => d.id === id);
    if (i < 0) return;
    docs.value.splice(i, 1);
    if (activeId.value === id) activeId.value = docs.value[Math.min(i, docs.value.length - 1)]?.id ?? null;
  }

  // ---- external file system events ----
  async function onExternalChange(path: string) {
    const d = get(path);
    let content: string;
    try {
      content = await host.call('fs:readFile', { path });
    } catch {
      return;
    }
    if (d) {
      d.deletedOnDisk = false;
      if (content === d.savedContent) return;
    }
    await snapshot(path, content, 'external', project());
    if (!d) return;
    if (!isDirty(d)) {
      d.content = d.savedContent = content;
      d.externalRev++;
    } else {
      Notify.create({
        type: 'warning',
        message: `${d.name} changed on disk`,
        actions: [
          {
            label: 'Reload',
            color: 'white',
            handler: () => {
              d.content = d.savedContent = content;
              d.externalRev++;
            },
          },
          { label: 'Keep mine', color: 'white', handler: () => { d.savedContent = content; } },
        ],
      });
    }
  }

  async function onExternalDelete(path: string) {
    await markDeleted(path);
    const d = get(path);
    if (d) d.deletedOnDisk = true;
  }

  /** A file or folder was renamed from inside the app: open documents follow it. */
  function renamed(from: string, to: string) {
    for (const d of docs.value) {
      if (!d.path || (d.path !== from && !d.path.startsWith(from + '/') && !d.path.startsWith(from + '\\'))) continue;
      const next = to + d.path.slice(from.length);
      if (activeId.value === d.id) activeId.value = next;
      d.id = next;
      d.path = next;
      d.name = basename(next);
      automate('Moved',d);
    }
  }

  return {
    docs, activeId, active, isDirty, get, renamed,
    undoAssistant, canUndoAssistant, open, newUntitled, update, stageReplacements, replaceContent, save, saveCopy, close,
    onExternalChange, onExternalDelete,
  };
});
