import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate';
import { blankMaterial, kinds, type Attachment, type Material } from './studio';
import type { Page, Collection } from './knowledge';
import { exportCanvas, importCanvas, type Board } from './canvasLayout';
import { LocalStorage } from 'quasar';
import { parseDetails, detailsFor, type Details } from './libraryBackup';
export interface Imported {
  details?: Details;
  path: string;
  text: string;
}
export interface Bundle {
  book?: string;
  searches?: string[];
  documents: Imported[];
  materials: Material[];
  attachments: Attachment[];
  views: Collection[];
  boards: Record<string, string>;
}
export function cleanPath(name: string) {
  const pieces = name.replaceAll('\\', '/').split('/');
  if (
    pieces.length > 40 ||
    pieces.some(
      (s) =>
        !s ||
        s.startsWith('.') ||
        /[\x00-\x1f<>:"|?*]|[. ]$/.test(s) ||
        /^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(s),
    )
  )
    throw Error('Unsupported path ' + name);
  return pieces.join('/');
}
const storage = (scope: string) =>
  'melani.collections.' + (scope === 'library' ? 'browser' : 'desktop:' + scope.slice(8));
export async function pack(
  scope: string,
  pages: Page[],
  materials: Material[],
  attachments: Attachment[],
  book?: string,
  includeHistory = false,
) {
  const parts: Record<string, Uint8Array> = Object.create(null);
  const root = scope.slice(8).replaceAll('\\', '/');
  const views = LocalStorage.getItem<Collection[]>(storage(scope)) ?? [];
  const boards: Record<string, string> = Object.create(null);
  for (const v of views) {
    const board = LocalStorage.getItem<Board>(storage(scope) + '.canvas.' + v.name);
    if (board) boards[v.name] = exportCanvas(board);
  }
  const details: Record<string, Details> = Object.create(null);
  const assets = [];
  if (attachments.length + pages.length + 2 > 5000 || attachments.reduce((sum, a) => sum + a.file.size, 0) > 134217728)
    throw Error('Archive exceeds 128 MiB or 5,000 entries.');
  for (const [i, a] of attachments.entries()) {
    const key = 'Attachments/' + i + '-' + cleanPath(a.file.name);
    parts[key] = new Uint8Array(await a.file.arrayBuffer());
    assets.push({ key, name: a.file.name, text: a.text, type: a.file.type });
  }
  for (const [i, p] of pages.entries()) {
    const path = p.id.replaceAll('\\', '/');
    const name = scope !== 'library' && root && path.startsWith(root + '/') ? path.slice(root.length + 1) : p.name;
    let key = 'Documents/' + cleanPath(name);
    if (parts[key]) key = 'Documents/' + i + '-' + cleanPath(p.name);
    if (parts[key]) throw Error('Duplicate document name');
    parts[key] = strToU8(p.content);
    if (includeHistory) details[key] = await detailsFor(p.id);
  }
  if (book) parts['book.yaml'] = strToU8(book);
  const searches = LocalStorage.getItem<string[]>('melani.bookmarks.queries:' + scope) ?? [];
  parts['melani.json'] = strToU8(
    JSON.stringify({
      format: 1,
      ...(includeHistory ? { details } : {}),
      searches,
      materials: materials.map(({ id, scope, ...v }) => v),
      views,
      boards,
      assets,
    }),
  );
  if (Object.values(parts).reduce((sum, v) => sum + v.length, 0) > 128 * 1024 * 1024)
    throw Error('Use a project under 128 MiB.');
  return zipSync(parts, { level: 1 });
}

function markdown(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  function render(n: Node): string {
    if (n.nodeType === 3) return n.textContent ?? '';
    if (!(n instanceof HTMLElement) || ['STYLE', 'SCRIPT', 'IFRAME', 'OBJECT', 'LINK'].includes(n.tagName)) return '';
    const text = Array.from(n.childNodes, render).join('');
    if (/^H[1-6]$/.test(n.tagName)) return '#'.repeat(+n.tagName[1]!) + ' ' + text + '\n\n';
    switch (n.tagName) {
      case 'LI':
        return '- ' + text + '\n';
      case 'P':
      case 'DIV':
      case 'BR':
      case 'TR':
        return text + '\n';
      case 'STRONG':
      case 'B':
        return '**' + text + '**';
      case 'I':
      case 'EM':
        return '*' + text + '*';
      case 'A': {
        const href = n.getAttribute('href') ?? '';
        return /^https?:\/\//i.test(href) ? '[' + text + '](' + href + ')' : text;
      }
      default:
        return text;
    }
  }
  return Array.from(template.content.childNodes, render).join('').trim();
}
function plainRtf(text: string) {
  return text
    .replace(/\\(?:par|line)\b/g, '\n')
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(+n))
    .replace(/\\'([\da-f]{2})/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\\[a-z]+-?\d* ?|[{}]/gi, '')
    .trim();
}
export function unpack(name: string, bytes: Uint8Array, scope: string): Bundle {
  const bundle: Bundle = { documents: [], materials: [], attachments: [], views: [], boards: Object.create(null) };
  const seen = new Set<string>();
  function add(path: string, text: string) {
    path = cleanPath(path);
    if (!/\.(md|mdx|markdown|txt)$/i.test(path)) path += '.md';
    if (seen.has(path.toLowerCase())) throw Error('Duplicate document ' + path);
    seen.add(path.toLowerCase());
    bundle.documents.push({ path, text });
  }
  let total = 0,
    count = 0;
  const parts = /\.zip$/i.test(name)
    ? unzipSync(bytes, {
        filter: (f) => {
          if (++count > 5000 || (total += f.originalSize) > 134217728)
            throw Error('Archive exceeds 128 MiB or 5,000 entries.');
          return !f.name.startsWith('__MACOSX/') && !f.name.endsWith('/');
        },
      })
    : { [name]: bytes };
  const native = parts['melani.json'];
  let details: Record<string, Details> | undefined;
  if (native) {
    const meta = JSON.parse(strFromU8(native));
    if (meta.format !== 1 || !Array.isArray(meta.materials) || !Array.isArray(meta.views))
      throw Error('Unsupported project format.');
    if (meta.details !== undefined) {
      if (!meta.details || typeof meta.details !== 'object' || Array.isArray(meta.details))
        throw Error('Invalid project history.');
      details = meta.details;
    }
    if (parts['book.yaml']) bundle.book = strFromU8(parts['book.yaml']);
    if (Array.isArray(meta.searches)) bundle.searches = meta.searches.filter((v: unknown) => typeof v === 'string');
    for (const m of meta.materials) {
      if (
        !kinds.includes(m.kind) ||
        !['name', 'body', 'day', 'from', 'to', 'status'].every((k) => typeof m[k] === 'string') ||
        !Number.isFinite(m.order)
      )
        throw Error('Invalid studio entry.');
      bundle.materials.push({
        ...blankMaterial(scope, m.kind),
        name: m.name,
        body: m.body,
        day: m.day,
        from: m.from,
        to: m.to,
        status: m.status,
        order: m.order,
      });
    }
    for (const a of meta.assets) {
      if (!parts[a.key] || typeof a.text !== 'string' || !a.key.startsWith('Attachments/'))
        throw Error('Missing attachment.');
      bundle.attachments.push({
        id: crypto.randomUUID(),
        scope,
        file: new File([new Uint8Array(parts[a.key]!)], cleanPath(a.name), { type: a.type }),
        text: a.text,
      });
    }
    for (const v of meta.views) {
      if (
        !['name', 'property', 'value', 'tag', 'folder'].every((k) => typeof v[k] === 'string') ||
        ['sort', 'aggregate', 'group', 'formula', 'view'].some((k) => v[k] != null && typeof v[k] !== 'string') ||
        (v.columns && (!Array.isArray(v.columns) || v.columns.some((c: unknown) => typeof c !== 'string')))
      )
        throw Error('Invalid collection.');
      bundle.views.push(v);
      if (typeof meta.boards?.[v.name] === 'string') {
        importCanvas(meta.boards[v.name], []);
        bundle.boards[v.name] = meta.boards[v.name];
      }
    }
  }
  const binder = new Map<string, string>();
  for (const [path, data] of Object.entries(parts))
    if (/\.scrivx$/i.test(path)) {
      const tree = new DOMParser().parseFromString(strFromU8(data), 'application/xml');
      for (const b of tree.querySelectorAll('BinderItem[UUID]'))
        binder.set(b.getAttribute('UUID')!, b.querySelector('Title')?.textContent ?? 'Scene');
    }
  for (const [path, data] of Object.entries(parts)) {
    if (native) {
      if (path.startsWith('Documents/')) {
        add(path.slice(10), strFromU8(data));
        if (details && Object.hasOwn(details, path)) bundle.documents.at(-1)!.details = parseDetails(details[path]!);
      }
      continue;
    }
    if (path.split('/').some((p) => p.startsWith('.'))) continue;
    if (/\.(md|markdown|mdx|txt)$/i.test(path)) add(path, strFromU8(data));
    else if (/\.html?$/i.test(path)) add(path.replace(/\.html?$/i, '.md'), markdown(strFromU8(data)));
    else if (/\.enex$/i.test(path)) {
      const tree = new DOMParser().parseFromString(strFromU8(data), 'application/xml');
      for (const note of tree.querySelectorAll('note')) {
        const title = note.querySelector('title')?.textContent ?? 'Note';
        add(
          seen.size + 1 + ' ' + title.replace(/[\\/:*?"<>|]/g, '_') + '.md',
          markdown(note.querySelector('content')?.textContent ?? ''),
        );
      }
    } else if (/\.rtf$/i.test(path)) {
      const id = path.split('/').at(-2) ?? '';
      add(
        seen.size + 1 + ' ' + (binder.get(id) ?? id ?? 'Scene').replace(/[\\/:*?"<>|]/g, '_') + '.md',
        plainRtf(strFromU8(data)),
      );
    } else if (/\.(png|jpeg|jpg|webp|pdf|csv|gif|bib|ris)$/i.test(path))
      bundle.attachments.push({
        id: crypto.randomUUID(),
        scope,
        text: '',
        file: new File([new Uint8Array(data)], cleanPath(path).split('/').at(-1)!),
      });
  }
  if (!bundle.documents.length && !bundle.materials.length && !bundle.attachments.length)
    throw Error('No supported content found.');
  return bundle;
}
export function restoreViews(bundle: Bundle, scope: string, pages: { name: string; id: string }[]) {
  const key = storage(scope),
    existing = LocalStorage.getItem<Collection[]>(key) ?? [];
  for (const v of bundle.views) {
    const old = v.name;
    let name = old;
    while (existing.some((item) => item.name === name)) name += ' copy';
    existing.push({ ...v, name });
    if (bundle.boards[old]) LocalStorage.set(key + '.canvas.' + name, importCanvas(bundle.boards[old]!, pages));
  }
  LocalStorage.set(key, existing);
  if (bundle.searches?.length) {
    const k = 'melani.bookmarks.queries:' + scope;
    LocalStorage.set(k, [...new Set([...(LocalStorage.getItem<string[]>(k) ?? []), ...bundle.searches])]);
  }
}
