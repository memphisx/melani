import { expect, test } from 'vitest';
import { chord, shortcutError } from '@/services/commands';
test('bindings respect platform modifiers and reject duplicate and editing keys', () => {
  const event = { metaKey: true, shiftKey: true, ctrlKey: false, altKey: false, key: 'j' };
  expect(chord(event, true)).toBe('⇧⌘J');
  expect(chord(event, false)).toBe('');
  expect(shortcutError('⌘S','open',{ save:'⌘S' })).toBeTruthy();
  expect(shortcutError('⌘C','open',{})).toBeTruthy();
});
