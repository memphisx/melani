import { expect, test } from 'vitest';
import { references, nextLabel, referenceChanges } from '@/services/references';
import { exportTree } from '@/services/exportTree';

test('references count real uses and preserve complex definitions for source editing', () => {
  const source = 'A[^a] B[^A] `[^a]`\r\n\r\n[^a]: *Alpha*\r\n\r\n[^b]: Line\r\n    two';
  const entries = references(source);
  expect(entries).toMatchObject([{ count: 2, editable: true, body: '*Alpha*' }, { count: 0, editable: false }]);
  expect(source.slice(entries[0]!.start, entries[0]!.end)).toBe('[^a]: *Alpha*');
  expect(nextLabel('[^CITE-1] [^cite-3]', true)).toBe('cite-2');
  expect(nextLabel('[^1]: unused', false)).toBe('2');
});

test('source insertion rejects code and undefined references', () => {
  expect(referenceChanges('`code`', 2, '1', 'Text')).toBeNull();
  expect(referenceChanges('claim', 5, 'missing')).toBeNull();
  expect(referenceChanges('claim', 5, '1', 'Text')?.map(c => c.insert).join('')).toBe('[^1]\n\n[^1]: Text\n');
});

test('export separates cited works, preserves nested references and shares numbering', () => {
  const tree = exportTree('A[^cite-x] B[^b] C[^cite-x]\n\n[^cite-x]: Book[^c]\n\n[^b]: Note\n\n[^c]: Detail\n\n[^cite-y]: Unused');
  expect(tree.children.map(n => 'children' in n ? n.children.map(c => 'value' in c ? c.value : '').join('') : '')).toEqual([
    'A[1] B[2] C[1]', 'Notes', '[2] Note', '[3] Detail', 'Bibliography', '[1] Book[3]',
  ]);
});
