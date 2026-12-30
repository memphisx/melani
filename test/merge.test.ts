import { expect, test } from 'vitest';
import { mergeParts } from '@/services/merge';
test('merge preserves CRLF and final newline state', () => {
  expect(mergeParts('A\r\nb\r\nc','a\r\nb\r\nc','a\r\nb\r\nC').map(p => p.text).join('')).toBe('A\r\nb\r\nC');
});
test('deletion against edit needs an explicit decision', () => {
  expect(mergeParts('','a','b')).toEqual([{text:null,options:['','a','b']}]);
});
