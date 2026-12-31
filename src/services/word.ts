import { layoutSections } from './sections';
import { imageStyle } from './images';
import { documentStyle, type DocumentStyle } from './documentStyle';
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, Packer,
  Footer, Header, PageNumber, PageBreak, Paragraph, Tab, Table, TableCell, TableRow, TextRun, WidthType,
  type IParagraphOptions, type IRunOptions, type NumberingDefinition, type ParagraphChild,
} from 'docx';
import { inlineImage } from './inlineImage';
import type { Nodes } from 'mdast';
import { PAPER, type PaperSize } from './export';
import { exportTree, pageBreak, xmlText } from './exportTree';

const headings = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6] as const;
const twips = (cm: number) => Math.round(cm * 1440 / 2.54);
const code = { font: 'Consolas', size: 19 };

function textRuns(value: string, style: IRunOptions): TextRun[] {
  return value.split(/(\n|\t)/).filter(Boolean).map(part => new TextRun({
    ...style, ...(part === '\n' ? { break: 1 } : part === '\t' ? { children: [new Tab()] } : { text: part }),
  }));
}

// Only embed image bytes already in the document. Never fetch an external URL.
async function image(url: string, alt: string, width: number, height: number) {
  const decoded = await inlineImage(url, width, height);
  if (decoded) {
    const { type, data, transformation } = decoded;
    return new ImageRun({ type, data, transformation, altText: { name: alt, title: alt, description: alt } });
  }
  return new TextRun(/^data:/i.test(url) ? '[' + alt + ']' : '[' + alt + ': ' + url + ']');
}

