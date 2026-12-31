import type { Definition, FootnoteDefinition, Nodes, Root } from 'mdast';
import { audienceMarkdown } from './slides';
import { numberReferences } from './sections';
import { parseMarkdown } from './markdown';

export const pageBreak = /^\s*<!--\s*pagebreak\s*-->\s*$/i;
export const xmlText = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

// Expand reference-style links and collect footnotes once for all export formats.
export function exportTree(markdown: string): Root {
  const root = parseMarkdown(xmlText(audienceMarkdown(markdown)));
  const definitions = new Map<string, Definition>();
  const notes = new Map<string, FootnoteDefinition>();
  const order = new Map<string, number>();
  function collect(node: Nodes) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
    if (node.type === 'footnoteDefinition') notes.set(node.identifier, node);
    if ('children' in node) node.children.forEach(collect);
  }
  function resolve(node: Nodes) {
    if (!('children' in node)) return;
    node.children = node.children.filter(child => child.type !== 'footnoteDefinition');
    node.children.forEach((child, index) => {
      if (child.type === 'footnoteReference') {
        if (!order.has(child.identifier)) order.set(child.identifier, order.size + 1);
        node.children[index] = { type: 'text', value: '[' + order.get(child.identifier) + ']' };
      } else if (child.type === 'linkReference' || child.type === 'imageReference') {
        const def = definitions.get(child.identifier);
        if (!def) return;
        node.children[index] = child.type === 'linkReference'
          ? { type: 'link', url: def.url, children: child.children }
          : { type: 'image', url: def.url, alt: child.alt ?? '', title: def.title ?? null };
      }
      resolve(child);
    });
  }
  collect(root);
  resolve(root);
  // Resolve nested references before splitting the shared numbering into sections.
  for (const id of order.keys()) {
    const note = notes.get(id);
    if (note) resolve(note);
  }
  for (const title of ['Notes', 'Bibliography']) {
    const section = [...order].filter(([id]) => id.startsWith('cite-') === (title === 'Bibliography'));
    if (!section.length) continue;
    root.children.push({ type: 'heading', depth: 2, children: [{ type: 'text', value: title }] });
    for (const [id, number] of section) {
      const note = notes.get(id);
      if (!note) continue;
      if (note.children[0]?.type !== 'paragraph') note.children.unshift({ type: 'paragraph', children: [] });
      const first = note.children[0];
      if (first?.type === 'paragraph') first.children.unshift({ type: 'text', value: '[' + number + '] ' });
      root.children.push(...note.children);
    }
  }
  numberReferences(root);
  return root;
}
