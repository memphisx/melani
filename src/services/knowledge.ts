import { properties } from './properties';
import { checklist, parseMarkdown } from './markdown';
import { destinations, splitTarget, wikiIndex } from './wiki';
import { noteTags } from './notes';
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
  const wiki = wikiIndex(tree);
  const template = !entry.note && /^.+\.template\.md$/i.test(entry.name);
  const fields = properties(entry.content,true).fields;
  const tags = new Set(noteTags(prose));
  for (const field of fields) {
    if(field.type==='Relation')wiki.references.set(fold(field.value),field.value);
    if (fold(field.key) !== 'tags') continue;
    for (const tag of field.value.split(',')) {
      const name = fold(tag.trim()).replace(/^#/, '');
      if (name) tags.add(name);
    }
  }
  return { ...entry, fields, names, template, tasks: template ? [] : checklist(entry.content, tree), tags: [...tags], ...wiki, links: [...wiki.references.keys()].map(k => splitTarget(k).name),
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
  const resolve = destinations(pages);
  const issues: { source: Page; label: string; candidates: Page[]; anchorProblem?: string }[] = [];
  for (const source of pages) {
    for (const label of source.references.values()) {
      const { candidates, problem } = resolve(source, label);
      if (problem) issues.push({ source, label, candidates, ...(candidates.length === 1 ? { anchorProblem: problem } : {}) });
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
  { name:'Book manuscript',text:'---\ntitle: My book\n---\n# Preface\n\n<!-- pagebreak -->\n\n# Chapter one\n\n## First scene\n\n<!-- pagebreak -->\n\n# Acknowledgements\n' },
  { name:'Academic paper',text:'# Paper title\n\nAuthor · Affiliation\n\n## Abstract\n\n## Introduction\n\n## Methods\n\n## Results\n\n## Discussion\n\n## Conclusions\n\n## References\n' },
  { name:'Report',text:'# Report\n\n## Executive summary\n\n## Objectives\n\n## Findings\n\n## Recommendations\n\n## Appendix\n' },
  { name: 'Character sheet', text: '---\npublish: false\n---\n# Character\n\n## Motivation\n\n## Relationships\n\n## Arc\n' },
  { name: 'Location sheet', text: '---\npublish: false\n---\n# Location\n\n## Geography\n\n## Atmosphere\n\n## Scenes\n' },
  { name: 'Research sheet', text: '---\npublish: false\n---\n# Research\n\n## Sources\n\n## Evidence\n\n## Questions\n' },
  { name: 'Article', text: '# Article title\n\n## Introduction\n\n## Main argument\n\n## Conclusion\n\n## References\n' },
  { name: 'Project brief', text: '# Project brief\n\n## Purpose\n\n## Scope\n\n## Milestones\n\n- [ ] First draft\n' },
  { name: 'Meeting notes', text: '# Meeting notes\n\n## Attendees\n\n## Decisions\n\n## Actions\n\n- [ ] Follow up\n' },
  { name: 'Research note', text: '# Research note\n\n## Source\n\n## Findings\n\n## Questions\n' },
];

export interface Collection { formula?:string; group?:string; aggregate?:string; descending?:boolean; view?: string; columns?: string[]; sort?: string; name: string; property: string; value: string; tag: string; folder: string }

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

/** Reuse parsing work only. Callers still read every source before comparing. */
export function pageCache(maxPages=600,maxChars=2000000) {
  const pages=new Map<string,Page>();
  let chars=0;
  function clear(){pages.clear();chars=0;}
  function read(entry:Entry) {
    const {id,name,content,note}=entry;
    const previous=pages.get(id);
    if(previous) {
      pages.delete(id);
      chars-=previous.content.length;
    }
    const page=previous && previous.name===name && previous.content===content && previous.note===note
      ? previous : indexEntry({id,name,content,...(note ? {note:true} : {})});
    if(content.length<=maxChars && maxPages>0) {
      pages.set(id,page); chars+=content.length;
      while(pages.size>maxPages || chars>maxChars) {
        const first=pages.values().next().value!;
        pages.delete(first.id);
        chars-=first.content.length;
      }
    }
    return page;
  }
  return {clear,read};
}
