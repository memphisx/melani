import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { toDocx } from '@/services/word';
import { toHtml, toOdt } from '@/services/export';

const MD = '# Title\n\nSome **bold** and *it* & <x>\n\n- [x] done\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```\ncode  here\n```\n';

describe('export', () => {
  it('renders HTML with the paper size and escaped text', () => {
    const h = toHtml(MD, 'T', 'Letter', false);
    expect(h).toContain('size: 21.59cm 27.94cm');
    expect(h).toContain('<h1>Title</h1>');
    expect(h).toContain('&amp; &lt;x&gt;');
    expect(h).toContain('<th>a</th>');
  });
  it('builds an ODT package: mimetype first and stored', async () => {
    const zip = await toOdt(MD, 'A4');
    expect(strFromU8(zip.slice(30, 38))).toBe('mimetype');
    const files = unzipSync(zip);
    expect(strFromU8(files.mimetype!)).toBe('application/vnd.oasis.opendocument.text');
    const content = strFromU8(files['content.xml']!);
    expect(content).toContain('<text:h text:style-name="Heading_20_1" text:outline-level="1">Title</text:h>');
    expect(content).toContain('<table:table ');
    expect(content).toContain('☑');
    expect(strFromU8(files['styles.xml']!)).toContain('fo:page-width="21cm"');
  });
});


const references = 'See [source][ref] and [^one]. Again [^one].\n\n<!-- pagebreak -->\n\n4. Fourth\n\n[ref]: https://example.org/?a=1&b=2\n\n[^one]: Footnote **text**.';

it('keeps reference links, endnotes, page breaks and list starts in HTML and ODT', async () => {
  const html = toHtml(references, 'Test', 'A4', false);
  expect(html).toContain('href="https://example.org/?a=1&amp;b=2"');
  expect(html).toContain('break-before:page');
  expect(html).toContain('<ol start="4">');
  const odt = strFromU8(unzipSync(await toOdt(references, 'Letter'))['content.xml']!);
  expect(odt).toContain('xlink:href="https://example.org/?a=1&amp;b=2"');
  expect(odt).toContain('text:style-name="PageBreak"');
  expect(odt).toContain('text:start-value="4"');
  for (const text of [html, odt]) {
    expect(text.match(/Footnote/g)).toHaveLength(1);
    expect(text.match(/\[1\]/g)).toHaveLength(3);
  }
});

it('creates editable Word headings, native lists, links, tables and page breaks', async () => {
  const files = unzipSync(await toDocx(MD + '\n' + references + '\n\nΚαλημέρα 📖', 'A & B', 'Letter'));
  const xml = strFromU8(files['word/document.xml']!);
  expect(xml).toContain('Heading1');
  expect(xml).toContain('Καλημέρα 📖');
  expect(xml).toContain('☑');
  expect(xml).toContain('<w:tbl>');
  expect(xml).toContain('<w:numPr>');
  expect(xml).toContain('w:type="page"');
  expect(xml).toContain('w:w="12240"');
  expect(xml).toContain('w:h="15840"');
  expect(xml.match(/Footnote/g)).toHaveLength(1);
  expect(strFromU8(files['word/_rels/document.xml.rels']!)).toContain('https://example.org/?a=1&amp;b=2');
  expect(strFromU8(files['word/numbering.xml']!)).toContain('w:start w:val="4"');
  expect(strFromU8(files['docProps/core.xml']!)).toContain('A &amp; B');
});

it('keeps external image references readable and never embeds them as external relationships', async () => {
  const files = unzipSync(await toDocx('![Map](map.png)\n\n![Cover](https://example.org/cover.png)', 'Title', 'A5'));
  const xml = strFromU8(files['word/document.xml']!);
  expect(xml).toContain('Map: map.png');
  expect(xml).toContain('Cover: https://example.org/cover.png');
  expect(strFromU8(files['word/_rels/document.xml.rels']!)).not.toContain('cover.png');
});

it('applies body typography, spacing and page margins to HTML, ODT and DOCX', async () => {
  const style = { font: 'Georgia', size: 13, line: 1.8, gap: 9, margin: 25 } as const;
  const html = toHtml(MD, 'Report', 'A4', false, style);
  expect(html).toContain('margin: 25mm');
  expect(html).toContain('13pt/1.8 "Georgia"');
  expect(html).toContain('margin: 0 0 9pt');
  const odt = strFromU8(unzipSync(await toOdt(MD, 'A4', style))['styles.xml']!);
  for (const field of ['Georgia', '13pt', '180%', '9pt', '2.5cm']) expect(odt).toContain(field);
  const word = unzipSync(await toDocx(MD, 'Report', 'A4', style));
  const styles = strFromU8(word['word/styles.xml']!);
  for (const field of ['Georgia', 'w:val="26"', 'w:line="432"', 'w:after="180"']) expect(styles).toContain(field);
  expect(strFromU8(word['word/document.xml']!)).toContain('w:left="1417"');
});

it('retains table alignment in web, print and Office documents', async () => {
  const md = '| Port | Distance |\n| :---: | ---: |\n| East | 12 |';
  const html = toHtml(md, 'Test', 'A4', false);
  expect(html).toContain('<th style="text-align:center">Port</th>');
  expect(html).toContain('<td style="text-align:right">12</td>');
  const odt = strFromU8(unzipSync(await toOdt(md, 'A4'))['content.xml']!);
  expect(odt).toContain('Table_20_Heading_center');
  expect(odt).toContain('Table_20_Contents_right');
  expect(odt).toContain('fo:text-align="right"');
  const word = strFromU8(unzipSync(await toDocx(md, 'Test', 'A4'))['word/document.xml']!);
  expect(word).toContain('w:jc w:val="right"');
});

it('publishes each cited source once after ordinary notes in print, ODT and Word', async () => {
  const md = 'A[^cite-1] B[^2] C[^cite-1]\n\n[^cite-1]: *Research*\n\n[^2]: Detail\n\n[^cite-3]: Unused';
  const html = toHtml(md, 'Test', 'A4', false);
  const odt = strFromU8(unzipSync(await toOdt(md, 'A4'))['content.xml']!);
  const word = strFromU8(unzipSync(await toDocx(md, 'Test', 'A4'))['word/document.xml']!);
  for (const output of [html, odt, word]) {
    expect(output).toMatch(/Notes.*Detail.*Bibliography.*Research/s);
    expect(output.match(/Research/g)).toHaveLength(1);
    expect(output.match(/\[1\]/g)).toHaveLength(3);
    expect(output).not.toContain('Unused');
  }
});

it('writes real running page fields and safely escapes custom headers', async () => {
  const style = { ...((await import('@/services/documentStyle')).defaultStyle()), header:'A & B </style>', footer:'Draft', pageNumbers:true };
  const doc = unzipSync(await toDocx('Text','Title','A4',style));
  expect(strFromU8(doc['word/header1.xml']!)).toContain('A &amp; B');
  expect(strFromU8(doc['word/footer1.xml']!)).toContain('PAGE');
  const odt = unzipSync(await toOdt('Text','A4',style));
  expect(strFromU8(odt['styles.xml']!)).toContain('<text:page-number');
  const html = toHtml('Text','Title','A4',false,style);
  expect(html.match(/<\/style>/g)).toHaveLength(1);
  expect(html).toContain('counter(page)');
});
