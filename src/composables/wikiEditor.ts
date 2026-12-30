import { ref, watch } from 'vue';
import { Notify } from 'quasar';
import type { Node as PMNode } from '@milkdown/kit/prose/model';
import { Decoration } from '@milkdown/kit/prose/view';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { useUiStore } from '@/stores/ui';
import { indexEntry } from '@/services/knowledge';
import { destinations, foldTitle, previewText, wikiPattern } from '@/services/wiki';
import { followReference, workspacePages } from './wiki';

export function useWikiEditor(refresh: () => void) {
  const docs = useDocumentsStore(), ws = useWorkspaceStore(), ui = useUiStore();
  const previews = new Map<string, string>();
  let disposed = false;
  async function resolve(id: string, cancelled: () => boolean) {
    if (cancelled()) return;
    const { pages, partial } = await workspacePages(cancelled);
    if (cancelled()) return;
    const source = pages.find(p => p.id === id);
    if (!source || partial) throw new Error('Unable to check all reference destinations.');
    const find = destinations(pages);
    return (label: string) => find(source, label);
  }
  async function open(label: string) {
    const id = docs.activeId;
    if (!id) return;
    try {
      if (label.startsWith('#') && docs.active) {
        const page = indexEntry(docs.active);
        const { problem, target } = destinations([page])(page, label);
        if (target) await followReference(target);
        else Notify.create({ message: problem + ' · ' + label });
        return;
      }
      const find = await resolve(id, () => disposed || id !== docs.activeId);
      if (!find) return;
      const { problem, target } = find(label);
      if (target) await followReference(target);
      else Notify.create({ message: problem + ' · ' + label });
    } catch (e) { Notify.create({ message: (e as Error).message, type: 'negative' }); }
  }
  // Track the actual editor decorations, not wiki-like examples in fenced code.
  const labels = ref('');
  watch([labels, () => docs.activeId, () => ws.root, () => ws.treeRev, () => ws.contentRev,
    () => ui.wikiRevision, () => ws.exclusions], ([keys, id], _, cleanup) => {
    for (const key of previews.keys()) if (!key.startsWith('#')) previews.delete(key);
    if (!keys || !id) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const find = await resolve(id, () => stale);
        if (!find || stale) return;
        for (const key of keys.split('\n')) {
          const { problem, target } = find(key);
          previews.set(key, target ? previewText(target.page, target.range) || 'Empty reference' : problem!);
        }
      } catch {
        if (stale) return;
        for (const key of keys.split('\n')) previews.set(key, 'Unable to load reference');
      }
      refresh();
    }, 250);
    cleanup(() => { stale = true; clearTimeout(timer); });
  }, { immediate: true });

  // Re-evaluate same-document sections without reading other files while typing.
  const local = ref('');
  watch([local, () => local.value ? docs.active?.content : undefined], ([keys], _, cleanup) => {
    for (const key of previews.keys()) if (key.startsWith('#')) previews.delete(key);
    if (!keys) return;
    const timer = setTimeout(() => {
      if (!docs.active || disposed) return;
      const source = indexEntry(docs.active);
      const find = destinations([source]);
      for (const key of keys.split('\n')) {
        const { problem, target } = find(source, key);
        previews.set(key, target ? previewText(source, target.range) || 'Empty reference' : problem!);
      }
      refresh();
    }, 180);
    cleanup(() => clearTimeout(timer));
  });

  function decorate(doc: PMNode, decos: Decoration[]) {
    const external = new Set<string>(), internal = new Set<string>();
    doc.descendants((node, pos, parent) => {
      if (!node.isText || !node.text?.includes('[[') || parent?.type.spec.code ||
          node.marks.some(m => m.type.spec.code || m.type.name === 'link' || m.type.name === 'inlineCode')) return;
      for (const match of node.text.matchAll(wikiPattern)) {
        const label = match[2]!.trim();
        if (!label) continue;
        const from = pos + match.index, to = from + match[0].length;
        decos.push(Decoration.inline(from, to, {
          class: 'mm-wiki', 'data-wiki': label, role: 'link', tabindex: '0', title: 'Open ' + label,
        }));
        if (!match[1]) continue;
        const key = foldTitle(label);
        if (key.startsWith('#')) internal.add(key);
        else external.add(key);
        const text = previews.get(key) ?? 'Loading reference…';
        decos.push(Decoration.widget(to, () => {
          const span = document.createElement('span');
          span.className = 'mm-embed';
          span.textContent = text;
          span.contentEditable = 'false';
          return span;
        }, { key: label + '\n' + text, side: 1, ignoreSelection: true }));
      }
    });
    labels.value = [...external].join('\n');
    local.value = [...internal].join('\n');
  }
  function activate(event: Event) {
    if (event instanceof KeyboardEvent && event.key !== 'Enter') return false;
    const label = (event.target as HTMLElement)?.closest?.('[data-wiki]')?.getAttribute('data-wiki');
    if (!label) return false;
    event.preventDefault();
    void open(label);
    return true;
  }
  return { decorate, activate, dispose: () => { disposed = true; } };
}
