import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { db, type AnnotationRecord } from '@/services/db';
import { makeQuote, resolveQuote, locatePlainText } from '@/services/anchor';
import { useDocumentsStore } from './documents';

export interface ResolvedAnnotation extends AnnotationRecord {
  /** null when the annotated text can no longer be found */
  range: { start: number; end: number } | null;
}

export const useAnnotationsStore = defineStore('annotations', () => {
  const docs = useDocumentsStore();
  const items = ref<AnnotationRecord[]>([]);
  const focusedId = ref<string | null>(null);

  async function loadFor(path: string | null | undefined) {
    items.value = [];
    focusedId.value = null;
    if (!path) return;
    const notes = await db.annotations.where('path').equals(path).toArray();
    if (docs.active?.id === path) items.value = notes;
  }
  watch(() => docs.active?.id, (id) => void loadFor(id), { immediate: true });

  /** Annotations of the active doc, re-anchored against current content. */
  const resolved = computed<ResolvedAnnotation[]>(() => {
    const content = docs.active?.content ?? '';
    return items.value
      .map((a) => ({ ...a, range: resolveQuote(content, { exact: a.exact, prefix: a.prefix, suffix: a.suffix, start: a.start }) }))
      .sort((a, b) => (a.range?.start ?? Infinity) - (b.range?.start ?? Infinity));
  });
  const open = computed(() => resolved.value.filter((a) => a.status === 'open'));

  async function add(sel: { text: string; start: number; end: number }, note: string) {
    const d = docs.active;
    if (!d) throw new Error('No active document');
    const range = sel.start >= 0 ? { start: sel.start, end: sel.end } : locatePlainText(d.content, sel.text);
    if (!range) throw new Error('Could not locate the selected text in the markdown');
    const q = makeQuote(d.content, range.start, range.end);
    const now = Date.now();
    const rec: AnnotationRecord = {
      id: crypto.randomUUID(),
      path: d.id,
      exact: q.exact,
      prefix: q.prefix,
      suffix: q.suffix,
      start: q.start,
      end: range.end,
      note,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    await db.annotations.put(rec);
    if (docs.active?.id === rec.path && !items.value.some(item => item.id === rec.id)) items.value.push(rec);
    return rec;
  }

  async function patch(id: string, p: Partial<Pick<AnnotationRecord, 'note' | 'status'>>) {
    const a = items.value.find((x) => x.id === id) ?? (await db.annotations.get(id));
    if (!a) throw new Error(`Annotation ${id} not found`);
    Object.assign(a, p, { updatedAt: Date.now() });
    await db.annotations.put({ ...a });
  }

  async function remove(id: string) {
    await db.annotations.delete(id);
    items.value = items.value.filter((a) => a.id !== id);
  }

  /** Persist re-anchored offsets so hints stay fresh (called on save). */
  async function persistAnchors() {
    const content = docs.active?.content ?? '';
    for (const a of resolved.value) {
      if (!a.range) continue;
      const q = makeQuote(content, a.range.start, a.range.end);
      const rec = items.value.find((x) => x.id === a.id)!;
      Object.assign(rec, { prefix: q.prefix, suffix: q.suffix, start: q.start, end: a.range.end });
      await db.annotations.put({ ...rec });
    }
  }

  /** For MCP: annotations of any path (not only the active doc). */
  async function listForPath(path: string, content: string): Promise<ResolvedAnnotation[]> {
    const list = await db.annotations.where('path').equals(path).toArray();
    return list.map((a) => ({ ...a, range: resolveQuote(content, { exact: a.exact, prefix: a.prefix, suffix: a.suffix, start: a.start }) }));
  }

  return { items, resolved, open, focusedId, add, patch, remove, persistAnchors, listForPath, reload: () => loadFor(docs.active?.id) };
});
