import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Nodes } from 'mdast';
import { exportTree, xmlText } from './exportTree';
import { html } from './export';
import { inlineImage } from './inlineImage';

export interface BookOptions {
  title: string;
  author: string;
  language: string;
  titlePage: boolean;
  cover?: File;
  depth: number;
  showContents: boolean;
}

const escape = (s: string) => xmlText(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
function label(n: Nodes): string {
  if (n.type === 'image') return n.alt ?? '';
  if ('value' in n) return n.value;
  return 'children' in n ? n.children.map(label).join('') : '';
}

export async function toEpub(markdown: string, options: BookOptions) {
  const title = escape(options.title.trim());
  const author = escape(options.author.trim());
  const lang = new Intl.Locale(options.language.trim()).baseName;
  if (!title) throw new Error('Enter a book title.');
  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="EPUB/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
  };
  const manifest: string[] = [], spine: string[] = [];
  function add(id: string, path: string, mime: string, data: Uint8Array, props = '') {
    files['EPUB/' + path] = data;
    manifest.push(`<item id="${id}" href="${path}" media-type="${mime}"${props ? ' properties="' + props + '"' : ''}/>`);
  }
  function page(id: string, name: string, body: string, visible = true) {
    add(id, id + '.xhtml', 'application/xhtml+xml', strToU8(xmlText(`<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><title>${name}</title><style>img{max-width:100%;height:auto}pre{white-space:pre-wrap}table{border-collapse:collapse}td,th{border:1px solid;padding:.3em}h1,h2{break-after:avoid}.cover{text-align:center}</style></head>
<body>${body}</body></html>`)), id === 'nav' ? 'nav' : '');
    if (visible) spine.push(`<itemref idref="${id}"/>`);
  }
  if (options.cover) {
    const file = options.cover;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('Choose a PNG or JPEG cover up to 8 MiB.');
    const bitmap = await createImageBitmap(file);
    bitmap.close();
    const path = file.type === 'image/png' ? 'cover.png' : 'cover.jpg';
    add('art', path, file.type, new Uint8Array(await file.arrayBuffer()), 'cover-image');
    page('cover', title, `<div class="cover" epub:type="cover"><img src="${path}" alt="${title}" /></div>`);
  }
  if (options.titlePage) page('title', title, `<div class="cover" epub:type="titlepage"><h1>${title}</h1>${author ? '<p>' + author + '</p>' : ''}</div>`);

  const tree = exportTree(markdown);
  const anchors = new Map<Nodes, string>();
  const contents: string[] = [];
  const images = new Map<string, string>();
  const slugs = new Map<string, string>();
  const links: Extract<Nodes, { type: 'link' }>[] = [];
  async function prepare(node: Nodes) {
    if (node.type === 'heading') {
      const id = 'section-' + (anchors.size + 1);
      anchors.set(node, id);
      const text = label(node).trim();
      const slug = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');
      if (!slugs.has(slug)) slugs.set(slug, id);
      if (text && node.depth <= options.depth) contents.push(`<li><a href="text.xhtml#${id}">${escape(text)}</a></li>`);
    }
    if (node.type === 'link') links.push(node);
    if (node.type === 'image') {
      if (!images.has(node.url)) {
        const image = await inlineImage(node.url, 1600, 2400);
        const id = 'image-' + (images.size + 1);
        const path = image ? id + '.' + image.type : '';
        if (image) add(id, path, image.mime, image.data);
        images.set(node.url, path);
      }
      node.url = images.get(node.url)!;
    }
    if ('children' in node) for (const child of node.children) await prepare(child);
  }
  await prepare(tree);
  for (const link of links) {
    if (/^(https?:\/\/|mailto:)/i.test(link.url)) continue;
    const target = link.url.startsWith('#') && slugs.get(link.url.slice(1));
    link.url = target ? '#' + target : '';
  }
  page('nav', 'Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${contents.join('') || '<li><a href="text.xhtml">' + title + '</a></li>'}</ol></nav>`, options.showContents);
  page('text', title, html(tree, { anchors }));
  files['EPUB/book.opf'] = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:uuid:${crypto.randomUUID()}</dc:identifier>
<dc:title>${title}</dc:title><dc:language>${lang}</dc:language>${author ? '<dc:creator>' + author + '</dc:creator>' : ''}
<meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta>
</metadata><manifest>${manifest.join('')}</manifest><spine>${spine.join('')}</spine></package>`);
  return zipSync(files);
}
