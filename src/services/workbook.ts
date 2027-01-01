import { read, write, utils, type WorkSheet } from '@e965/xlsx';
import { sheet, cell, calculate, type Sheet } from './sheet';
export interface Tab {
  name: string;
  data: Sheet;
  originals?: Record<string, { raw: string; format?: string; literal?: string | boolean }>;
}
export function openWorkbook(data: ArrayBuffer): Tab[] {
  const book = read(data, { type: 'array', cellStyles: true, cellNF: true, sheetRows: 1001, cellHTML: false });
  if (!book.SheetNames.length || book.SheetNames.length > 32) throw Error('Use 1–32 sheets.');
  return book.SheetNames.map((name) => {
    const src = book.Sheets[name]!;
    const range = utils.decode_range(src['!fullref'] || src['!ref'] || 'A1');
    if (range.e.r >= 1000 || range.e.c >= 26) throw Error(name + ' exceeds 1,000 rows or 26 columns.');
    const originals: NonNullable<Tab['originals']> = {};
    const result = sheet(
      Array.from({ length: range.e.r + 1 }, (_, r) =>
        Array.from({ length: range.e.c + 1 }, (_, c) => {
          const item = src[cell(r, c)];
          const raw = item?.f ? '=' + item.f : String(item?.v ?? '');
          if (item) {
            const format = typeof item.z === 'string' && item.z !== 'General' ? item.z : undefined;
            const literal = !item.f && (item.t === 's' || item.t === 'b') ? item.v : undefined;
            if (format || literal !== undefined)
              originals[cell(r, c)] = {
                raw,
                ...(format ? { format } : {}),
                ...(literal !== undefined ? { literal } : {}),
              };
          }
          return raw;
        }),
      ),
    );
    for (const [c, col] of (src['!cols'] ?? []).entries())
      if (c < result.widths.length && col?.wpx) result.widths[c] = Math.min(480, Math.max(72, Math.round(col.wpx)));
    for (const { s, e } of src['!merges'] ?? [])
      if (
        s.r === e.r &&
        e.c > s.c &&
        e.c < result.widths.length &&
        result.rows[s.r]?.slice(s.c + 1, e.c + 1).every((v) => !v)
      )
        result.spans[cell(s.r, s.c)] = e.c - s.c + 1;
    return { name, data: result, originals };
  });
}
export function saveWorkbook(tabs: Tab[], bookType: 'xlsx' | 'ods') {
  const book = utils.book_new();
  for (const { name, data, originals } of tabs) {
    const values = calculate(data.rows);
    const ws: WorkSheet = utils.aoa_to_sheet(
      data.rows.map((row) => row.map((v) => (/^-?(0|[1-9]\d{0,13})(\.\d+)?$/.test(v) ? Number(v) : v))),
    );
    ws['!cols'] = data.widths.map((wpx) => ({ wpx }));
    ws['!merges'] = [];
    data.rows.forEach((row, r) =>
      row.forEach((v, c) => {
        const key = cell(r, c),
          span = data.spans[key],
          n = Number(values[r]![c]);
        const original = originals?.[key];
        if (original?.raw === v && original.literal !== undefined) {
          ws[key] = { t: typeof original.literal === 'boolean' ? 'b' : 's', v: original.literal };
        } else if (v.startsWith('=') && Number.isFinite(n) && /^=[\w\d\s$(),+*/:.-]+$/.test(v))
          ws[key] = { t: 'n', v: n, f: v.slice(1).replace(/\bAVG\s*\(/gi, 'AVERAGE(') };
        if (original?.format && ws[key]) ws[key].z = original.format;
        if (span) ws['!merges']!.push({ s: { r, c }, e: { r, c: c + span - 1 } });
      }),
    );
    utils.book_append_sheet(book, ws, name);
  }
  return new Uint8Array(write(book, { type: 'array', bookType, compression: true }));
}
