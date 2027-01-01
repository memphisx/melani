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
