import type { Nodes, Root } from 'mdast';
import { parseMarkdown } from './markdown';

export interface LayoutSection {
  landscape: boolean;
  columns: number;
  header: string;
  footer: string;
}
export const defaultSection = (): LayoutSection => ({ landscape: false, columns: 1, header: '', footer: '' });
export function readSection(raw: string): LayoutSection | undefined {
  const m = /^<!-- section: (.+) -->$/.exec(raw.trim());
  if (!m) return;
  try {
    const s = JSON.parse(decodeURIComponent(m[1]!));
    if (
      typeof s.landscape === 'boolean' &&
      [1, 2, 3].includes(s.columns) &&
      [s.header, s.footer].every((v) => typeof v === 'string' && v.length <= 100 && !/[\r\n]/.test(v))
    )
      return { landscape: s.landscape, columns: s.columns, header: s.header, footer: s.footer };
  } catch {
    return;
  }
}
export function sectionAt(md: string, start: number) {
  const prev = parseMarkdown(md)
    .children.filter((n) => n.position!.end.offset! <= start)
    .at(-1);
  if (prev?.type === 'html' && readSection(prev.value))
    return { start: prev.position!.start.offset!, value: readSection(prev.value)! };
}
export function setSection(md: string, start: number, value?: LayoutSection) {
  const marker = value
    ? '<!-- section: ' + encodeURIComponent(JSON.stringify(value)).replaceAll('-', '%2D') + ' -->\n\n'
    : '';
  return md.slice(0, sectionAt(md, start)?.start ?? start) + marker + md.slice(start);
}
export function layoutSections(root: Root) {
  const list: { layout?: LayoutSection; root: Root }[] = [];
  let current: { layout?: LayoutSection; root: Root } = { root: { type: 'root', children: [] } };
  for (const n of root.children) {
    const section = n.type === 'html' && readSection(n.value);
    if (section) {
      if (current.root.children.length) list.push(current);
      current = { layout: section, root: { type: 'root', children: [] } };
    } else current.root.children.push(n);
  }
  list.push(current);
  return list;
}
// Resolve only text nodes. Code, raw HTML, URLs and the editable Markdown remain literal.
export function numberReferences(root: Root) {
  const counters = { figure: 0, table: 0 },
    labels = new Map<string, string>(),
    index = new Map<string, Set<string>>();
  const texts: Extract<Nodes, { type: 'text' }>[] = [];
  let heading = 'Introduction';
  function visit(node: Nodes) {
    if (node.type === 'heading')
      heading =
        node.children
          .filter((n) => n.type === 'text')
          .map((n) => n.value)
          .join(' ') || heading;
    if (node.type === 'text') {
      texts.push(node);
      node.value = node.value
        .replace(/{{(figure|table):([\w-]+)}}/g, (raw, kind: keyof typeof counters, id: string) => {
          if (labels.has(id)) return raw;
          const label = (kind === 'figure' ? 'Figure ' : 'Table ') + ++counters[kind];
          labels.set(id, label);
          return label;
        })
        .replace(/{{index:([^{}\n]{1,100})}}/g, (_, term: string) => {
          if (!index.has(term)) index.set(term, new Set());
          index.get(term)!.add(heading);
          return term;
        });
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(root);
  for (const node of texts)
    node.value = node.value.replace(/{{ref:([\w-]+)}}/g, (raw, id: string) => labels.get(id) ?? raw);
  if (index.size) {
    root.children.push({ type: 'heading', depth: 2, children: [{ type: 'text', value: 'Index' }] });
    for (const term of [...index.keys()].sort((a, b) => a.localeCompare(b)))
      root.children.push({
        type: 'paragraph',
        children: [{ type: 'text', value: term + ' — ' + [...index.get(term)!].join(', ') }],
      });
  }
}
