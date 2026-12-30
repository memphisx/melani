import { expect, test } from 'vitest';
import { connections, indexEntry, linkIssues } from '@/services/knowledge';
import { destinations, previewText } from '@/services/wiki';

const page = (name: string, content: string) => indexEntry({ id: name, name, content });

test('embeds follow sections including children and paragraph ids without reading metadata or nested targets', () => {
  const source = page('Book.md', '![[Travel#ΝΗΣΊ]] [[Travel#^one]] \n\n`![[Ignored]]`\n\n~~~\n[[Code]]\n~~~');
  const target = page('Trip.md', '---\nprivate: 42\n---\n# Travel\n\n## *Νησί*\n\nFirst **paragraph** ^one\n\n### Detail\n\n![[Book]]\n\n## Next\n\nLast');
  const all = [source, target];
  const resolve = destinations(all);
  const section = resolve(source, 'Travel#Νησί').target!;
  const text = previewText(target, section.range);
  expect(text).toContain('First paragraph');
  expect(text).toContain('![[Book]]');
  expect(text).not.toContain('Last');
  expect(text).not.toContain('^one');
  expect(section.range.heading).toBe(1);
  expect(previewText(target, resolve(source, 'Trip#^one').target!.range)).toBe('First paragraph');
  expect(previewText(target, resolve(source, 'Trip').target!.range)).not.toContain('private');
  expect(resolve(target, '#^one').target?.page).toBe(target);
  expect(linkIssues(all)).toEqual([]);
  expect(connections(all, source).outgoing).toEqual([target]);
  expect(connections(all, source).incoming).toEqual([target]);
  expect([...source.embeds]).toEqual(['travel#νησί']);
});

test('ambiguous pages and anchors never fall back to opening the first match', () => {
  const src = page('Plan.md', '[[A#Repeat]] [[A#Missing]] [[A#^duplicate]] [[A#^hidden]]');
  const a = page('A.md', '# Repeat\n\nOne ^duplicate\n\n# Repeat\n\nTwo ^duplicate\n\n`Code ^hidden`');
  const duplicate = page('B.md', '# A');
  expect(linkIssues([src, a]).map(i => i.anchorProblem)).toEqual(['Repeated anchor', 'Missing anchor', 'Repeated anchor', 'Missing anchor']);
  expect(destinations([src, a, duplicate])(src, 'A#Repeat').problem).toBe('Multiple matches');
  expect(destinations([src, a])(src, '../../other').problem).toBe('Missing');
});

test('a hash in a title is preserved when it precedes whitespace or ends the name', () => {
  const source = page('Plan.md', '[[C#]] [[C# guide#Types]]');
  const language = page('C#.md', 'Language');
  const guide = page('C# guide.md', '## Types');
  expect(linkIssues([source, language, guide])).toEqual([]);
});
