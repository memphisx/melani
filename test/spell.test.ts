import { expect, test } from 'vitest';
import { spelling,suggestions } from '@/services/spell';
test('spelling skips metadata, code and math and keeps exact offsets', () => {
  const text = '---\r\nname: xxxyyy\r\n---\r\n`zzzzz` $xxxyy$ speling';
  expect(spelling(text,[])).toEqual([{word:'speling',start:text.indexOf('speling')}]);
  expect(spelling(text,['Speling'])).toEqual([]);
  expect(suggestions('speling')).toContain('spelling');
});
test('mixed Greek and English preserve Unicode offsets and suggest accents', () => {
  const greek = new Set(['καλημέρα','κόσμος']);
  expect(spelling('Hello καλημέρα κοσμος',[],'auto',greek)).toEqual([{word:'κοσμος',start:15}]);
  expect(suggestions('κοσμος',greek)).toContain('κόσμος');
  expect(spelling('speling καλημέρα',[],'Ελληνικά',greek)).toEqual([]);
});
