import { expect,test } from 'vitest';
import { newerStable } from '@/services/releases';
test('compare stable release tags numerically and handle beta upgrades',() => {
  expect(newerStable('0.9.0','v0.10.0')).toBe(true);
  expect(newerStable('1.0.0-beta.3','v1.0.0')).toBe(true);
  expect(newerStable('1.0.0','v1.0.0')).toBe(false);
  expect(newerStable('1.0.0','v0.99.0')).toBe(false);
  expect(() => newerStable('1.0.0','v1.0.1-beta.1')).toThrow();
});
