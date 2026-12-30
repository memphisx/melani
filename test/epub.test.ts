import { test, expect } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { toEpub } from '@/services/epub';

const options = { title: 'Ink & Paper', author: '<Writer>', language: 'el', titlePage: true, depth: 2, showContents: true };

test('EPUB has an uncompressed first mimetype, escaped metadata and resolvable navigation', async () => {
  const data = await toEpub('# One\n\n## Two & three\n\n### Deep\n\n# One\n\n[Back](#one)', options);
  const header = new DataView(data.buffer, data.byteOffset);
  expect(header.getUint16(8, true)).toBe(0);
  expect(header.getUint16(28, true)).toBe(0);
  expect(strFromU8(data.slice(30, 58))).toBe('mimetypeapplication/epub+zip');
  const parts = unzipSync(data);
  const xml = (path: string) => strFromU8(parts[path]!);
  expect(xml('META-INF/container.xml')).toContain('full-path="EPUB/book.opf"');
  const opf = xml('EPUB/book.opf');
  expect(opf).toContain('<dc:creator>&lt;Writer&gt;</dc:creator>');
  expect(opf).toContain('<dc:language>el</dc:language>');
  expect(opf).toContain('<spine><itemref idref="title"/><itemref idref="nav"/><itemref idref="text"/></spine>');
  for (const [, path] of opf.matchAll(/href="([^"]+)"/g)) expect(parts['EPUB/' + path]).toBeDefined();
  const nav = xml('EPUB/nav.xhtml');
  expect(nav).toContain('Two &amp; three');
  expect(nav).not.toContain('Deep');
  const anchors = Array.from(nav.matchAll(/text.xhtml#([^"]+)/g), m => m[1]);
  expect(new Set(anchors).size).toBe(3);
  const body = xml('EPUB/text.xhtml');
  for (const id of anchors) expect(body).toContain('id="' + id + '"');
  expect(body).toContain('href="#section-1"');
});

test('EPUB keeps reader navigation without front matter and leaves external images offline', async () => {
  const files = unzipSync(await toEpub('![Landscape](https://example.org/p.png)\n\n---\n\n[Draft](draft.md)  \nEnd',
    { ...options, titlePage: false, showContents: false }));
  expect(files['EPUB/title.xhtml']).toBeUndefined();
  expect(strFromU8(files['EPUB/book.opf']!)).toContain('<spine><itemref idref="text"/></spine>');
  expect(strFromU8(files['EPUB/nav.xhtml']!)).toContain('href="text.xhtml">Ink &amp; Paper');
  const body = strFromU8(files['EPUB/text.xhtml']!);
  expect(body).toContain('Landscape');
  expect(body).toContain('<hr />');
  expect(body).toContain('<br />');
  expect(body).not.toMatch(/example.org|draft.md|<img/);
});
