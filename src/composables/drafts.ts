import { watch, onBeforeUnmount } from 'vue';
import { Notify } from 'quasar';
import { browserMode } from '@/boot/host';
import { download } from '@/services/browser';
import { db } from '@/services/db';
import { useDocumentsStore, type Doc } from '@/stores/documents';

// Independent keys prevent two windows editing the same file from overwriting each other's drafts.
export const session = crypto.randomUUID();

export function useDrafts() {
  const docs = useDocumentsStore();
  const entries = new Map<Doc, { key: string; last: string; timer?: number }>();
  let warned = false;
  function failed(doc?:Doc) {
    if (!warned) Notify.create({ type: 'warning', message: 'Draft recovery unavailable. Save your edits before closing.',
      ...(doc && browserMode ? {timeout:0,actions:[{label:'Download Markdown',handler:() => download(doc.name,doc.content)},{label:'Dismiss'}]} : {}) });
    warned = true;
  }
  function flush(doc: Doc) {
    const entry = entries.get(doc);
    if (!entry) return;
    window.clearTimeout(entry.timer);
    delete entry.timer;
    void db.drafts.put({ key: entry.key, session, name: doc.name, content: doc.content, updatedAt: Date.now() }).then(() => { warned = false; }).catch(() => failed(doc));
  }
  watch(() => docs.docs.map(d => [d, d.content, d.savedContent] as const), () => {
    for (const [doc, entry] of entries) {
      if (docs.docs.includes(doc) && docs.isDirty(doc)) continue;
      window.clearTimeout(entry.timer);
      entries.delete(doc);
      void db.drafts.delete(entry.key).catch(() => failed());
    }
    for (const doc of docs.docs.filter(docs.isDirty)) {
      const entry = entries.get(doc);
      if (!entry) {
        entries.set(doc, { key: crypto.randomUUID(), last: doc.content });
        flush(doc);
      } else if (entry.last !== doc.content) {
        entry.last = doc.content;
        entry.timer ??= window.setTimeout(() => flush(doc), 350);
      }
    }
  });
  const flushAll = () => entries.forEach((_, doc) => flush(doc));
  document.addEventListener('visibilitychange', flushAll);
  window.addEventListener('pagehide', flushAll);
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', flushAll);
    window.removeEventListener('pagehide', flushAll);
    entries.forEach(e => window.clearTimeout(e.timer));
  });
}
