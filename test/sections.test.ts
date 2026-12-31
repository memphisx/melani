import { expect, it } from 'vitest';
import { toHtml, toOdt } from '@/services/export';
import { toDocx } from '@/services/word';
import { setSection, sectionAt } from '@/services/sections';
import { unzipSync, strFromU8 } from 'fflate';
it('exports a landscape two-column section with numbered references and index', async () => {
  const initial = '# Start\n\nSee {{ref:map}}.\n\n# Results\n\n{{figure:map}} · {{index:Island}}\n\n`{{ref:map}}`';
  const layout = { landscape: true, columns: 2, header: 'Results', footer: 'Report' };
  const md = setSection(initial, initial.indexOf('# Results'), layout);
  expect(sectionAt(md, md.indexOf('# Results'))?.value).toEqual(layout);
  expect(setSection(md, md.indexOf('# Results'))).toBe(initial);
  const html = toHtml(md, 'Report', 'A4', false);
  for (const text of [
    'size:29.7cm 21cm',
    'column-count:2',
    'See Figure 1',
    'Island — Results',
    '<code>{{ref:map}}</code>',
  ])
    expect(html).toContain(text);
  const odt = unzipSync(await toOdt(md, 'A4'));
  const styles = strFromU8(odt['styles.xml']!);
  expect(styles).toContain('style:print-orientation="landscape"');
  expect(styles).toContain('fo:column-count="2"');
  expect(styles).toContain('<style:header><text:p>Results</text:p>');
  expect(strFromU8(odt['content.xml']!)).toContain('<text:h text:style-name="Start1"');
  const xml = strFromU8(unzipSync(await toDocx(md, 'Report', 'A4'))['word/document.xml']!);
  expect(xml).toContain('w:orient="landscape"');
  expect(xml).toContain('w:num="2"');
  expect(xml).not.toContain('<!-- section');
});
