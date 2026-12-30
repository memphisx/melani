import { it, expect } from 'vitest';
import { writingStats } from '@/services/writing';

it('maps CRLF headings to editor offsets and counts prose without Markdown destinations or fenced code', () => {
  const text = '# Μία **λέξη**\r\n\r\nRead [this](https://test.invalid)\r\n\r\nNext\r\n----\r\n\r\n~~~\r\n# example\r\n~~~';
  expect(writingStats(text)).toMatchObject({
    words: 5, paragraphs: 1, minutes: 1,
    outline: [{ label: 'Μία λέξη', depth: 1, offset: 0 }, { label: 'Next', depth: 2, offset: text.replaceAll('\r','').indexOf('Next') }],
  });
  expect(writingStats('')).toMatchObject({ words: 0, minutes: 0, outline: [] });
});

it('reports repeated terms and limits English readability estimates to substantial samples', () => {
  const brief = writingStats('Harbour harbour HARBOUR.\n\n~~~\nignored ignored ignored\n~~~').insights();
  expect(brief).toMatchObject({ frequent: [['harbour', 3]], average: 3, grade: null });
  expect(writingStats('An evening breeze fills the sails. '.repeat(20)).insights().grade).toBeGreaterThan(0);
  expect(writingStats('Λιμάνι και κύματα. '.repeat(40)).insights().grade).toBeNull();
});
