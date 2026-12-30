import type { Nodes, Root } from 'mdast';
import type { Page } from './knowledge';
import { frontMatter, parseMarkdown } from './markdown';

export const foldTitle = (s: string) => s.trim().normalize().toLowerCase();
export const wikiPattern = /(!?)\[\[([^\[\]\r\n]+)\]\]/g;
export function splitTarget(label: string) {
  // A trailing hash or a hash before whitespace can be part of a title such as C#.
  const hash = label.search(/#(?=[^\s#])/);
  return hash < 0 ? { name: label.trim(), anchor: '' }
    : { name: label.slice(0, hash).trim(), anchor: label.slice(hash + 1).trim() };
}

export interface Destination { start: number; end: number; heading?: number; block?: string }
const blockMarker = /(?:^|\s)\^([\p{L}\p{N}_-]+)\s*$/u;
function plain(n: Nodes): string {
  if (n.type === 'image') return n.alt ?? '';
  if ('value' in n) return n.type === 'html' ? '' : n.value;
  if (n.type === 'paragraph') {
    const text = n.children.map(plain).join('');
    return n.children.at(-1)?.type === 'text' ? text.replace(blockMarker, '') : text;
  }
  if (n.type === 'break') return '\n';
  if ('children' in n) return n.children.map(plain).join(
    ['paragraph', 'heading', 'strong', 'emphasis', 'delete', 'link', 'linkReference'].includes(n.type) ? '' : '\n');
  return '';
}

export function wikiIndex(tree: Root) {
  const anchors = new Map<string, Destination[]>();
  const references = new Map<string, string>();
  const embeds = new Set<string>();
  const stack: { depth: number; destination: Destination }[] = [];
  let heading = 0;
  function add(label: string, destination: Destination) {
    const key = foldTitle(label);
    if (!anchors.has(key)) anchors.set(key, []);
    anchors.get(key)!.push(destination);
  }
  function visit(n: Nodes) {
    const start = n.position?.start.offset;
    const end = n.position?.end.offset;
    if (n.type === 'heading' && start != null) {
      while (stack.length && stack.at(-1)!.depth >= n.depth) stack.pop()!.destination.end = start;
      const destination = { start, end: tree.position!.end.offset!, heading: heading++ };
      stack.push({ depth: n.depth, destination });
      add(plain(n), destination);
    }
    if (n.type === 'paragraph' && start != null && end != null) {
      const last = n.children.at(-1);
      const id = last?.type === 'text' && blockMarker.exec(last.value)?.[1];
      if (id) add('^' + id, { start, end, block: id });
    }
    if (n.type === 'text') {
      for (const match of n.value.matchAll(wikiPattern)) {
        const label = match[2]!.trim();
        if (!label) continue;
        const key = foldTitle(label);
        references.set(key, label);
        if (match[1]) embeds.add(key);
      }
    }
    if ('children' in n && n.type !== 'link' && n.type !== 'linkReference') n.children.forEach(visit);
  }
  visit(tree);
  return { anchors, references, embeds };
}

export function destinations(pages: Page[]) {
  const targets = new Map<string, Page[]>();
  for (const page of pages) for (const name of page.names) {
    if (!targets.has(name)) targets.set(name, []);
    targets.get(name)!.push(page);
  }
  return (source: Page, label: string) => {
    const { name, anchor } = splitTarget(label);
    const candidates = name ? targets.get(foldTitle(name)) ?? [] : [source];
    if (candidates.length !== 1) return { candidates, problem: candidates.length ? 'Multiple matches' : 'Missing' };
    const page = candidates[0]!;
    const ranges = anchor ? page.anchors.get(foldTitle(anchor)) ?? [] : [
      { start: frontMatter(page.content).length, end: page.content.length } as Destination,
    ];
    if (ranges.length !== 1) return { candidates, problem: ranges.length ? 'Repeated anchor' : 'Missing anchor' };
    return { candidates, target: { page, range: ranges[0]! } };
  };
}

// Text only. Never follow nested embeds, load assets or interpret pasted HTML.
export function previewText(page: Page, range: Destination) {
  return plain(parseMarkdown(page.content.slice(range.start, range.end))).trim();
}
