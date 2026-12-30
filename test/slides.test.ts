import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slidesFromMarkdown, slidePages, slideSeparator } from '@/services/slides';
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
