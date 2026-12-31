import { readPlayback,type Playback } from './playback';
import { designMarker, graphic, graphicImage, readDesign, paletteFor, type Graphic, type Layout, type Theme } from './slideDesign';
import type { Nodes } from 'mdast';
import { frontMatter, parseMarkdown } from './markdown';

export interface Slide {
  title: string;
  text: string;
  images: string[];
  notes: string;
  start: number;
  end: number;
  theme: Theme;
  layout: Layout;
  graphics: Graphic[];
  design?: [number, number];
  notesStart?: number;
  playback?:Playback;
  playbackRange?:[number,number];
}
export const slideSeparator = '\n\n<!-- slide -->\n\n';
export const notesMarker = '<!-- notes -->';
export const starterDeck = '# Presentation title\n\nOpening thought' + slideSeparator + '# Next slide\n\n- First point\n- Second point';

// Read only top-level delimiters. A separator inside an example or a quote is literal.
export function parseDeck(markdown: string) {
  const breaks: { offset: number; depth: number }[] = [];
  const slides: Slide[] = [];
  let start = frontMatter(markdown).length;
  let theme: Theme = 'Paper';
  let layout: Layout = 'Standard';
  let design: [number, number] | undefined;
  let graphics: Graphic[] = [];
  let images: string[] = [];
  let lines: string[] = [];
  let title = '';
  let playback:Pick<Slide,'playback'|'playbackRange'>={};
  let notesAt: number | undefined;
  let notesStart: number | undefined;
  function finish(end: number) {
    const notes = notesAt === undefined ? '' : markdown.slice(notesAt, end).trim();
    images.push(...graphics.map(g => graphicImage(g, theme)));
    slides.push({ ...playback,start, theme, layout, graphics, ...(design ? { design } : {}), title, text: lines.filter(Boolean).join('\n'), images, notes, end, ...(notesStart !== undefined ? { notesStart } : {}) });
    playback={};
    theme = 'Paper';
    layout = 'Standard';
    design = undefined;
    graphics = [];
    images = [];
    lines = [];
    title = '';
    notesAt = notesStart = undefined;
  }
  function text(n: Nodes): string {
    switch (n.type) {
      case 'text': case 'inlineCode': case 'code': return n.value;
      case 'break': return '\n';
      case 'image':
        if (/^data:image\/(png|jpeg|gif);base64,[a-z0-9+/]+=*$/i.test(n.url)) {
          images.push(n.url);
          return '';
        }
        return '[' + (n.alt || 'Image') + ']';
      case 'imageReference': return '[' + (n.alt || 'Image') + ']';
      case 'list': return n.children.map((item, i) => {
        const label = typeof item.checked === 'boolean' ? (item.checked ? '☑' : '☐') : n.ordered ? (n.start ?? 1) + i + '.' : '•';
        return label + ' ' + text(item);
      }).join('\n');
      case 'tableRow': return n.children.map(text).join('   |   ');
      case 'footnoteDefinition': return '';
      default: return 'children' in n ? n.children.map(text).join(n.type === 'table' || n.type === 'listItem' ? '\n' : '') : '';
    }
  }
  for (const n of parseMarkdown(markdown).children) {
    const raw = markdown.slice(n.position?.start.offset, n.position?.end.offset).trim();
    if ((n.type === 'thematicBreak' && raw === '---') || (n.type === 'html' && raw === '<!-- slide -->')) {
      finish(n.position!.start.offset!);
      start = n.position!.end.offset!;
    } else if (notesAt === undefined) {
      const style = n.type === 'html' && readDesign(raw);
      const illustration = n.type === 'code' && graphic(n.lang ?? '', n.value);
      const options=n.type==='html' && readPlayback(raw);
      if(options) playback={playback:options,playbackRange:[n.position!.start.offset!,n.position!.end.offset!]};
      else if (style) {
        ({ theme, layout } = style);
        design = [n.position!.start.offset!, n.position!.end.offset!];
      } else if (illustration) graphics.push({...illustration,range:[n.position!.start.offset!,n.position!.end.offset!]});
      else if (n.type === 'html' && raw === notesMarker) {
        notesStart = n.position!.start.offset;
        notesAt = n.position!.end.offset;
      }
      else if (n.type === 'heading') {
        // A heading can start a new slide only after visible content. Record
        // the line start so indentation and setext headings survive the split.
        if (title || images.length || graphics.length || lines.some(line => line.trim())) {
          const start = n.position!.start;
          breaks.push({ offset: start.offset! - start.column + 1, depth: n.depth });
        }
        if (!title) title = text(n);
        else lines.push(text(n));
      }
      else lines.push(text(n));
    }
  }
  finish(markdown.length);
  return { slides, breaks };
}

