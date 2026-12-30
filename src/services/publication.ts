import { parse, stringify } from 'yaml';
import type { Nodes } from 'mdast';
import type { Page } from './knowledge';
import { relationships } from './related';
import { defaultStyle, documentStyle } from './documentStyle';
import { frontMatter, parseMarkdown } from './markdown';
import { audienceMarkdown } from './slides';
import { writingStats } from './writing';
import { destinations, wikiPattern } from './wiki';

export type Format = 'pdf' | 'docx' | 'odt' | 'epub';
export interface Chapter { path: string; include: boolean; part: string }
export const defaults = () => ({
  title: 'Manuscript', author: '', language: 'en', goal: 0, titlePage: true, depth: 2,
  paper: 'A4' as 'A4' | 'Letter' | 'A5' | 'Legal', style: defaultStyle(), chapters: [] as Chapter[],
});
export type Book = ReturnType<typeof defaults>;
export interface Publication { book: Book; content: string; format: Format; cover: File | null }
export function readBook(text: string): Book {
  const obj = parse(text, { maxAliasCount: 0 });
  if (!obj || typeof obj.title !== 'string' || !Array.isArray(obj.chapters)) throw new Error('Expected a book title and chapter list.');
  const book = defaults();
  book.title = obj.title;
  if (typeof obj.author === 'string') book.author = obj.author;
  if (typeof obj.language === 'string') book.language = new Intl.Locale(obj.language).baseName;
  if (Number.isSafeInteger(obj.goal) && obj.goal >= 0) book.goal = obj.goal;
  if (['A4', 'Letter', 'Legal', 'A5'].includes(obj.paper)) book.paper = obj.paper;
  if (obj.titlePage === false) book.titlePage = false;
  if (Number.isInteger(obj.depth) && obj.depth >= 1 && obj.depth <= 6) book.depth = obj.depth;
  book.style = documentStyle(obj.style) ?? defaultStyle();
  const seen = new Set<string>();
  for (const c of obj.chapters) {
    const path = typeof c === 'string' ? c : c?.path;
    if (typeof path !== 'string' || !path || seen.has(path) || /^(?:[a-z]:|\/)|\\|(?:^|\/)\.\.(?:\/|$)/i.test(path)) throw new Error('Use unique project-relative chapter paths.');
    seen.add(path);
    book.chapters.push({ path, include: c.include !== false, part: typeof c.part === 'string' ? c.part : '' });
  }
  return book;
}
export const writeBook = (book: Book) => stringify(book, { aliasDuplicateObjects: false });
export function catalog(pages: Page[], root: string) {
  const prefix = root.replaceAll('\\', '/').replace(/\/$/, '') + '/';
  const files = new Map<string, Page>();
  const duplicates = new Set<string>();
  for (const p of pages) {
    if (p.note || p.id.startsWith('untitled:')) continue;
    const id = p.id.replaceAll('\\', '/');
    if (root && !id.startsWith(prefix)) continue;
    const path = root ? id.slice(prefix.length) : p.name;
    if (files.has(path)) duplicates.add(path);
    files.set(path, p);
  }
  for (const path of duplicates) files.delete(path);
  const paths = [...files.keys()].sort((a,b) => a.localeCompare(b, undefined, { numeric: true }));
  const { parentOf } = relationships(paths);
  const chapters = paths.map(path => {
    const page = files.get(path)!;
    const extra = parentOf(path) || page.template || /(?:^|\/)(research|references|characters|locations|templates|assets|notes)\//i.test(path)
      || /\.(research|notes?|characters?|locations?)\.md$/i.test(path)
      || page.fields.some(f => f.key === 'publish' && f.value === 'false');
    return { path, include: !extra, part: '' };
  });
  return { files, duplicates, chapters };
}

// Namespace chapter-local footnotes so repeated labels cannot bind to another chapter.
function chapterBody(page: Page, number: number, find: ReturnType<typeof destinations>, numbers: Map<Page,number>) {
  const md = audienceMarkdown(page.content).slice(frontMatter(page.content).length);
  const edits: { start: number; end: number; value: string }[] = [];

  function visit(node: Nodes) {
    const start = node.position?.start.offset;
    if (start === undefined) return;
    if (node.type === 'footnoteDefinition' || node.type === 'footnoteReference') {
      const pos = start + 2 + (node.identifier.startsWith('cite-') ? 5 : 0);
      edits.push({ start: pos, end: pos, value: 'ch' + number + '-' });
    }
    if (node.type === 'text') {
      const raw = md.slice(start, node.position!.end.offset);
      for (const m of raw.matchAll(wikiPattern)) {
        if (m[1]) continue;
        const target = find(page, m[2]!).target;
        if (!target) continue;
        const at = start + m.index;
        edits.push({ start: at, end: at + m[0].length, value: 'Chapter ' + numbers.get(target.page)! +
          (target.range.heading !== undefined ? ' · ' + m[2]!.slice(m[2]!.indexOf('#') + 1) : '') });
      }
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(parseMarkdown(md));
  return edits.reverse().reduce((s, e) => s.slice(0, e.start) + e.value + s.slice(e.end), md).trimEnd();
}
export const pageSeparator = '\n\n<!-- pagebreak -->\n\n';
export function compile(book: Book, files: Map<string, Page>) {
  const selected = book.chapters.filter(c => c.include);
  const missing = selected.filter(c => !files.has(c.path)).map(c => c.path);
  const pages = selected.flatMap(c => files.get(c.path) ?? []);
  if (missing.length) return { content:'', missing, words:0, count:pages.length };
  const find = destinations(pages);
  const numbers = new Map(pages.map((page,i) => [page,i+1]));
  const parts = pages.map((page,i) => {
    const part = selected[i]!.part.trim();
    const prefix = part && part !== selected[i-1]?.part.trim() ? '# ' + part + '\n\n' : '';
    return prefix + chapterBody(page, i+1, find, numbers);
  });
  const content = parts.join(pageSeparator);
  return { content, missing, words: writingStats(content).words, count: pages.length };
}

export function printContent(book: Book, content: string) {
  return book.titlePage ? ['# ' + book.title, book.author].filter(Boolean).join('\n\n') + pageSeparator + content : content;
}
