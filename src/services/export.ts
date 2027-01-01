import { layoutSections,readSection } from './sections';
import { documentStyle, type DocumentStyle } from './documentStyle';
/**
 * Export a Markdown document as HTML (for PDF printing) or OpenDocument Text (.odt).
 * Both walk the same mdast tree (CommonMark + GFM), so they agree on what they support.
 */
import { imageStyle, imageCss } from './images';
import { exportTree as parse, pageBreak, xmlText } from './exportTree';
import { strToU8, zipSync } from 'fflate';
import { inlineImage } from './inlineImage';
import type { Nodes, Parent } from 'mdast';

export type PaperSize = 'A4' | 'Letter' | 'Legal' | 'A5';
export const PAPER: Record<PaperSize, { label: string; w: string; h: string; px: number }> = {
  A4: { label: 'A4 · 210 × 297 mm', w: '21cm', h: '29.7cm', px: 794 },
  Letter: { label: 'Letter · 8.5 × 11 in', w: '21.59cm', h: '27.94cm', px: 816 },
  Legal: { label: 'Legal · 8.5 × 14 in', w: '21.59cm', h: '35.56cm', px: 816 },
  A5: { label: 'A5 · 148 × 210 mm', w: '14.8cm', h: '21cm', px: 559 },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ── HTML ──
export function html(n: Nodes, epub?: { anchors: Map<Nodes, string> }): string {
  const kids = () => ('children' in n ? (n as Parent).children.map((c) => html(c as Nodes, epub)).join('') : '');
  switch (n.type) {
    case 'root': return kids();
    case 'paragraph': return `<p>${kids()}</p>`;
    case 'heading': return `<h${n.depth}${epub?.anchors.has(n) ? ' id="' + epub.anchors.get(n) + '"' : ''}>${kids()}</h${n.depth}>`;
    case 'text': return esc(n.value);
    case 'strong': return `<strong>${kids()}</strong>`;
    case 'emphasis': return `<em>${kids()}</em>`;
    case 'delete': return `<del>${kids()}</del>`;
    case 'inlineCode': return `<code>${esc(n.value)}</code>`;
    case 'code': return `<pre><code>${esc(n.value)}</code></pre>`;
    case 'blockquote': return `<blockquote>${kids()}</blockquote>`;
    case 'list': return n.ordered ? `<ol${n.start && n.start !== 1 ? ` start="${n.start}"` : ''}>${kids()}</ol>` : `<ul>${kids()}</ul>`;
    case 'listItem': return `<li>${typeof n.checked === 'boolean' ? (n.checked ? '☑ ' : '☐ ') : ''}${kids()}</li>`;
    case 'thematicBreak': return epub ? '<hr />' : '<hr>';
    case 'break': return epub ? '<br />' : '<br>';
    case 'link': return epub && !n.url ? kids() : `<a href="${esc(n.url)}">${kids()}</a>`;
    case 'image': {
      if (epub && !n.url) return esc(n.alt || '[image]');
      const style = imageStyle(n.title ?? '');
      const css = imageCss(style);
      const img = `<img src="${esc(n.url)}" alt="${esc(n.alt ?? '')}"${style.title ? ' title="' + esc(style.title) + '"' : ''}${style.width === 100 ? '' : ' style="' + css.image + '"'}${epub ? ' /' : ''}>`;
      if (!css.block) return img;
      const caption = style.caption ? `<span style="display:block;font-size:0.9em">${esc(style.caption)}</span>` : '';
      return `<span style="${css.wrapper}">${img}${caption}</span>`;
    }
    case 'table': return `<table>${n.children.map((r, i) => `<tr>${r.children.map((c, j) => `<${i ? 'td' : 'th'}${n.align?.[j] ? ` style="text-align:${n.align[j]}"` : ''}>${c.children.map((x) => html(x as Nodes, epub)).join('')}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table>`;
    case 'footnoteDefinition': return '';
    case 'html': return pageBreak.test(n.value)||readSection(n.value) ? '<div style="break-before:page"></div>' : esc(n.value);
    default: return kids();
  }
}

export function toHtml(md: string, title: string, paper: PaperSize, fullWidth: boolean, custom?: DocumentStyle): string {
  const style = documentStyle(custom);
  const p = PAPER[paper];
  const cssString = (s:string) => JSON.stringify(s.replace(/[\x00-\x1f]/g,' ')).replaceAll('<','\\3c ');
  const running = [
    style?.header ? `@top-center { content: ${cssString(style.header)}; }` : '',
    style?.footer ? `@bottom-center { content: ${cssString(style.footer)}; }` : '',
    style?.pageNumbers ? '@bottom-right { content: counter(page); }' : '',
  ].join(' ');
  let sectionCss='';
  const body=layoutSections(parse(md)).map(({layout,root},i)=>{
    if(!layout)return html(root);
    const header=layout.header||style?.header,footer=layout.footer||style?.footer;
    const size=layout.landscape?p.h+' '+p.w:p.w+' '+p.h;
    sectionCss+='@page melani'+i+' {size:'+size+';'+
      (header?'@top-center{content:'+cssString(header)+'}':'')+
      (footer?'@bottom-center{content:'+cssString(footer)+'}':'')+'}';
    return '<section style="page:melani'+i+';column-count:'+layout.columns+(i?';break-before:page':'')+'">'+html(root)+'</section>';
  }).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: ${p.w} ${p.h}; margin: ${style ? style.margin + 'mm' : '2cm'}; ${running} }
body { font: 11pt/1.6 -apple-system, "Helvetica Neue", Arial, sans-serif; color: #222; ${fullWidth ? '' : 'max-width: 100%;'} }
${style ? `body { font: ${style.size}pt/${style.line} "${style.font}"; margin: 0; } p { margin: 0 0 ${style.gap}pt; }` : ''}
p { orphans:${style?.widows??2}; widows:${style?.widows??2}; ${style?.hyphenate?'hyphens:auto;':''} }
${style?.dropCap?'section:first-of-type > p:first-of-type::first-letter,body > p:first-of-type::first-letter {float:left;font-size:3em;line-height:.9;margin-right:.1em}':''}
${style?.smallCaps?'h1,h2,h3,h4,h5,h6 {font-variant-caps:small-caps}':''}
h1 { font-size: 22pt; } h2 { font-size: 16pt; } h3 { font-size: 13pt; } h1, h2, h3 { page-break-after: avoid; }
pre, code { font-family: Menlo, Consolas, monospace; font-size: 9.5pt; background: #f3f3f3; }
pre { padding: 8px 10px; border-radius: 4px; white-space: pre-wrap; } code { padding: 1px 3px; } pre code { padding: 0; }
blockquote { margin: 0 0 1em; padding-left: 12px; border-left: 3px solid #ccc; color: #555; }
table { border-collapse: collapse; margin-bottom: 1em; } th, td { border: 1px solid #bbb; padding: 4px 8px; } th { background: #eee; }
img { max-width: 100%; } a { color: #1a5fb4; }
${sectionCss}</style></head><body>${body}</body></html>`;
}

// ── ODT ──
type Ctx = { frames: Map<Nodes, string> };
function odtInline(n: Nodes, ctx: Ctx): string {
  const kids = () => ('children' in n ? (n as Parent).children.map((c) => odtInline(c as Nodes, ctx)).join('') : '');
  switch (n.type) {
    case 'text': return esc(n.value).replace(/\n/g, '<text:line-break/>');
    case 'strong': return `<text:span text:style-name="B">${kids()}</text:span>`;
    case 'emphasis': return `<text:span text:style-name="I">${kids()}</text:span>`;
    case 'delete': return `<text:span text:style-name="S">${kids()}</text:span>`;
    case 'inlineCode': return `<text:span text:style-name="C">${esc(n.value)}</text:span>`;
    case 'break': return '<text:line-break/>';
    case 'link': return `<text:a xlink:type="simple" xlink:href="${esc(n.url)}">${kids()}</text:a>`;
    case 'html': return esc(n.value);
    case 'image': {
      const content = ctx.frames.get(n) ?? (/^data:/i.test(n.url) ? esc(n.alt || '[image]') : esc(`[${n.alt || 'image'}: ${n.url}]`));
      const caption = imageStyle(n.title ?? '').caption;
      return content + (caption ? '<text:line-break/>' + esc(xmlText(caption)) : '');
    }
    default: return kids();
  }
}
function odtBlock(n: Nodes, ctx: Ctx): string {
  const inl = () => ('children' in n ? (n as Parent).children.map((c) => odtInline(c as Nodes, ctx)).join('') : '');
  const blocks = (p: Parent) => p.children.map((c) => odtBlock(c as Nodes, ctx)).join('');
  switch (n.type) {
    case 'root': return blocks(n);
    case 'paragraph': {
      const child = n.children[0];
      const align = n.children.length === 1 && child?.type === 'image' ? imageStyle(child.title ?? '').align : 'inline';
      return `<text:p text:style-name="Text_20_body${align === 'inline' ? '' : '_' + align}">${inl()}</text:p>`;
    }
    case 'heading': return `<text:h text:style-name="Heading_20_${n.depth}" text:outline-level="${n.depth}">${inl()}</text:h>`;
    case 'code': return n.value.split('\n').map((l) => `<text:p text:style-name="Code">${esc(l).replace(/ {2,}/g, (s) => `<text:s text:c="${s.length}"/>`) || ''}</text:p>`).join('');
    case 'blockquote': return n.children.map((c) => odtBlock(c as Nodes, ctx).replace(/text:style-name="Text_20_body"/g, 'text:style-name="Quote"')).join('');
    case 'list': return `<text:list text:style-name="${n.ordered ? 'LO' : 'LU'}">${n.children.map((li, index) =>
      `<text:list-item${index === 0 && n.ordered && n.start && n.start > 1 ? ' text:start-value="' + n.start + '"' : ''}>${li.children.map((c, i) => {
        const b = odtBlock(c as Nodes, ctx);
        return i === 0 && typeof li.checked === 'boolean' ? b.replace(/(<text:p[^>]*>)/, `$1${li.checked ? '☑' : '☐'} `) : b;
      }).join('') || '<text:p/>'}</text:list-item>`).join('')}</text:list>`;
    case 'thematicBreak': return '<text:p text:style-name="HR"/>';
    case 'table': {
      const cols = Math.max(...n.children.map((r) => r.children.length));
      return `<table:table table:style-name="T"><table:table-column table:number-columns-repeated="${cols}"/>${n.children.map((r, i) =>
        `<table:table-row>${r.children.map((c, j) => `<table:table-cell table:style-name="TC" office:value-type="string"><text:p text:style-name="${i ? 'Table_20_Contents' : 'Table_20_Heading'}${n.align?.[j] ? '_' + n.align[j] : ''}">${c.children.map((x) => odtInline(x as Nodes, ctx)).join('')}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('')}</table:table>`;
    }
    case 'html': return pageBreak.test(n.value)||readSection(n.value) ? '<text:p text:style-name="PageBreak"/>' : `<text:p text:style-name="Text_20_body">${esc(n.value)}</text:p>`;
    default: return '';
  }
}

const NS = 'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.3"';

export async function toOdt(md: string, paper: PaperSize, custom?: DocumentStyle): Promise<Uint8Array> {
  const style = documentStyle(custom);
  const margin = (style?.margin ?? 20) / 10;
  const root = parse(md);
  const p = PAPER[paper];
  const frames = new Map<Nodes, string>();
  const pictures: Record<string, Uint8Array> = {};
  const entries: string[] = [];
  const pixels = 96 / 2.54;
  async function prepare(node: Nodes) {
    if (node.type === 'image') {
      const image = await inlineImage(node.url, (parseFloat(p.w) - 2 * margin) * pixels * imageStyle(node.title ?? '').width / 100, (parseFloat(p.h) - 2 * margin) * pixels);
      if (!image) return;
      const path = 'Pictures/image-' + (frames.size + 1) + '.' + image.type;
      const { width, height } = image.transformation;
      pictures[path] = image.data;
      entries.push(`<manifest:file-entry manifest:full-path="${path}" manifest:media-type="${image.mime}"/>`);
      frames.set(node, `<draw:frame text:anchor-type="as-char" svg:width="${width / pixels}cm" svg:height="${height / pixels}cm">
<draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>
<svg:title>${esc(node.alt ?? '')}</svg:title></draw:frame>`);
    }
    if ('children' in node) for (const child of node.children) await prepare(child);
  }
  await prepare(root);
  const layouts: string[] = [], masters: string[] = [], starts: string[] = [];
  const body = layoutSections(root).map(({layout, root: part}, i) => {
    const master = i ? 'Section' + i : 'Standard';
    const header = layout?.header || style?.header, footer = layout?.footer || style?.footer;
    const wide = layout?.landscape;
    const columns = layout && layout.columns > 1
      ? `<style:columns fo:column-count="${layout.columns}" fo:column-gap="0.85cm"/>` : '';
    layouts.push(`<style:page-layout style:name="PL${i}"><style:page-layout-properties
      fo:page-width="${wide ? p.h : p.w}" fo:page-height="${wide ? p.w : p.h}"
      style:print-orientation="${wide ? 'landscape' : 'portrait'}"
      fo:margin-top="${margin}cm" fo:margin-bottom="${margin}cm" fo:margin-left="${margin}cm" fo:margin-right="${margin}cm">${columns}</style:page-layout-properties></style:page-layout>`);
    masters.push(`<style:master-page style:name="${master}" style:page-layout-name="PL${i}">
      ${header ? '<style:header><text:p>'+esc(header)+'</text:p></style:header>' : ''}
      ${footer || style?.pageNumbers ? '<style:footer><text:p>'+esc(footer ?? '')+(style?.pageNumbers ? ' <text:page-number text:select-page="current">1</text:page-number>' : '')+'</text:p></style:footer>' : ''}
      </style:master-page>`);
    const xml = odtBlock(part, { frames });
    if (!i) return xml;
    // Attach the page master to the heading itself to avoid an empty leading paragraph.
    const first = /^<text:[hp] text:style-name="([^"]+)"/.exec(xml);
    starts.push(`<style:style style:name="Start${i}" style:family="paragraph" style:parent-style-name="${first?.[1] ?? 'Text_20_body'}" style:master-page-name="${master}"><style:paragraph-properties fo:break-before="page"/></style:style>`);
    return first ? xml.replace(first[1]!, 'Start'+i) : `<text:p text:style-name="Start${i}"/>` + xml;
  }).join('');

  const head = (lvl: number, size: string) => `<style:style style:name="Heading_20_${lvl}" style:display-name="Heading ${lvl}" style:family="paragraph" style:default-outline-level="${lvl}"><style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.2cm" fo:keep-with-next="always"/><style:text-properties fo:font-size="${size}" fo:font-weight="bold"/></style:style>`;
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${NS}><office:styles>
<style:default-style style:family="paragraph"><style:text-properties style:font-name="${style?.font ?? 'Liberation Sans'}" fo:font-family="${style?.font ?? "'Liberation Sans', Arial, sans-serif"}" fo:font-size="${style?.size ?? 11}pt"/></style:default-style>
<style:style style:name="Text_20_body" style:display-name="Text body" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="${style ? style.gap + 'pt' : '0.25cm'}" fo:line-height="${style ? Math.round(style.line * 100) : 140}%"/></style:style>
${head(1, '20pt')}${head(2, '16pt')}${head(3, '13pt')}${head(4, '11pt')}${head(5, '11pt')}${head(6, '11pt')}
<style:style style:name="Code" style:family="paragraph"><style:paragraph-properties fo:background-color="#f3f3f3" fo:padding-left="0.2cm"/><style:text-properties fo:font-family="'Liberation Mono', Menlo, monospace" fo:font-size="9.5pt"/></style:style>
<style:style style:name="Quote" style:family="paragraph"><style:paragraph-properties fo:margin-left="0.6cm" fo:margin-bottom="0.25cm" fo:border-left="0.06cm solid #cccccc" fo:padding-left="0.3cm"/><style:text-properties fo:color="#555555"/></style:style>
<style:style style:name="PageBreak" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>
<style:style style:name="HR" style:family="paragraph"><style:paragraph-properties fo:border-bottom="0.03cm solid #bbbbbb" fo:margin-bottom="0.3cm"/></style:style>
<style:style style:name="Table_20_Contents" style:display-name="Table Contents" style:family="paragraph"/>
<style:style style:name="Table_20_Heading" style:display-name="Table Heading" style:family="paragraph"><style:text-properties fo:font-weight="bold"/></style:style>
</office:styles><office:automatic-styles>${layouts.join('')}</office:automatic-styles>
<office:master-styles>${masters.join('')}</office:master-styles></office:document-styles>`;
  const listLevels = (ordered: boolean) => Array.from({ length: 6 }, (_, i) => ordered
    ? `<text:list-level-style-number text:level="${i + 1}" style:num-format="1" style:num-suffix="."><style:list-level-properties text:space-before="${i * 0.6}cm" text:min-label-width="0.6cm"/></text:list-level-style-number>`
    : `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${'•◦▪'[i % 3]}"><style:list-level-properties text:space-before="${i * 0.6}cm" text:min-label-width="0.6cm"/></text:list-level-style-bullet>`).join('');
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS}><office:automatic-styles>
${starts.join('')}
<style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="I" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="S" style:family="text"><style:text-properties style:text-line-through-style="solid"/></style:style>
<style:style style:name="C" style:family="text"><style:text-properties fo:font-family="'Liberation Mono', Menlo, monospace" fo:background-color="#f3f3f3"/></style:style>
${['Table_20_Contents', 'Table_20_Heading', 'Text_20_body'].flatMap(base => ['left', 'center', 'right'].map(align =>
  `<style:style style:name="${base}_${align}" style:family="paragraph" style:parent-style-name="${base}"><style:paragraph-properties fo:text-align="${align}"/></style:style>`)).join('')}
<style:style style:name="T" style:family="table"><style:table-properties table:align="left"/></style:style>
<style:style style:name="TC" style:family="table-cell"><style:table-cell-properties fo:border="0.03cm solid #bbbbbb" fo:padding="0.1cm"/></style:style>
<text:list-style style:name="LU">${listLevels(false)}</text:list-style><text:list-style style:name="LO">${listLevels(true)}</text:list-style>
</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
<manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
<manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>${entries.join('')}</manifest:manifest>`;
  // `mimetype` must be first and stored uncompressed.
  return zipSync({
    mimetype: [strToU8('application/vnd.oasis.opendocument.text'), { level: 0 }],
    'content.xml': strToU8(content),
    'styles.xml': strToU8(styles),
    'META-INF/manifest.xml': strToU8(manifest),
    ...pictures,
  });
}
