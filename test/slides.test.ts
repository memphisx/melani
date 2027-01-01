import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { audienceMarkdown, moveSlide, styleSlide, parseDeck, slidesFromMarkdown, slidePages, slideSeparator, splitDeck } from '@/services/slides';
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

it('moves complete slide sources without splitting examples or exposing notes', () => {
  const raw = '# Sample\r\n\r\n~~~md\r\n---\r\n~~~\r\n\r\n<!-- notes -->\r\n\r\nCue\r\n\r\n---\r\n\r\n# Last';
  const moved = moveSlide(raw, slidesFromMarkdown(raw), 0, 1);
  expect(moved).toContain('~~~md\r\n---\r\n~~~');
  expect(slidesFromMarkdown(moved).map(s => [s.title, s.notes])).toEqual([['Last', ''], ['Sample', 'Cue']]);
  expect(audienceMarkdown(moved)).not.toContain('Cue');
  const open = '# First' + slideSeparator + '~~~md\nunfinished';
  expect(moveSlide(open, slidesFromMarkdown(open), 1, 0)).toBe(open);
});

it('applies slide design locally and replaces the marker on subsequent edits', () => {
  const md = styleSlide(input, slidesFromMarkdown(input)[1]!, 'Midnight', 'Image left');
  const final = styleSlide(md, slidesFromMarkdown(md)[1]!, 'Sage', 'Centred');
  expect(final.match(/<!-- design:/g)).toHaveLength(1);
  const slides = slidesFromMarkdown(final);
  expect(slides.map(s => s.theme)).toEqual(['Paper', 'Sage']);
  expect(slides[1]!.layout).toBe('Centred');
  expect(slidePages(slides)).toContain('#EEF4E8');
  expect(slidePages(slides)).not.toContain('Private context');
});

it('renders labelled diagrams, keeps malformed charts readable and omits private illustrations', () => {
  const md = '~~~flow\nOne & two\n<Three>\n~~~\n\n~~~bars\ninvalid\n~~~\n\n<!-- notes -->\n\n~~~bars\nPrivate: 9\n~~~';
  const slide = slidesFromMarkdown(md)[0]!;
  expect(slide.images).toHaveLength(1);
  expect(decodeURIComponent(slide.images[0]!)).toContain('&lt;Three&gt;');
  expect(slide.text).toContain('invalid');
  expect(slidePages([slide])).not.toContain('Private');
});

it('preserves custom master colours and exposes editable graphic positions before private notes',async()=>{
  const md='<!-- design: Custom-123456-ABCDEF-FFAA00 / Centred -->\n\n# Sales\n\n~~~bars\nQ1: 9\n~~~\n\n<!-- notes -->\nPrivate';
  const slide=slidesFromMarkdown(md)[0]!;
  expect(slide.theme).toBe('Custom-123456-ABCDEF-FFAA00');
  expect(md.slice(...slide.graphics[0]!.range!)).toBe('~~~bars\nQ1: 9\n~~~');
  expect(slidePages([slide])).toContain('123456');
  const parts=unzipSync(await toPowerPoint(slidesFromMarkdown(md.split('~~~')[0]!),'Sales'));
  expect(strFromU8(parts['ppt/slides/slide1.xml']!)).toContain('Custom-123456-ABCDEF-FFAA00');
});

import { playbackMarker, readPlayback } from '@/services/playback';
it('keeps animation and embedded audio with the slide when reordered',()=>{
  const input='# First'+slideSeparator+'# Last\n\nBody';
  const md=playbackMarker(input,slidesFromMarkdown(input)[1]!,{motion:'Rise',overrides:{body:'Fade'},audio:'data:audio/ogg;base64,QQ=='});
  const deck=slidesFromMarkdown(md);
  expect(deck[0]!.playback).toBeUndefined();
  expect(deck[1]!.text).toBe('Body');
  const moved=moveSlide(md,deck,1,0);
  const final=playbackMarker(moved,slidesFromMarkdown(moved)[0]!,{motion:'None'});
  expect(final.match(/<!-- playback:/g)).toHaveLength(1);
  expect(slidesFromMarkdown(final)[0]!.playback).toMatchObject({motion:'None',overrides:{body:'Fade'},audio:'data:audio/ogg;base64,QQ=='});
  expect(readPlayback('<!-- playback: {"audio":"https://example.org","motion":"Fade","objects":"Fade","overrides":{}} -->')).toBeUndefined();
});

it('writes an embedded video and its internal relationship without speaker notes',async()=>{
  for (const ext of ['mp4','webm']){
    const slides=slidesFromMarkdown(input);
    const {initialPlayback}=await import('@/services/playback');
    slides[0]!.playback={...initialPlayback(),video:'data:video/'+ext+';base64,AQIDBA=='};
    const files=unzipSync(await toPowerPoint(slides,'Video'));
    const name=Object.keys(files).find(path=>path.endsWith('.'+ext))!;
    expect(files[name]).toEqual(new Uint8Array([1,2,3,4]));
    expect(strFromU8(files['ppt/slides/_rels/slide1.xml.rels']!)).toContain(name.split('/').pop());
    expect(strFromU8(files['ppt/slides/slide1.xml']!)).toContain('videoFile');
  }
});
