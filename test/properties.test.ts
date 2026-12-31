import { expect, test } from 'vitest';
import { properties, setProperty, removeProperty } from '@/services/properties';
import { checklist, frontMatter, parseMarkdown } from '@/services/markdown';
import { sections } from '@/services/outline';
import { moveSlide, slidesFromMarkdown } from '@/services/slides';
import { toHtml } from '@/services/export';
import { writingStats } from '@/services/writing';

const header = '---\r\n# editorial\r\nstatus: draft # comment\r\ntags: [one, two]\r\nextra:\r\n  color: blue\r\n---\r\n';
test('property edits preserve other YAML, comments, line endings and body', () => {
  const md = header + '# Hi';
  expect(properties(md).fields.map(f => [f.key, f.editable])).toEqual([['status', true], ['tags', true], ['extra', false]]);
  expect(setProperty(md, 'status', 'Text', 'final', true)).toBe(md.replace('draft', '"final"'));
  const added = setProperty(md, 'count', 'Number', '43');
  expect(properties(added).fields.at(-1)).toMatchObject({ key: 'count', value: '43', type: 'Number' });
  expect(removeProperty(added, 'count')).toBe(md);
  expect(() => setProperty(md, 'extra', 'Text', 'bad', true)).toThrow();
  expect(() => setProperty(md, 'status', 'Text', 'bad')).toThrow();
});

test('round trips typed fields and removes empty delimiters', () => {
  for (const [type, value] of [['Boolean', 'false'], ['Text', 'yes: "ok"'], ['Date', '2028-02-29'], ['Tags', 'sky, sea']] as const) {
    const source = '\uFEFF# Heading\n';
    const md = setProperty(source, 'a: b', type, value);
    expect(properties(md).fields[0]).toMatchObject({ type, value, editable: true });
    expect(removeProperty(md, 'a: b')).toBe(source);
  }
  expect(() => setProperty('', 'due', 'Date', '2025-02-29')).toThrow();
  expect(properties('---\na: [\n---\nBody').error).toBeTruthy();
  expect(frontMatter('---\n# Plain\n---\n')).toBe('');
});

test('metadata stays out of prose, exports and slides while task and heading positions use the full source', () => {
  const md = header + '# Hi\r\n\r\n- [ ] Task';
  expect(sections(md)[0]?.start).toBe(header.length);
  expect(checklist(md)[0]?.offset).toBe(md.indexOf('[ ]') + 1);
  expect(writingStats(md).words).toBe(2);
  expect(toHtml(md, 'Test', 'A4', true)).not.toContain('draft');
  const deck = md + '\n\n---\n\n# Next';
  expect(moveSlide(deck, slidesFromMarkdown(deck), 1, 0).startsWith(header + '# Next')).toBe(true);
  expect(parseMarkdown('---\n# Hello\n---\n').children[0]?.type).toBe('thematicBreak');
});

test('creates and edits nested properties while keeping comments and relations',()=>{
 const md=setProperty('# Story','person.name','Text','Helen');
 const linked=setProperty(md,'person.home','Relation','Athens');
 expect(properties(linked,true).fields.map(f=>f.value)).toEqual(['Helen','Athens']);
 expect(setProperty(linked,'person.name','Text','Eleni',true)).toContain('"Eleni"');
});
test('deleting the final nested leaf prunes only empty ancestors',()=>{
 const source='---\nauthor:\n  home:\n    city: Paris\n  name: Pat\n---\nBody';
 const after=removeProperty(source,'author.home.city');
 expect(after).toBe('---\nauthor:\n  name: Pat\n---\nBody');
 expect(removeProperty(after,'author.name')).toBe('Body');
 expect(()=>removeProperty(after.replace('author:', 'author: # protected'),'author.name')).toThrow(/comments/);
});
