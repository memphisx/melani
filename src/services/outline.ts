import { parseMarkdown } from './markdown';
import type { Nodes } from 'mdast';

export interface Section {
  label: string;
  depth: number;
  offset: number;
  index: number;
  start: number;
  end: number;
  parent: number;
  nested: boolean;
  previous: number;
  next: number;
  branch: boolean;
  key: string;
}

function label(n: Nodes): string {
  if (n.type === 'text' || n.type === 'inlineCode') return n.value;
  if (n.type === 'image') return n.alt ?? '';
  return 'children' in n ? n.children.map(label).join('') : '';
}

export function sections(md: string) {
  const rows: Section[] = [];
  const stack: number[] = [];
  const last = new Map<number, number>();
  const counts = new Map<string, number>();
  let index = 0;
  let crlf = 0;
  let scanned = 0;
  function countHeadings(n: Nodes) {
    if (n.type === 'heading') {
      const parent = stack.at(-1) ?? -1;
      if (parent >= 0) rows[parent]!.branch = true;
      const start = n.position!.start.offset!;
      crlf += md.slice(scanned, start).match(/\r\n/g)?.length ?? 0;
      scanned = start;
      rows.push({ label: label(n) || 'Untitled heading', depth: n.depth, offset: start - crlf, index: index++,
        start, end: n.position!.end.offset!, parent, nested: true, previous: -1, next: -1, branch: false, key: 'nested-' + start });
    }
    else if ('children' in n) n.children.forEach(countHeadings);
  }
  for (const n of parseMarkdown(md).children) {
    // Nested headings still count in the rich editor, but cannot be moved out of a list or quote.
    if (n.type !== 'heading') {
      countHeadings(n);
      continue;
    }
    const pos = n.position!.start;
    const start = pos.offset! - pos.column + 1;
    crlf += md.slice(scanned, start).match(/\r\n/g)?.length ?? 0;
    scanned = start;
    while (stack.length && rows[stack.at(-1)!]!.depth >= n.depth) rows[stack.pop()!]!.end = start;
    const owner = stack.at(-1) ?? -1;
    if (owner >= 0) rows[owner]!.branch = true;
    const previous = last.get(owner);
    const title = label(n) || 'Untitled heading';
    const path = JSON.stringify([owner, n.depth, title]);
    const number = counts.get(path) ?? 0;
    counts.set(path, number + 1);
    const row: Section = {
      label: title, depth: n.depth, offset: pos.offset! - crlf, index: index++,
      start, end: md.length, parent: owner, nested: false, previous: -1, next: -1,
      branch: false, key: path + number,
    };
    if (previous !== undefined && rows[previous]!.depth === n.depth) {
      row.previous = previous;
      rows[previous]!.next = rows.length;
    }
    last.set(owner, rows.length);
    stack.push(rows.length);
    rows.push(row);
  }
  return rows;
}

export function moveSection(md: string, from: number, to: number) {
  const rows = sections(md);
  const a = rows[from], b = rows[to];
  if (!a || !b || a.nested || b.nested || a === b || a.parent !== b.parent || a.depth !== b.depth) return;
  // Moving across slide boundaries or speaker notes could make private text public.
  if (/^\s*<!-- (?:notes|slide) -->\s*$/m.test(md)) return;
  const left = from < to ? a.start : b.start;
  const right = from < to ? b.end : a.end;
  const middle = from < to ? a.end : a.start;
  const first = md.slice(left, middle);
  const second = md.slice(middle, right);
  const trailing = (s: string) => s.match(/(?:\r\n|\n|\r)+$/)?.[0] ?? '';
  const gap = trailing(first), suffix = trailing(second);
  const result = md.slice(0, left) + second.slice(0, second.length - suffix.length) +
    gap + first.slice(0, first.length - gap.length) + suffix + md.slice(right);
  // Check the moved blocks still parse, including setext headings and unfinished fences.
  const expected = [...rows];
  const count = rows.filter(r => r.start >= a.start && r.start < a.end).length;
  const moved = expected.splice(from, count);
  const insert = from < to ? expected.filter(r => r.start < b.end).length : to;
  expected.splice(insert, 0, ...moved);
  const after = sections(result);
  if (after.length !== expected.length || after.some((r, i) =>
    r.depth !== expected[i]!.depth || r.label !== expected[i]!.label)) return;
  return { content: result, index: insert };
}

// Unlike position-based outline keys, these survive inserting unrelated siblings.
export function bookmarkKeys(rows: Section[]) {
  const keys: string[] = [];
  const seen = new Map<string, number>();
  for (const row of rows) {
    const path = (keys[row.parent] ?? '') + '/' + JSON.stringify([row.depth, row.label]);
    const occurrence = seen.get(path) ?? 0;
    seen.set(path, occurrence + 1);
    keys.push(path + ':' + occurrence);
  }
  return keys;
}
