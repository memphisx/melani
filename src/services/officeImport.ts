import { strFromU8, unzipSync } from 'fflate';

export const officeFile = /\.(docx|odt)$/i;
export const maxOfficeSize = 32 * 1024 * 1024;
const xmlLimit = 12 * 1024 * 1024;
const invalid = 'Choose an unencrypted DOCX or ODT document.';
const children = (node: Element, tag: string) => Array.from(node.children).filter(c => c.localName === tag);
const child = (node: Element | undefined, tag: string) => node && children(node, tag)[0];
const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS('*', tag));
const attr = (node: Element | undefined, key: string) =>
  node ? Array.from(node.attributes).find(a => a.localName === key)?.value ?? '' : '';
const val = (node: Element | undefined, tag: string) => attr(child(node, tag), 'val');
const escape = (s: string) => s.replace(/([\\`*_\[\]<>~])/g, '\\$1');
const heading = (level: number) => '#'.repeat(Math.max(1, Math.min(6, level || 1))) + ' ';

export function convertOffice(name: string, bytes: Uint8Array) {
  if (!officeFile.test(name) || bytes.length > maxOfficeSize) throw new Error(invalid);
  const word = /\.docx$/i.test(name);
  const main = word ? 'word/document.xml' : 'content.xml';
  const wanted = new Set(word
    ? [main, 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml']
    : [main, 'styles.xml']);
  let total = 0;
  const warnings = new Set<string>();
  const warn = (message: string) => { warnings.add(message); };
  const parts = unzipSync(bytes, { filter: file => {
    if (/^word\/(header|footer|comments|footnotes|endnotes)/.test(file.name) && file.originalSize > 0) {
      warn('Headers, footers, comments and separate note sections are omitted.');
    }
    if (!wanted.has(file.name)) return false;
    total += file.originalSize;
    if (total > xmlLimit) throw new Error('The document is too large to preview.');
    return true;
  } });
  function xml(path: string) {
    const data = parts[path];
    if (!data) return;
    const text = strFromU8(data);
    if (/<!DOCTYPE/i.test(text)) throw new Error(invalid);
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(invalid);
    return doc;
  }
  const doc = xml(main);
  if (!doc) throw new Error(invalid);
  const body = child(doc.documentElement, 'body');
  const root = word ? body : child(body, 'text');
  if (!root) throw new Error(invalid);
  const orderedLists = new Set<string>();
  const styles = new Map<string, Element>();
  for (const source of [xml(word ? 'word/styles.xml' : 'styles.xml'), doc]) {
    if (!source) continue;
    for (const list of all(source, 'list-style')) {
      if (child(list, 'list-level-style-number')) orderedLists.add(attr(list, 'name'));
    }
    for (const style of all(source, 'style')) styles.set(attr(style, word ? 'styleId' : 'name'), style);
  }
  const links = new Map<string, string>();
  const rels = xml('word/_rels/document.xml.rels');
  if (rels) for (const rel of all(rels, 'Relationship')) links.set(attr(rel, 'Id'), attr(rel, 'Target'));
  const numbers = xml('word/numbering.xml');
  const formats = new Map<string, Element>();
  if (numbers) {
    const abstract = new Map(all(numbers, 'abstractNum').map(e => [attr(e, 'abstractNumId'), e]));
    for (const num of all(numbers, 'num')) {
      const definition = abstract.get(val(num, 'abstractNumId'));
      if (definition) formats.set(attr(num, 'numId'), definition);
    }
  }

  function inline(node: Element): string {
    const inside = () => Array.from(node.childNodes, c => c.nodeType === 1 ? inline(c as Element)
      : !word && c.nodeType === 3 ? escape(c.textContent ?? '') : '').join('');
    switch (node.localName) {
      case 't': return escape(node.textContent ?? '');
      case 'tab': return '\t';
      case 's': return ' '.repeat(Math.min(256, Math.max(1, Number(attr(node, 'c')) || 1)));
      case 'br': case 'cr': case 'line-break':
        return attr(node, 'type') === 'page' ? '\n\n<!-- pagebreak -->\n\n' : '  \n';
      case 'drawing': case 'pict': case 'frame': case 'image': case 'object':
        warn('Images and embedded objects are replaced with labels.');
        return escape('[' + (attr(all(node, 'docPr')[0], 'descr') || attr(node, 'name') || 'Image') + ']');
      case 'del': case 'moveFrom': case 'annotation': case 'note':
        warn('Deleted text, annotations and embedded notes are omitted.');
        return '';
      case 'pPr': case 'rPr': case 'instrText': return '';
      case 'hyperlink': case 'a': {
        const url = word ? links.get(attr(node, 'id')) : attr(node, 'href');
        const label = inside();
        if (url && /^(https?:\/\/|mailto:)/i.test(url) && !/[\s<>]/.test(url)) return '[' + label + '](<' + url + '>)';
        warn('Local or unsupported links are kept as plain text.');
        return label;
      }
      case 'r': case 'span': {
        const style = word ? child(node, 'rPr') : child(styles.get(attr(node, 'style-name')), 'text-properties');
        const on = (tag: string) => child(style, tag) && !['0', 'false', 'off'].includes(val(style, tag));
        const bold = word ? on('b') : attr(style, 'font-weight') === 'bold';
        const italic = word ? on('i') : attr(style, 'font-style') === 'italic';
        const strike = word ? on('strike') : attr(style, 'text-line-through-style') === 'solid';
        const mark = (bold ? '**' : '') + (italic ? '*' : '');
        const outer = strike ? '~~' : '';
        const value = inside();
        if (!value.trim() || (!mark && !outer)) return value;
        return value.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, text, after) => before + outer + mark + text + mark + outer + after);
      }
      default: return inside();
    }
  }

  const counters = new Map<string, number>();
  function paragraph(node: Element) {
    const props = child(node, 'pPr');
    const id = word ? val(props, 'pStyle') : attr(node, 'style-name');
    const style = styles.get(id);
    const title = word ? val(style, 'name') || id : id;
    const value = inline(node);
    if (id === 'PageBreak') return '<!-- pagebreak -->';
    if (id === 'HR') return '---';
    const level = /^(?:heading|Heading_20_)\s*([1-6])$/i.exec(title)?.[1];
    if (node.localName === 'h' || level) return heading(Number(level || attr(node, 'outline-level'))) + value;
    const list = child(props, 'numPr') ?? child(child(style, 'pPr'), 'numPr');
    const task = /^([☑☐])\s*/.exec(value);
    if (task) return '- [' + (task[1] === '☑' ? 'x' : ' ') + '] ' + value.slice(task[0].length);
    if (list && val(list, 'numId') !== '0') {
      const numId = val(list, 'numId');
      const depth = val(list, 'ilvl') || '0';
      const fmt = formats.get(numId);
      const rule = fmt && children(fmt, 'lvl').find(l => attr(l, 'ilvl') === depth);
      const key = numId + ':' + depth;
      const count = counters.get(key) ?? (Number(val(rule, 'start')) || 1);
      counters.set(key, count + 1);
      const marker = rule && val(rule, 'numFmt') !== 'bullet' ? count + '. ' : '- ';
      return '    '.repeat(Math.min(8, Math.max(0, Number(depth) || 0))) + marker + value;
    }
    if (/quote/i.test(title) || child(child(props, 'pBdr'), 'left')) return '> ' + value;
    return value.replace(/^(#{1,6}|[-+])(?=\s)/, '\\$1').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
  }

  function table(node: Element) {
    const rows = word ? children(node, 'tr') : all(node, 'table-row');
    const values = rows.map(row => children(row, word ? 'tc' : 'table-cell').map(cell =>
      children(cell, 'p').map(inline).join(' ').replace(/\n/g, ' ').replace(/\|/g, '\\|')));
    const size = values.reduce((max, row) => Math.max(max, row.length), 0);
    if (!size) return '';
    if (size * rows.length > 100000) throw new Error('The table is too large to preview.');
    const lines = values.map(row => '| ' + Array.from({ length: size }, (_, i) => row[i] ?? '').join(' | ') + ' |');
    lines.splice(1, 0, '|' + ' --- |'.repeat(size));
    return lines.join('\n');
  }

  function blocks(parent: Element): string {
    return Array.from(parent.children, node => {
      switch (node.localName) {
        case 'p': case 'h': return paragraph(node);
        case 'table': case 'tbl': return table(node);
        case 'list': {
          const style = attr(node, 'style-name');
          const ordered = orderedLists.has(style);
          let count = 1;
          return children(node, 'list-item').map(item => {
            count = Number(attr(item, 'start-value')) || count;
            const value = blocks(item).replace(/\n/g, '\n    ');
            if (/^- \[[x ]\] /.test(value)) return value;
            return (ordered ? count++ + '. ' : '- ') + value;
          }).join('\n');
        }
        case 'section': case 'sdt': case 'sdtContent': return blocks(node);
        case 'sectPr': case 'sequence-decls': case 'bookmarkStart': case 'bookmarkEnd': return '';
        default: warn('Some document elements could not be converted.'); return '';
      }
    }).filter(Boolean).join('\n\n');
  }
  const markdown = blocks(root).trimEnd();
  if (!markdown.trim()) throw new Error('No readable document text was found.');
  return { markdown, warnings: [...warnings] };
}
