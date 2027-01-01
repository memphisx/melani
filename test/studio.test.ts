import { it, expect } from 'vitest';
import { blankMaterial, publishBlocks, styleIssues } from '@/services/studio';
import { unpack, cleanPath } from '@/services/transfer';
import { strToU8, zipSync } from 'fflate';
it('expands reusable content without changing code samples', () => {
  const token = { ...blankMaterial('a', 'Block'), name: 'test', body: 'Hello' };
  expect(publishBlocks('{{block:test}} and `{{block:test}}`', [token])).toBe('Hello and `{{block:test}}`');
  expect(styleIssues('Test', [{ ...token, kind: 'Style rule' }])).toEqual(['test → Hello']);
});
it('imports Markdown and skips private vault configuration', () => {
  expect(
    unpack('archive.zip', zipSync({ 'One.md': strToU8('Hello'), '.obsidian/theme.json': strToU8('{}') }), 'local')
      .documents,
  ).toEqual([{ path: 'One.md', text: 'Hello' }]);
  expect(() => cleanPath('bad/../folder')).toThrow();
});

it('reviews project prose with line numbers and ignores code and metadata', async () => {
  const {reviewStyle} = await import('@/services/studio');
  const rule = {...blankMaterial('a','Style rule'),name:'draft',body:'manuscript'};
  expect(reviewStyle('---\ntitle: draft\n---\nDraft one\n\n`draft`\n\n~~~\ndraft\n~~~',[rule]))
    .toEqual([{line:4,advice:'draft → manuscript'}]);
});

it('keeps distinct editions while excluding private notes and quotations from reference drafts', async () => {
  const {distinctSources,referenceDraft} = await import('@/services/studio');
  const source = {...blankMaterial('a'),name:'Work',from:'DOI',body:'Private'};
  const citation = {...source,name:'Article',status:'APA',body:'Author (2025). Article.'};
  expect(distinctSources([source,citation,citation,{...source,from:'Other'}],[source])).toHaveLength(2);
  expect(referenceDraft([source,citation,source,blankMaterial('a','Quotation')]))
    .toBe('Author (2025). Article.\n\nWork — DOI');
});

it('quotes every paragraph and credits a saved source without copying private notes', async () => {
  const {sourceLabel, quotationMarkdown} = await import('@/services/studio');
  const source = {...blankMaterial('a'), name:'Tides', from:'2025', body:'Private notes'};
  const quote = {...blankMaterial('a','Quotation'), body:'Line one\r\n\r\nLine two'};
  expect(quotationMarkdown(quote)).toBe('> Line one\n>\n> Line two');
  quote.from = sourceLabel(source);
  quote.to = 'p. 14';
  expect(quotationMarkdown(quote)).toBe('> Line one\n>\n> Line two\n\n— Tides — 2025, p. 14');
});
