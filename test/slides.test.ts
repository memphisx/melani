import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { audienceMarkdown, parseDeck, slidesFromMarkdown, slidePages, slideSeparator, splitDeck } from '@/services/slides';
import { toPowerPoint } from '@/services/powerpoint';
import { toHtml } from '@/services/export';

const input = '# Opening\n\n- One\n- Two\n\n<!-- notes -->\n\nPrivate context & cues' + slideSeparator + '# Closing\n\nThanks';
it('splits slides at top-level boundaries and excludes presenter text from print', () => {
  const slides = slidesFromMarkdown(input);
  expect(slides).toHaveLength(2);
  expect(slides[0]).toMatchObject({ title: 'Opening', text: '• One\n• Two', notes: 'Private context & cues' });
  expect(slidePages(slides)).not.toContain('Private context');
  const document = toHtml(input, 'Deck', 'A4', false);
  expect(document).not.toContain('Private context');
  expect(document).toContain('Closing');
  expect(slidesFromMarkdown('~~~\n---\n~~~\n\n> ---\n\n---\n\nSecond')).toHaveLength(2);
  expect(toHtml('Opening\n\n---\n\nClosing', 'Test', 'A4', false)).toContain('<hr>');
});
it('writes editable PowerPoint slides and shares notes only by explicit choice', async () => {
  const slides = slidesFromMarkdown(input);
  const files = unzipSync(await toPowerPoint(slides, 'Test'));
  expect(strFromU8(files['ppt/slides/slide1.xml']!)).toContain('Opening');
  expect(strFromU8(files['ppt/slides/slide2.xml']!)).toContain('Thanks');
  expect(Object.values(files).some(bytes => strFromU8(bytes).includes('Private context'))).toBe(false);
  const withNotes = unzipSync(await toPowerPoint(slides, 'Test', true));
  expect(strFromU8(withNotes['ppt/notesSlides/notesSlide1.xml']!)).toContain('Private context &amp; cues');
  expect(strFromU8(withNotes['ppt/slides/slide1.xml']!)).not.toContain('Private context');
});

it('splits only top-level headings through the selected depth and preserves author text', () => {
  const md = ['# Μελάνι', 'Intro', '', '> ## Quote', '', '~~~', '## Code', '~~~', '',
    '- ## List', '', 'Outside the list', '', '  ## Details', '### More', '', 'End', '===', ''].join('\r\n');
  const deck = parseDeck(md);
  expect(deck.breaks.map(b => b.depth)).toEqual([2, 3, 1]);
  const copy = splitDeck(md, deck.breaks, 2);
  expect(copy.replaceAll('\r\n<!-- slide -->\r\n\r\n', '')).toBe(md);
  expect(slidesFromMarkdown(copy).map(s => s.title)).toEqual(['Μελάνι', 'Details', 'End']);
  expect(slidesFromMarkdown(splitDeck(md, deck.breaks, 3))).toHaveLength(4);
});

it('keeps intro text, existing slide boundaries and private headings in their original order', () => {
  const md = 'Introduction\n\n# Topic\n\n<!-- notes -->\n\n## Private\n\nSecret' +
    slideSeparator + '# Next\n\n---\n\n# Final';
  const deck = parseDeck(md);
  expect(deck.breaks).toHaveLength(1);
  const copy = splitDeck(md, deck.breaks, 1);
  const result = slidesFromMarkdown(copy);
  expect(result.map(s => s.title)).toEqual(['', 'Topic', 'Next', 'Final']);
  expect(result[0]!.text).toBe('Introduction');
  expect(result[1]!.notes).toBe('## Private\n\nSecret');
  expect(audienceMarkdown(copy)).not.toContain('Private');
  expect(slidePages(result)).not.toContain('Secret');
  expect(parseDeck(copy).breaks).toEqual([]);
});
