/** W3C TextQuote-style anchoring: survive edits by matching exact text + context. */
export interface Quote {
  exact: string;
  prefix: string;
  suffix: string;
  start: number;
}

const CTX = 32;

export function makeQuote(doc: string, start: number, end: number): Quote {
  return {
    exact: doc.slice(start, end),
    prefix: doc.slice(Math.max(0, start - CTX), start),
    suffix: doc.slice(end, end + CTX),
    start,
  };
}

/** Finds the best current location of a quote. Returns null if the text no longer exists. */
export function resolveQuote(doc: string, q: Quote): { start: number; end: number } | null {
  if (!q.exact) return null;
  // fast path: unchanged location
  if (doc.startsWith(q.exact, q.start)) return { start: q.start, end: q.start + q.exact.length };
  let best: { start: number; score: number } | null = null;
  for (let i = doc.indexOf(q.exact); i >= 0; i = doc.indexOf(q.exact, i + 1)) {
    const score =
      commonSuffix(doc.slice(Math.max(0, i - q.prefix.length), i), q.prefix) +
      commonPrefix(doc.slice(i + q.exact.length, i + q.exact.length + q.suffix.length), q.suffix) -
      Math.abs(i - q.start) / 10_000;
    if (!best || score > best.score) best = { start: i, score };
  }
  return best ? { start: best.start, end: best.start + q.exact.length } : null;
}

/**
 * Locates plain text (e.g. selected in WYSIWYG, without markdown syntax) inside markdown.
 * Tries an exact match first, then a whitespace/markup-tolerant regex.
 */
export function locatePlainText(md: string, text: string, near = 0): { start: number; end: number } | null {
  if (!text.trim()) return null;
  const exact = resolveQuote(md, { exact: text, prefix: '', suffix: '', start: near });
  if (exact) return exact;
  const MARKUP = '[\\s*_`~\\[\\]()#>|-]*';
  const tokens = text.split(/\s+/).filter(Boolean).map((t) =>
    t.split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[*_`~]*'),
  );
  const re = new RegExp(tokens.join(MARKUP), 'g');
  let best: { start: number; end: number } | null = null;
  for (let m = re.exec(md); m; m = re.exec(md)) {
    if (!best || Math.abs(m.index - near) < Math.abs(best.start - near)) best = { start: m.index, end: m.index + m[0].length };
    if (m[0].length === 0) re.lastIndex++;
  }
  return best;
}

function commonPrefix(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
function commonSuffix(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}
