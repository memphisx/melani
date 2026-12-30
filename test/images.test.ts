import { it, expect } from 'vitest';
import { documentImages, imageMarkdown, imageStyle } from '@/services/images';
import { toOdt, toHtml } from '@/services/export';
import { toDocx } from '@/services/word';
import { strFromU8, unzipSync } from 'fflate';

it('keeps the original title and edits only real Markdown images', () => {
  const style = { ...imageStyle('Photo by Vera'), width: 45, align: 'right' as const, caption: 'Wind & waves [A] — Κρήτη' };
  const md = imageMarkdown('my photo.png', 'Sea [a]', style);
  const source = '~~~\n![Ignored](test)\n~~~\r\n\r\n' + md + '\r\n';
  const items = documentImages(source);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ url: 'my photo.png', alt: 'Sea [a]', style });
  expect(source.slice(items[0]!.start, items[0]!.end)).toBe(md);
  expect(imageStyle('[melani:80:center:%GG]').caption).toBe('');
});

it('escapes captions and aligns standalone figures in document exports', async () => {
  const md = imageMarkdown('island.png', 'Island', { width: 55, align: 'center', caption: '<Harbour> & boats', title: 'Map' });
  const html = toHtml(md, 'T', 'A4', false);
  expect(html).toContain('width:55%');
  expect(html).toContain('text-align:center');
  expect(html).toContain('title="Map"');
  expect(html).toContain('&lt;Harbour&gt; &amp; boats');
  const odt = strFromU8(unzipSync(await toOdt(md, 'A4'))['content.xml']!);
  expect(odt).toContain('Text_20_body_center');
  expect(odt).toContain('&lt;Harbour&gt; &amp; boats');
  const word = strFromU8(unzipSync(await toDocx(md, 'T', 'A4'))['word/document.xml']!);
  expect(word).toContain('w:jc w:val="center"');
  expect(word).toContain('&lt;Harbour&gt; &amp; boats');
});

it('resolves shared image references and preserves pipes in table cells', () => {
  const ref = '![Port][coast]\n\n![Island][coast]\n\n[coast]: map.png "Location"';
  expect(documentImages(ref).map(i => [i.url, i.style.title])).toEqual([['map.png', 'Location'], ['map.png', 'Location']]);
  const md = imageMarkdown('image.png', 'Port | island', imageStyle());
  expect(documentImages('| Picture |\n| --- |\n| ' + md + ' |')[0]?.alt).toBe('Port | island');
});
