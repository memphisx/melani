import { expect, it } from 'vitest';
import { bookmarkKeys, sections, moveSection } from '@/services/outline';

it('moves a whole section with children, preserving source and CRLF separators', () => {
  const before = 'Preface\r\n\r\n';
  const a = 'Chapter A\r\n=========\r\n\r\n## Child\r\n\r\n**Text**  ';
  const gap = '\r\n\r\n';
  const b = '# Chapter B\r\n\r\n~~~md\r\n## Literal\r\n~~~';
  const md = before + a + gap + b;
  expect(sections(md).map(s => s.label)).toEqual(['Chapter A', 'Child', 'Chapter B']);
  expect(moveSection(md, 0, 2)).toEqual({ content: before + b + gap + a, index: 1 });
  expect(moveSection(md, 2, 0)?.content).toBe(before + b + gap + a);
  expect(moveSection(md, 1, 2)).toBeUndefined();
});

it('keeps nested headings in their containers and tracks editor indices', () => {
  const md = '# A\r\n\r\n> ## Quote\r\n\r\n## B\r\n\r\n## B\r\n\r\n# C\r\n\r\n## D';
  const rows = sections(md);
  expect(rows[1]!.nested).toBe(true);
  expect(rows[2]).toMatchObject({ index: 2, offset: md.replaceAll('\r', '').indexOf('## B'), next: 3 });
  expect(rows[2]!.key).not.toBe(rows[3]!.key);
  expect(moveSection(md, 2, 5)).toBeUndefined();
});

it('refuses moves that would swallow a heading or expose presenter notes', () => {
  expect(moveSection('# A\n\n# B\n\n~~~\ncode', 1, 0)).toBeUndefined();
  expect(moveSection('# A\n\n<!-- notes -->\n\n# B', 1, 0)).toBeUndefined();
});

it('distinguishes repeated headings and retains bookmarks when unrelated sections move', () => {
  const md = '# A\n## Intro\n## Intro\n# B\n## Intro';
  const keys = bookmarkKeys(sections(md));
  expect(new Set(keys).size).toBe(5);
  expect(bookmarkKeys(sections('# Preface\n' + md)).slice(1)).toEqual(keys);
});
