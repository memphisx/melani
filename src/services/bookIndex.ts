import type { Nodes } from 'mdast';
import { wikiPattern } from './wiki';

// Keep the same chapter locators in reflowable EPUBs and fixed paper layouts.
function normalize(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/ς/g, 'σ').replace(/\s+/g, ' ').trim();
}
export function escapeLabel(text: string) {
  return text.replace(/[\\`*_{}[\]()<>~#|!&]/g, '\\$&');
}
export function bookIndex(input: string) {
  const terms = new Map<string, { label: string; pattern: RegExp; chapters: number[] }>();
  for (const line of input.split('\n')) {
    const key = normalize(line);
    if (!key || terms.has(key)) continue;
    const literal = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    terms.set(key, {
      label: line.trim(),
      pattern: new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])' + literal + '(?![\\p{L}\\p{M}\\p{N}_])', 'u'),
      chapters: [],
    });
  }
  const enabled = terms.size > 0;
  const manual = new Map<string, { label: string; chapters: number[] }>();
  function mark(term: string, chapter: number) {
    const key = normalize(term);
    if (!key) return;
    const item = terms.get(key) ?? manual.get(key) ?? { label: term.trim(), chapters: [] };
    if (item.chapters.at(-1) !== chapter) item.chapters.push(chapter);
    if (!terms.has(key)) manual.set(key, item);
  }
  function collect(root: Nodes, number: number) {
    if (!terms.size) return;
    const chunks: string[] = [];
    function visit(node: Nodes) {
      if (node.type === 'text')
        chunks.push(node.value.replace(/{{index:([^{}\n]{1,100})}}/g, '$1').replace(wikiPattern, '\u0000'));
      else if ('children' in node) {
        for (const child of node.children) visit(child);
        if (!['strong', 'emphasis', 'delete', 'link', 'linkReference'].includes(node.type)) chunks.push('\u0000');
      } else chunks.push('\u0000');
    }
    visit(root);
    const text = normalize(chunks.join(''));
    for (const [key, t] of terms) if (text.includes(key) && t.pattern.test(text)) t.chapters.push(number);
  }
  function render(title: string, language: string) {
    const entries = [...terms.values(), ...manual.values()].filter((t) => t.chapters.length);
    if (!entries.length) return '';
    let collator: Intl.Collator;
    try {
      collator = new Intl.Collator(language);
    } catch {
      collator = new Intl.Collator('en');
    }
    entries.sort((a, b) => collator.compare(a.label, b.label));
    return (
      '# ' +
      escapeLabel(title.trim() || 'Index') +
      '\n\n' +
      entries.map((t) => '- ' + escapeLabel(t.label) + ' — ' + t.chapters.join(', ')).join('\n')
    );
  }
  return {
    enabled,
    mark,
    collect,
    render,
    unused: () => [...terms.values()].filter((t) => !t.chapters.length).map((t) => t.label),
  };
}
