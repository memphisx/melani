import Dexie, { type Table } from 'dexie';
import { strToU8, zipSync } from 'fflate';
import { documentStyle, defaultStyle } from './documentStyle';
import type { Settings } from '@/stores/settings';

export function preferences(s: Settings) {
  const { viewMode, tabsAt, pageLayout, paperSize, dark, fontSize, customStyle, outlinePinned, wordGoal, typewriter } =
    s;
  return {
    format: 'melani-preferences-1',
    viewMode,
    tabsAt,
    pageLayout,
    paperSize,
    language: s.language==='de'?'de':s.language === 'el' ? 'el' : 'en',
    dark,
    fontSize,
    customStyle,
    outlinePinned,
    wordGoal,
    typewriter,
    documentStyle: documentStyle(s.documentStyle) ?? defaultStyle(),
  };
}
export function parsePreferences(text: string) {
  const raw = JSON.parse(text);
  const p = preferences(raw);
  if (
    raw.format !== p.format ||
    !['wysiwyg', 'source', 'split'].includes(p.viewMode) ||
    !['top', 'side'].includes(p.tabsAt) ||
    !['page', 'full'].includes(p.pageLayout) ||
    !['A4', 'Letter', 'Legal', 'A5'].includes(p.paperSize) ||
    ![true, false, 'auto'].includes(p.dark) ||
    !Number.isInteger(p.fontSize) ||
    p.fontSize < 11 ||
    p.fontSize > 24 ||
    !Number.isInteger(p.wordGoal) ||
    p.wordGoal < 0 ||
    p.wordGoal > 10000000 ||
    [p.customStyle, p.outlinePinned, p.typewriter].some((v) => typeof v !== 'boolean')
  )
    throw Error('Invalid preferences file.');
  const { format, ...settings } = p;
  return settings;
}

export interface Copy {
  time: number;
  bytes: Uint8Array;
  name: string;
}
const store = new Dexie('melani-local-copies');
store.version(1).stores({ copies: 'time' });
export const copies: Table<Copy, number> = store.table('copies');
export function archive(docs: { name: string; content: string }[], library?: string) {
  const files: Record<string, Uint8Array> = {};
  for (const [i, d] of docs.entries()) {
    const name = d.name.replace(/[^\p{L}\p{N} ._-]/gu, '_').slice(0, 100);
    files['drafts/' + (i + 1) + '-' + name + (/\.md$/i.test(name) ? '' : '.md')] = strToU8(d.content);
  }
  if (library) files['library.json'] = strToU8(library);
  if (!Object.keys(files).length) throw Error('Nothing to back up.');
  return zipSync(files, { level: 0 });
}
export async function retain(copy: Copy, interval: number) {
  await store.transaction('rw', copies, async () => {
    const last = await copies.orderBy('time').last();
    if (last && interval && copy.time - last.time < interval) return;
    await copies.put(copy);
    await copies.bulkDelete(await copies.orderBy('time').reverse().offset(7).primaryKeys());
  });
}
