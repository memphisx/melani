import { properties } from './properties';
import { checklist, parseMarkdown } from './markdown';
import { noteLinks, noteTags } from './notes';
import type { Nodes } from 'mdast';

export interface Entry { id: string; name: string; content: string; note?: boolean }
const fold = (s: string) => s.normalize().toLowerCase();
const stem = (s: string) => s.replace(/\.(md|markdown|mdx|txt)$/i, '');

export function indexEntry(entry: Entry) {
  const chunks: string[] = [];
  let heading = '';
  function visit(node: Nodes) {
    if (node.type === 'text') chunks.push(node.value);
    if ('children' in node) {
      const start = chunks.length;
      node.children.forEach(visit);
      if (node.type === 'heading' && !heading) heading = chunks.slice(start).join('').trim();
    }
  }
  const tree = parseMarkdown(entry.content);
  visit(tree);
  const prose = chunks.join('\n');
  const names = [...new Set([entry.note ? entry.name : stem(entry.name), heading].filter(Boolean).map(fold))];
  const references = new Map(noteLinks(prose).map(label => [fold(label), label]));
  const template = !entry.note && /^.+\.template\.md$/i.test(entry.name);
  const fields = properties(entry.content).fields;
  const tags = new Set(noteTags(prose));
  for (const field of fields) {
    if (fold(field.key) !== 'tags') continue;
    for (const tag of field.value.split(',')) {
      const name = fold(tag.trim()).replace(/^#/, '');
      if (name) tags.add(name);
    }
  }
  return { ...entry, fields, names, template, tasks: template ? [] : checklist(entry.content, tree), tags: [...tags], references, links: [...references.keys()],
    plain: fold(prose.replace(/\[\[[^\[\]\n]+\]\]/g, ' ')), search: fold(entry.name + '\n' + entry.content) };
}
export type Page = ReturnType<typeof indexEntry>;

export function matches(page: Page, query: string) {
  return fold(query).trim().split(/\s+/).every(t => t.startsWith('#') && t.length > 1
    ? page.tags.includes(t.slice(1)) : page.search.includes(t));
}

// Build the title index once for the whole workspace. Multiple aliases on the
// same page count as one destination. A reference to its own page is valid.
export function linkIssues(pages: Page[]) {
  const targets = new Map<string, Page[]>();
  for (const page of pages) {
    for (const name of page.names) {
      if (!targets.has(name)) targets.set(name, []);
      targets.get(name)!.push(page);
    }
  }
  const issues: { source: Page; label: string; candidates: Page[] }[] = [];
  for (const source of pages) {
    for (const [key, label] of source.references) {
      const candidates = targets.get(key) ?? [];
      if (candidates.length !== 1) issues.push({ source, label, candidates });
    }
  }
  return issues;
}

export function connections(pages: Page[], selected: Page) {
  const others = pages.filter(p => p.id !== selected.id);
  const outgoing = others.filter(p => p.names.some(n => selected.links.includes(n)));
  const incoming = others.filter(p => selected.names.some(n => p.links.includes(n)));
  const terms = selected.names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp('(?:^|[^\\p{L}\\p{N}_])(?:' + terms.join('|') + ')(?![\\p{L}\\p{N}_])', 'u');
  const mentions = terms.length ? others.filter(p => pattern.test(p.plain)) : [];
  return { outgoing, incoming, mentions, neighbours: [...new Set([...outgoing, ...incoming])] };
}

export const templates = [
  { name: 'Article', text: '# Article title\n\n## Introduction\n\n## Main argument\n\n## Conclusion\n\n## References\n' },
  { name: 'Project brief', text: '# Project brief\n\n## Purpose\n\n## Scope\n\n## Milestones\n\n- [ ] First draft\n' },
  { name: 'Meeting notes', text: '# Meeting notes\n\n## Attendees\n\n## Decisions\n\n## Actions\n\n- [ ] Follow up\n' },
  { name: 'Research note', text: '# Research note\n\n## Source\n\n## Findings\n\n## Questions\n' },
];

export interface Collection { name: string; property: string; value: string; tag: string; folder: string }

export function inCollection(page: Page, filter: Collection, root: string) {
  const tag = fold(filter.tag.trim()).replace(/^#/, '');
  if (tag && !page.tags.includes(tag)) return false;
  const folder = filter.folder.trim().replaceAll('\\', '/').replace(/^\/+|\/+$/g, '');
  if (folder) {
    const prefix = root.replaceAll('\\', '/').replace(/\/$/, '') + '/' + folder + '/';
    if (page.note || !root || !page.id.replaceAll('\\', '/').startsWith(prefix)) return false;
  }
  const key = fold(filter.property.trim()), value = fold(filter.value.trim());
  if (!key && !value) return true;
  return page.fields.some(f => (!key || fold(f.key) === key) && (!value || fold(f.value) === value));
}
