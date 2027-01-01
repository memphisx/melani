import { indexEntry, type Page } from './knowledge';
import { destinations, wikiPattern } from './wiki';
import { parseMarkdown } from './markdown';
import type { Nodes } from 'mdast';

export function expandEmbeds(source: Page, pages: Page[]) {
  const resolve = destinations(pages),
    included = new Set<string>(),
    issues = new Set<string>();
  let budget = 8_000_000,
    count = 0;
  function visit(page: Page, text: string, parents: string[]): string {
    if (++count > 500 || parents.length > 16 || (budget -= text.length) < 0)
      throw Error('Embedded content exceeds the publication limit.');
    const matches: { start: number; end: number; label: string }[] = [];
    function scan(n: Nodes) {
      if (n.type === 'text' && n.position) {
        const start = n.position.start.offset!;
        for (const m of text.slice(start, n.position.end.offset).matchAll(wikiPattern)) {
          if (m[1] && text[start + m.index! - 1] !== '\\')
            matches.push({ start: start + m.index!, end: start + m.index! + m[0].length, label: m[2]! });
        }
      } else if ('children' in n && n.type !== 'link') n.children.forEach(scan);
    }
    scan(parseMarkdown(text));
    for (const m of matches.reverse()) {
      const found = resolve(page, m.label),
        t = found.target;
      if (!t) {
        issues.add(m.label + ' · ' + found.problem);
        continue;
      }
      const key = JSON.stringify([t.page.id, t.range.start, t.range.end]);
      if (parents.includes(key)) {
        issues.add(m.label + ' · circular');
        continue;
      }
      included.add(t.page.name);
      const body = t.page.content.slice(t.range.start, t.range.end).trim();
      text = text.slice(0, m.start) + visit(t.page, body, [...parents, key]) + text.slice(m.end);
    }
    return text;
  }
  const root = indexEntry(source);
  return {
    content: visit(root, source.content, [JSON.stringify([root.id, 0, root.content.length])]),
    included: [...included],
    issues: [...issues],
  };
}
