import Papa from 'papaparse';
import { parseMarkdown } from './markdown';
export interface Sheet {
  rows: string[][];
  widths: number[];
  spans: Record<string, number>;
}
export const column = (i: number) => String.fromCharCode(65 + i);
export const cell = (r: number, c: number) => column(c) + (r + 1);
export function sheet(rows: string[][]): Sheet {
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > 1000 ||
    !rows.every((r) => Array.isArray(r) && r.length <= 26 && r.every((v) => typeof v === 'string' && v.length <= 16000))
  )
    throw Error('Use 1–1000 rows, up to 26 columns and 16,000 characters per cell.');
  const n = Math.max(1, ...rows.map((r) => r.length));
  return {
    rows: rows.map((row) => Array.from({ length: n }, (_, i) => row[i] ?? '')),
    widths: Array(n).fill(132),
    spans: {},
  };
}
export function importSheet(text: string, json = false) {
  if (text.length > 4000000) throw Error('Use a file under 4 MB.');
  if (json) {
    const data = JSON.parse(text);
    if (data.format !== 'melani-sheet-1') throw Error('Unknown sheet format.');
    const result = sheet(data.rows);
    if (
      !Array.isArray(data.widths) ||
      data.widths.length !== result.widths.length ||
      !data.widths.every((v: number) => Number.isInteger(v) && v >= 72 && v <= 480)
    )
      throw Error('Invalid widths.');
    result.widths = data.widths;
    for (let r = 0; r < result.rows.length; r++) {
      for (let c = 0; c < result.widths.length; c++) {
        const id = cell(r, c),
          span = data.spans[id] ?? 1;
        if (!Number.isInteger(span) || span < 1 || span + c > result.widths.length) throw Error('Invalid merged cell.');
        if (span > 1) {
          result.spans[id] = span;
          c += span - 1;
        }
      }
    }
    return result;
  }
  const result = Papa.parse<string[]>(text, { delimiter: ',', skipEmptyLines: true });
  if (result.errors.length) throw Error(result.errors[0]!.message);
  return sheet(result.data);
}
export function fromTable(md: string) {
  const node = parseMarkdown(md).children.find((n) => n.type === 'table');
  if (!node) throw Error('No Markdown table found.');
  return sheet(
    node.children.map((row) =>
      row.children.map((n) =>
        md
          .slice(n.position!.start.offset, n.position!.end.offset)
          .trim()
          .replace(/^\||\|$/g, '')
          .trim()
          .replaceAll('\\|', '|'),
      ),
    ),
  );
}
// Numeric grammar only. Expressions have no access to JavaScript or external services.
export function calculate(rows: string[][]) {
  const cache = new Map<string, string>(),
    pending = new Set<string>();
  let work = 0;
  function get(r: number, c: number): string {
    const raw = rows[r]?.[c],
      id = cell(r, c);
    if (raw === undefined) throw Error('Reference');
    if (!raw.startsWith('=')) return raw;
    if (cache.has(id)) return cache.get(id)!;
    if (pending.has(id) || pending.size >= 64 || raw.length > 512) throw Error('Cycle or limit');
    pending.add(id);
    let result = '#ERROR';
    try {
      const src = raw.slice(1).toUpperCase().replace(/\s+/g, '');
      let pos = 0;
      function number(row: number, col: number) {
        if (++work > 500000) throw Error('Limit');
        const n = Number(get(row, col));
        if (!Number.isFinite(n)) throw Error('Number expected');
        return n;
      }
      function ref() {
        const addr = /^\$?[A-Z]\$?[1-9]\d{0,3}/.exec(src.slice(pos))?.[0];
        if (!addr) throw Error('Address');
        pos += addr.length;
        const relative = addr.replaceAll('$', '');
        return [Number(relative.slice(1)) - 1, relative.charCodeAt(0) - 65] as const;
      }
      function take(ch: string) {
        if (src[pos] !== ch) return false;
        pos++;
        return true;
      }
      function atom(): number {
        if (take('-')) return -atom();
        if (take('(')) {
          const n = sum();
          if (!take(')')) throw Error();
          return n;
        }
        const m = /^(SUM|AVG|AVERAGE|MIN|MAX|COUNT|ROUND|ABS)\(/.exec(src.slice(pos));
        if (m) {
          pos += m[0].length;
          if (m[1] === 'ABS') {
            const n = sum();
            if (!take(')')) throw Error();
            return Math.abs(n);
          }
          if (m[1] === 'ROUND') {
            const n = sum();
            if (!take(',')) throw Error();
            const places = Math.trunc(sum());
            if (!take(')') || Math.abs(places) > 100) throw Error();
            const scale = 10 ** places;
            const magnitude = Math.abs(n) * scale;
            return (Math.sign(n) * Math.round(magnitude + Number.EPSILON * magnitude)) / scale;
          }
          const values: number[] = [];
          do {
            if (!/^\$?[A-Z]\$?[1-9]\d{0,3}:/.test(src.slice(pos))) {
              values.push(sum());
              continue;
            }
            const [a, b] = ref();
            pos++;
            const [z, y] = ref();
            if (z < a || y < b || z >= rows.length || y >= rows[0]!.length) throw Error();
            for (let i = a; i <= z; i++)
              for (let j = b; j <= y; j++) {
                if (++work > 500000) throw Error();
                const value = rows[i]![j]!.trim();
                if (value && (value.startsWith('=') || Number.isFinite(Number(value)))) values.push(number(i, j));
              }
          } while (take(','));
          if (!take(')')) throw Error();
          if (m[1] === 'COUNT') return values.length;
          if (m[1] === 'MAX') return values.length ? values.reduce((a, b) => Math.max(a, b)) : 0;
          if (m[1] === 'MIN') return values.length ? values.reduce((a, b) => Math.min(a, b)) : 0;
          const total = values.reduce((a, b) => a + b, 0);
          return m[1] === 'SUM' ? total : total / values.length;
        }
        const digits = /^(?:\d*\.)?\d+/.exec(src.slice(pos));
        if (digits) {
          pos += digits[0].length;
          return Number(digits[0]);
        }
        return number(...ref());
      }
      function product() {
        let n = atom();
        while (true) {
          if (take('*')) n *= atom();
          else if (take('/')) n /= atom();
          else return n;
        }
      }
      function sum() {
        let n = product();
        while (true) {
          if (take('+')) n += product();
          else if (take('-')) n -= product();
          else return n;
        }
      }
      const n = sum();
      if (pos === src.length && Number.isFinite(n)) result = String(Number(n.toPrecision(14)));
    } catch {
      /* Leave invalid formulas editable. */
    } finally {
      pending.delete(id);
    }
    cache.set(id, result);
    return result;
  }
  return rows.map((row, r) => row.map((_, c) => get(r, c)));
}
export const csv = (rows: string[][]) => Papa.unparse(rows, { escapeFormulae: true });
export function table(rows: string[][]) {
  const lines = rows.map(
    (row) =>
      '| ' +
      row
        .map((s) =>
          s
            .replaceAll('\\', '\\\\')
            .replaceAll('|', '\\|')
            .replace(/[\r\n]+/g, ' '),
        )
        .join(' | ') +
      ' |',
  );
  lines.splice(1, 0, '| ' + rows[0]!.map(() => '---').join(' | ') + ' |');
  return lines.join('\n');
}
export function columns(s: Sheet, r: number) {
  const result: number[] = [];
  for (let c = 0; c < s.widths.length; c += s.spans[cell(r, c)] ?? 1) result.push(c);
  return result;
}
export function htmlTable(s: Sheet, values: string[][]) {
  const escape = (v: string) => v.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return (
    '<!doctype html><meta charset="utf-8"><table border="1" style="table-layout:fixed;border-collapse:collapse;width:' +
    s.widths.reduce((a, b) => a + b, 0) +
    'px"><colgroup>' +
    s.widths.map((w) => '<col style="width:' + w + 'px">').join('') +
    '</colgroup>' +
    values
      .map(
        (row, r) =>
          '<tr>' +
          columns(s, r)
            .map((c) => '<td colspan="' + (s.spans[cell(r, c)] ?? 1) + '">' + escape(row[c]!) + '</td>')
            .join('') +
          '</tr>',
      )
      .join('') +
    '</table>'
  );
}
export function mergeLetters(template: string, rows: string[][]) {
  const names = rows[0]!.map((h) => h.trim());
  if (rows.length < 2 || names.includes('') || new Set(names).size !== names.length)
    throw Error('Use unique, non-empty headers and at least one data row.');
  const marker = /{{([^{}\n]+)}}/g;
  if (!template.match(marker)) throw Error('Add {{Column name}} fields to the active document.');
  let size = 0;
  return rows.slice(1).map((row) => {
    size += template.length;
    if (size > 16000000) throw Error('Merge exceeds 16 million characters.');
    return template.replace(marker, (_, key: string) => {
      const index = names.indexOf(key.trim());
      if (index < 0) throw Error('Unknown column ' + key);
      const value = row[index]!;
      size += value.length;
      if (size > 16000000) throw Error('Merge too large.');
      return value;
    });
  });
}
