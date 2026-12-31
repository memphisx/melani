import { it, expect } from 'vitest';
import greek from '@/assets/el.json';
import german from '@/assets/de.json';
it('contains matching Greek and German interface keys', () => {
  expect(Object.keys(greek).sort()).toEqual(Object.keys(german).sort());
  for (const messages of [greek, german]) expect(Object.values(messages).every((v) => v.trim())).toBe(true);
});