export async function toDocx(markdown: string, title: string, paper: PaperSize, custom?: DocumentStyle) {
  const width = twips(parseFloat(PAPER[paper].w));
  const height = twips(parseFloat(PAPER[paper].h));
  const style = documentStyle(custom);
  const margin = twips((style?.margin ?? 20) / 10);
  const numbering: NumberingDefinition[] = [];
  const root = exportTree(markdown);
  const images = new Map<Nodes, ImageRun | TextRun>();
  async function prepare(n: Nodes): Promise<void> {
    if (n.type === 'image') images.set(n, await image(n.url, n.alt || 'image', (width - 2 * margin) / 15 * imageStyle(n.title ?? '').width / 100, (height - 2 * margin) / 15));
    if ('children' in n && n.type !== 'footnoteDefinition') for (const child of n.children) await prepare(child);
  }
  await prepare(root);

  function inline(n: Nodes, style: IRunOptions = {}): ParagraphChild[] {
    const children = (extra: IRunOptions = {}) => 'children' in n
      ? n.children.flatMap(c => inline(c, { ...style, ...extra })) : [];
    switch (n.type) {
      case 'text': case 'html': return textRuns(n.value, style);
      case 'strong': return children({ bold: true });
      case 'emphasis': return children({ italics: true });
      case 'delete': return children({ strike: true });
      case 'inlineCode': return textRuns(n.value, { ...style, ...code, style:'MelaniInlineCode' });
      case 'break': return [new TextRun({ break: 1 })];
      case 'image': {
        const caption = imageStyle(n.title ?? '').caption;
        return [images.get(n)!, ...(caption ? [new TextRun({ break: 1, text: xmlText(caption), italics: true })] : [])];
      }
      case 'link':
        if (!/^(https?:\/\/|mailto:)/i.test(n.url)) return [...children(), new TextRun(' (' + n.url + ')')];
        return [new ExternalHyperlink({ link: n.url, children: children({ style: 'Hyperlink' }) })];
      default: return children();
    }
  }

  type Block = Paragraph | Table;
  function blocks(n: Nodes, depth = 0, options: IParagraphOptions = {}): Block[] {
    const paragraph = (children: ParagraphChild[], extra: IParagraphOptions = {}) =>
      [new Paragraph({ ...options, ...extra, children })];
    switch (n.type) {
      case 'root': return n.children.flatMap(c => blocks(c));
      case 'heading': return paragraph(inline(n), { heading: headings[n.depth - 1]!, keepNext: true });
      case 'paragraph': {
        const child = n.children[0];
        const align = n.children.length === 1 && child?.type === 'image' ? imageStyle(child.title ?? '').align : 'inline';
        return paragraph(inline(n), align === 'inline' ? {} : { alignment: align });
      }
      case 'html': return paragraph(pageBreak.test(n.value) ? [new PageBreak()] : inline(n));
      case 'code': return paragraph(textRuns(n.value, code), { style:'MelaniCodeBlock', shading: { fill: 'F3F3F3' } });
      case 'blockquote': return n.children.flatMap(c => blocks(c, depth, {
        ...options, indent: { left: 480 }, border: { left: { style: BorderStyle.SINGLE, color: 'BBBBBB', size: 12, space: 8 } },
      }));
      case 'thematicBreak': return paragraph([], { border: { bottom: { style: BorderStyle.SINGLE, color: 'BBBBBB', size: 6 } } });
      case 'list': {
        const reference = 'list-' + numbering.length;
        const left = (depth + 1) * 540;
        numbering.push({ reference, levels: [{ level: 0, format: n.ordered ? LevelFormat.DECIMAL : LevelFormat.BULLET,
          text: n.ordered ? '%1.' : '•', start: n.start ?? 1, alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left, hanging: 360 } } } }] });
        return n.children.flatMap(item => item.children.flatMap((child, i) => {
          if (i === 0 && typeof item.checked === 'boolean' && child.type === 'paragraph') {
            return paragraph([new TextRun(item.checked ? '☑ ' : '☐ '), ...inline(child)], { indent: { left, hanging: 360 } });
          }
          return blocks(child, depth + 1, i ? { indent: { left } } : { numbering: { reference, level: 0 } });
        }));
      }
      case 'table': {
        const cols = Math.max(...n.children.map(r => r.children.length));
        const columnWidths = Array<number>(cols).fill(Math.floor((width - 2 * margin) / cols));
        return [new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths,
          rows: n.children.map((row, i) => new TableRow({ tableHeader: i === 0,
            children: columnWidths.map((_, j) => {
              const cell = row.children[j];
              const alignment = n.align?.[j] ?? 'left';
              return new TableCell({ ...(!i ? { shading: { fill: 'EEEEEE' } } : {}),
                children: [new Paragraph({ alignment, children: cell ? inline(cell, { bold: !i }) : [] })] });
            }),
          })),
        })];
      }
      default: return [];
    }
  }
  const parts=layoutSections(root);
  const content=parts.map(({root})=>blocks(root));
  const doc = new Document({
    title: xmlText(title), creator: 'Melani', numbering: { config: numbering },
    styles: { paragraphStyles:[{id:'MelaniCodeBlock',name:'Melani Code Block',run:code}], characterStyles:[{id:'MelaniInlineCode',name:'Melani Inline Code',run:code}], ...(style ? { default: { document: {
      run: { font: style.font, size: style.size * 2 },
      paragraph: { spacing: { after: style.gap * 20, line: Math.round(style.line * 240) } },
    } } } : {}) },
    sections: parts.map(({layout},index)=>{
      const children=content[index]!;
      const header=layout?.header||style?.header,footer=layout?.footer||style?.footer;
      return {
      ...(header ? {headers:{default:new Header({children:[new Paragraph(xmlText(header))]})}} : {}),
      ...(footer || style?.pageNumbers ? {footers:{default:new Footer({children:[new Paragraph({
        children:[new TextRun(xmlText(footer ?? '')), ...(style?.pageNumbers ? [new TextRun({children:['  ', PageNumber.CURRENT]})] : [])],
      })]})}} : {}),
      properties: { ...(layout?{column:{count:layout.columns,equalWidth:true,space:480}}:{}),
        page: { size: { width, height,...(layout?.landscape?{orientation:'landscape' as const}:{}) },
      margin: { top: margin, bottom: margin, left: margin, right: margin } } },
      children: children.length ? children : [new Paragraph('')] };}),
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