export function slidesFromMarkdown(markdown: string): Slide[] {
  return parseDeck(markdown).slides;
}

export function splitDeck(markdown: string, breaks: ReturnType<typeof parseDeck>['breaks'], depth: number) {
  const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
  const separator = newline + '<!-- slide -->' + newline + newline;
  const chunks: string[] = [];
  let start = 0;
  for (const point of breaks) {
    if (point.depth > depth) continue;
    chunks.push(markdown.slice(start, point.offset), separator);
    start = point.offset;
  }
  chunks.push(markdown.slice(start));
  return chunks.join('');
}

// A document-format export of a deck must not expose speaker notes either.
export function audienceMarkdown(source: string) {
  if (!source.includes(notesMarker) && !source.includes('<!-- playback: ')) return source;
  let result = source;
  for (const slide of slidesFromMarkdown(source).reverse()) {
    if (slide.notesStart !== undefined) result = result.slice(0, slide.notesStart) + result.slice(slide.end);
    if (slide.playbackRange) result=result.slice(0,slide.playbackRange[0])+result.slice(slide.playbackRange[1]);
  }
  return result;
}

export function styleSlide(md: string, slide: Slide, theme: Theme, layout: Layout) {
  const marker = designMarker(theme, layout);
  if (slide.design) return md.slice(0, slide.design[0]) + marker + md.slice(slide.design[1]);
  const nl = md.includes('\r\n') ? '\r\n' : '\n';
  return md.slice(0, slide.start) + (slide.start ? nl.repeat(2) : '') + marker + nl.repeat(2) + md.slice(slide.start);
}

export function moveSlide(md: string, slides: Slide[], from: number, to: number) {
  if (!slides[from] || !slides[to] || from === to) return md;
  const parts = slides.map(s => md.slice(s.start, s.end).replace(/^(?:\r?\n)+|(?:\r?\n)+$/g, ''));
  parts.splice(to, 0, ...parts.splice(from, 1));
  const nl = md.includes('\r\n') ? '\r\n' : '\n';
  const result = md.slice(0, slides[0]!.start) + parts.map((part, i) => {
    if (!i) return part;
    const separator = md.slice(slides[i - 1]!.end, slides[i]!.start);
    return nl + nl + separator + nl + nl + part;
  }).join('');
  // An unfinished code fence or HTML block could swallow the next slide.
  const next = slidesFromMarkdown(result);
  const ordered = [...slides];
  ordered.splice(to, 0, ...ordered.splice(from, 1));
  if (next.length !== slides.length || next.some((s, i) => s.notes !== ordered[i]!.notes)) return md;
  return result;
}

export function slideFont(slide: Slide) {
  const width = slide.images.length ? 40 : 72;
  const rows = slide.text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / width)), 0);
  return Math.min(26, Math.max(10, Math.floor(230 / rows)));
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function slidePages(slides: Slide[]) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
@page{size: 13.333in 7.5in; margin:0}body{margin:0;color:#172333;font-family:Arial,sans-serif}
section{print-color-adjust:exact;-webkit-print-color-adjust:exact;box-sizing:border-box;width:13.333in;height:7.5in;padding:.6in .8in;display:flex;flex-direction:column;overflow:hidden}
section+section{break-before:page}h1{font-size:34pt;margin:0 0 .3in;border-top:5px solid var(--accent);padding-top:.2in}
main{display:flex;gap:.25in;flex:1;min-height:0}article{white-space:pre-wrap;overflow-wrap:anywhere;flex:1.5;line-height:1.22}
aside{display:flex;flex:1;min-width:0;flex-direction:column}img{object-fit:contain;width:100%;min-height:0;flex:1}
</style></head><body>${slides.map(s => {
    const palette = paletteFor(s.theme);
    return `<section style="--accent:#${palette.accent};background:#${palette.background};color:#${palette.ink};text-align:${s.layout === 'Centred' ? 'center' : 'left'}"><h1>${escape(s.title)}</h1><main style="flex-direction:${s.layout === 'Image left' ? 'row-reverse' : 'row'}">
${s.text ? `<article style="font-size:${slideFont(s)}pt">${escape(s.text)}</article>` : ''}
${s.images.length ? '<aside>' + s.images.map(url => '<img src="' + escape(url) + '">').join('') + '</aside>' : ''}
</main></section>`; }).join('')}</body></html>`;
}
