import type { Nodes } from 'mdast';
import { parseMarkdown } from './markdown';

export function references(source: string) {
  const uses = new Map<string, number>();
  const entries: { id: string; label: string; body: string; start: number; end: number; editable: boolean }[] = [];
  function visit(node: Nodes, top = false) {
    if (node.type === 'footnoteReference') uses.set(node.identifier, (uses.get(node.identifier) ?? 0) + 1);
    if (node.type === 'footnoteDefinition') {
      const start = node.position!.start.offset!, end = node.position!.end.offset!;
      const label = node.label ?? node.identifier;
      const raw = source.slice(start, end);
      entries.push({ id: node.identifier, label, start, end,
        body: raw.slice(raw.indexOf(']:') + 2).trim(),
        editable: top && !/[\r\n]/.test(raw) && /^[\w-]+$/.test(label) });
    }
    if ('children' in node) node.children.forEach(child => visit(child, node.type === 'root'));
  }
  visit(parseMarkdown(source));
  return entries.map(entry => ({ ...entry, count: uses.get(entry.id) ?? 0 }));
}

export function nextLabel(source: string, citation: boolean) {
  const labels = new Set(Array.from(source.matchAll(/\[\^((?:cite-)?\d+)\]/gi), m => m[1]!.toLowerCase()));
  const prefix = citation ? 'cite-' : '';
  let n = 1;
  while (labels.has(prefix + n)) n++;
  return prefix + n;
}

// CodeMirror offsets use LF even for CRLF files. Validate against that same buffer.
export function referenceChanges(source: string, at: number, label: string, body?: string) {
  const marker = '[^' + label + ']';
  const suffix = body ? '\n\n' + marker + ': ' + body + '\n' : '';
  const after = source.slice(0, at) + marker + source.slice(at) + suffix;
  let valid = false;
  function check(node: Nodes) {
    if (node.type === 'footnoteReference' && node.position?.start.offset === at && node.label === label) valid = true;
    if ('children' in node) node.children.forEach(check);
  }
  check(parseMarkdown(after));
  if (!valid) return null;
  return [{ from: at, insert: marker }, { from: source.length, insert: suffix }];
}
