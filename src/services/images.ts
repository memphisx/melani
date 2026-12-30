import type { Definition, Nodes } from 'mdast';
import { toMarkdown } from 'mdast-util-to-markdown';
import { parseMarkdown } from './markdown';

export type ImageAlign = 'inline' | 'left' | 'center' | 'right';
export interface ImageStyle {
  width: number;
  align: ImageAlign;
  caption: string;
  title: string;
}

export function imageStyle(title = ''): ImageStyle {
  const match = /^([\s\S]*?) ?\[melani:(\d{1,3}):(inline|left|center|right):([^\]]*)\]$/.exec(title);
  if (match && Number(match[2]) >= 1 && Number(match[2]) <= 100) {
    try {
      return { title: match[1]!, width: Number(match[2]), align: match[3] as ImageAlign, caption: decodeURIComponent(match[4]!) };
    } catch { /* An ordinary title can resemble a design marker. */ }
  }
  return { title, width: 100, align: 'inline', caption: '' };
}

export function imageTitle(style: ImageStyle) {
  const marker = style.width === 100 && style.align === 'inline' && !style.caption ? ''
    : `[melani:${style.width}:${style.align}:${encodeURIComponent(style.caption)}]`;
  return [style.title, marker].filter(Boolean).join(' ');
}

export function imageMarkdown(url: string, alt: string, style: ImageStyle) {
  const title = imageTitle(style);
  // Escape literal pipes so editing an image inside a GFM table cannot add columns.
  return toMarkdown({ type: 'image', url, alt, title: title || null }).trimEnd().replace(/\|/g, '\\|');
}

export function documentImages(source: string) {
  const tree = parseMarkdown(source);
  const definitions = new Map<string, Definition>();
  function collect(node: Nodes) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
    if ('children' in node) node.children.forEach(collect);
  }
  collect(tree);
  const items: { url: string; alt: string; style: ImageStyle; start: number; end: number; reference: boolean }[] = [];
  function visit(node: Nodes) {
    if (node.type === 'image' || node.type === 'imageReference') {
      const image = node.type === 'image' ? node : definitions.get(node.identifier);
      if (!image) return;
      items.push({ url: image.url, alt: node.alt ?? '', style: imageStyle(image.title ?? ''), reference: node.type === 'imageReference',
        start: node.position!.start.offset!, end: node.position!.end.offset! });
    } else if ('children' in node) node.children.forEach(visit);
  }
  visit(tree);
  return items;
}

export function imageCss(style: ImageStyle) {
  const block = style.align !== 'inline' || !!style.caption;
  const align = style.align === 'inline' ? 'left' : style.align;
  const width = style.width === 100 ? 'auto' : style.width + '%';
  return { block, wrapper: `display:block;text-align:${align};max-width:100%`, image: `max-width:100%;width:${width};height:auto` };
}
