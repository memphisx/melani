import { describe, expect, it } from 'vitest';
import { freeName, linkMarkdown, relativePath, resolveImageSrc } from '@/services/drop';

describe('drop helpers', () => {
  it('makes relative paths', () => {
    expect(relativePath('/p/docs', '/p/assets/a.png')).toBe('../assets/a.png');
    expect(relativePath('/p', '/p/a.png')).toBe('a.png');
    expect(relativePath('/p/docs/x', '/p/docs/x/y/z.pdf')).toBe('y/z.pdf');
  });
  it('links images and other files, encoding spaces and parentheses', () => {
    expect(linkMarkdown('/p/assets/My pic (1).png', '/p')).toBe('![My pic (1)](assets/My%20pic%20%281%29.png)');
    expect(linkMarkdown('/p/spec.pdf', '/p/docs')).toBe('[spec.pdf](../spec.pdf)');
    expect(linkMarkdown('/x/spec.pdf', null)).toBe('[spec.pdf](/x/spec.pdf)');
  });
  it('finds a free name', async () => {
    const taken = new Set(['/d/a.png', '/d/a-1.png']);
    expect(await freeName('/d', 'a.png', async (p) => taken.has(p))).toBe('/d/a-2.png');
  });
  it('resolves local images through the host scheme and leaves web images alone', () => {
    expect(resolveImageSrc('../assets/a%20b.png', '/p/docs')).toBe(`mm-file://local/${encodeURIComponent('/p/assets/a b.png')}`);
    expect(resolveImageSrc('https://x/y.png', '/p')).toBe('https://x/y.png');
    expect(resolveImageSrc('a.png', null)).toBe('a.png');
  });
});
