import { describe, expect, it } from 'vitest';
import { locatePlainText, makeQuote, resolveQuote } from '@/services/anchor';

describe('text-quote anchoring', () => {
  const doc = 'Intro.\n\nThe quick brown fox jumps.\n\nThe quick brown fox sleeps.';

  it('re-finds a quote after text is inserted before it', () => {
    const start = doc.lastIndexOf('quick brown fox');
    const q = makeQuote(doc, start, start + 'quick brown fox'.length);
    const edited = '# Title\n\n' + doc;
    const r = resolveQuote(edited, q)!;
    expect(edited.slice(r.start, r.end)).toBe('quick brown fox');
    expect(edited.slice(r.end, r.end + 7)).toBe(' sleeps'); // picked the right duplicate
  });

  it('returns null when the quoted text is gone', () => {
    const q = makeQuote(doc, 9, 14);
    expect(resolveQuote('nothing here', q)).toBeNull();
  });

  it('locates WYSIWYG plain text inside markdown markup', () => {
    const md = 'This is **very** important.';
    const r = locatePlainText(md, 'is very important')!;
    expect(md.slice(r.start, r.end)).toBe('is **very** important');
  });
});
