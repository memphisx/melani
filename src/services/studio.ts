import { db } from './db';
import { parseMarkdown } from './markdown';
import type { Nodes } from 'mdast';
export const kinds = [
  'Source',
  'Quotation',
  'Character',
  'Place',
  'Scene',
  'Event',
  'Relationship',
  'Variable',
  'Block',
  'Style rule',
  'Translation',
] as const;
export type Kind = (typeof kinds)[number];
export interface Material {
  id: string;
  scope: string;
  kind: Kind;
  name: string;
  body: string;
  from: string;
  to: string;
  day: string;
  status: string;
  order: number;
}
export interface Attachment {
  id: string;
  scope: string;
  file: File;
  text: string;
}
export function blankMaterial(scope: string, kind: Kind = 'Source'): Material {
  return {
    id: crypto.randomUUID(),
    scope,
    kind,
    name: '',
    body: '',
    from: '',
    to: '',
    day: '',
    status: 'Draft',
    order: Date.now(),
  };
}
export function publishBlocks(text: string, materials: Material[]) {
  const map = new Map<string, string>();
  for (const m of materials.filter((m) => m.kind === 'Block' || m.kind === 'Variable')) {
    const key = (m.kind === 'Block' ? 'block:' : 'var:') + m.name;
    if (map.has(key)) throw Error('Duplicate publication token ' + key);
    map.set(key, m.body);
  }
  const edits: { a: number; b: number; value: string }[] = [];
  let size = text.length;
  function scan(n: Nodes) {
    if (n.type === 'text' && n.position) {
      const a = n.position.start.offset!;
      for (const m of text.slice(a, n.position.end.offset).matchAll(/{{((?:block|var):[^{}\n]+)}}/g)) {
        const value = map.get(m[1]!);
        if (value === undefined) continue;
        if ((size += value.length) > 16000000) throw Error('Publication exceeds 16 million characters.');
        edits.push({ a: a + m.index!, b: a + m.index! + m[0].length, value });
      }
    } else if ('children' in n) n.children.forEach(scan);
  }
  scan(parseMarkdown(text));
  for (const e of edits.reverse()) text = text.slice(0, e.a) + e.value + text.slice(e.b);
  return text;
}
export function styleIssues(text: string, rules: Material[]) {
  const lower = text.toLowerCase();
  return rules
    .filter((m) => m.kind === 'Style rule' && m.name.trim() && lower.includes(m.name.toLowerCase()))
    .map((m) => m.name + ' → ' + m.body);
}
export async function attachment(scope: string, file: File) {
  if (file.size > 32 * 1024 * 1024) throw Error('Use files up to 32 MiB.');
  let text = '';
  if (/\.pdf$/i.test(file.name)) {
    const pdf = (await import('./pdf')).openPdf(await file.arrayBuffer());
    try {
      const doc = await pdf.promise;
      for (let i = 1; i <= doc.numPages && text.length < 2e6; i++) {
        const page = await doc.getPage(i);
        text += '\n' + (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join(' ');
        page.cleanup();
      }
    } finally {
      await pdf.destroy();
    }
  } else if (/\.(txt|md|csv|bib|ris|json|yaml|rtf)$/i.test(file.name)) text = (await file.text()).slice(0, 2e6);
  return db.attachments.add({ id: crypto.randomUUID(), scope, file, text });
}
export async function zotero(scope: string) {
  const res = await fetch('http://127.0.0.1:23119/api/users/0/items/top?format=json&limit=100', {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw Error('Enable the local API in Zotero settings.');
  const items = await res.json();
  if (!Array.isArray(items)) throw Error('Unexpected Zotero result.');
  return items.flatMap(({ data: d }) =>
    typeof d?.title === 'string'
      ? [
          {
            ...blankMaterial(scope),
            name: d.title,
            from: String(d.url || d.DOI || ''),
            body: [d.date, d.abstractNote].filter(Boolean).join('\n'),
          },
        ]
      : [],
  );
}

// Ignore only whitespace differences. A different edition or a changed note
// on the same DOI must survive a second import.
export function distinctSources(materials: Material[], existing: Material[] = []) {
  const key = (m: Material) => JSON.stringify([m.scope, m.name, m.from, m.body]
    .map(value => value.trim().replace(/\s+/g, ' ')));
  const seen = new Set(existing.filter(m => m.kind === 'Source').map(key));
  return materials.filter(m => {
    if (m.kind !== 'Source') return false;
    const id = key(m);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function referenceDraft(materials: Material[]) {
  return distinctSources(materials).sort((a, b) => a.name.localeCompare(b.name))
    .map(m => m.status === 'APA' && m.body ? m.body : [m.name, m.from].filter(Boolean).join(' — '))
    .join('\n\n');
}

export function reviewStyle(text: string, materials: Material[]) {
  const rules = materials.filter(m => m.kind === 'Style rule' && m.name.trim());
  if (!rules.length) return [];
  const hits: { line: number; advice: string }[] = [];
  function scan(node: Nodes) {
    if (node.type === 'text' && node.position) {
      const start = node.position.start.line;
      node.value.split('\n').forEach((line, i) => {
        for (const advice of styleIssues(line, rules)) hits.push({ line: start + i, advice });
      });
    } else if ('children' in node) node.children.forEach(scan);
  }
  scan(parseMarkdown(text));
  return hits;
}

export function sourceLabel(source: Material | null) {
  return source ? [source.name, source.from].filter(Boolean).join(' — ') : '';
}

// Store the attribution as text so a quotation remains usable after a source
// is removed, renamed or transferred without its original database ID.
export function quotationMarkdown(quote: Material) {
  const credit = [quote.from.trim(), quote.to.trim()].filter(Boolean).join(', ');
  const body = quote.body.replace(/\r\n?/g, '\n').split('\n')
    .map(line => line ? '> ' + line : '>').join('\n');
  return credit ? body + '\n\n— ' + credit : body;
}
