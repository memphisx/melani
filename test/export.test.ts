import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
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
  it('builds an ODT package: mimetype first and stored', () => {
    const zip = toOdt(MD, 'A4');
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
