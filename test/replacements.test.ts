import { expect, it } from 'vitest';
import { applyChanges, previewReplacements, type SearchOptions } from '@/services/replacements';

function preview(content: string, find: string, replacement: string, extra: Partial<SearchOptions> = {}) {
  return previewReplacements({ documents: [{ id: 'test', content }],
    options: { find, replacement, regex: false, caseSensitive: false, ...extra } })[0]?.changes ?? [];
}

it('matches literal punctuation and preserves unselected text, dollars and line endings', () => {
  const text = 'a.[x] 🌊\r\nA.[x]\r\na.[x]';
  const changes = preview(text, 'a.[x]', '$1');
  expect(changes.map(c => c.line)).toEqual([1, 2, 3]);
  expect(applyChanges(text, changes.slice(1, 2))).toBe('a.[x] 🌊\r\n$1\r\na.[x]');
  expect(preview(text, 'a.[x]', '', { caseSensitive: true })).toHaveLength(2);
});

it('expands captures with Unicode and multiline anchors', () => {
  const text = 'Αθήνα: 12\nΣύρος: 42';
  const changes = preview(text, '^(?<place>\\p{L}+): (\\d+)', '$2 → $<place> ($1) $$ $&', { regex: true });
  expect(applyChanges(text, changes)).toBe('12 → Αθήνα (Αθήνα) $ Αθήνα: 12\n42 → Σύρος (Σύρος) $ Σύρος: 42');
});

it('skips embedded image data and no-ops and rejects invalid or unbounded previews', () => {
  const text = '![abc](data:image/png;base64,abcABC==) abc';
  expect(applyChanges(text, preview(text, 'abc', ''))).toBe('![](data:image/png;base64,abcABC==) ');
  expect(preview('same', 'same', 'same')).toEqual([]);
  expect(() => preview('text', '[', 'x', { regex: true })).toThrow();
  expect(() => preview('text', '^', 'x', { regex: true })).toThrow(/empty text/);
  expect(() => preview('a'.repeat(5001), 'a', 'b')).toThrow(/Too many/);
});

it('prose previews preserve metadata, code, link targets and images at exact UTF-16 offsets', () => {
  const content = [
    '---','title: Draft','---','🌊 Draft **draft** [Draft](https://example.org/Draft)',
    '', '`Draft` ![Draft](Draft.png)', '', '~~~','Draft','~~~',
  ].join('\r\n');
  const changes = preview(content, 'draft', 'Book', {proseOnly:true});
  expect(changes.map(c => c.line)).toEqual([4,4,4]);
  expect(applyChanges(content, changes)).toBe(content.replace('Draft **draft** [Draft]', 'Book **Book** [Book]'));
  expect(preview(content, 'draft.*Draft', 'X', {regex:true,proseOnly:true})).toHaveLength(0);
  expect(preview(content, 'Draft', 'Book')).toHaveLength(9);
});
