import { expect, test } from 'vitest';
import { changes, decide, emptyReview, readReview, packageReview } from '@/services/review';
test('decisions preserve unrelated edits and line endings', () => {
  const a = 'old\r\nunchanged paragraph\r\n', b = 'new\r\nunchanged paragraph\r\nend';
  const edits = changes(a,b);
  expect(edits).toHaveLength(2);
  expect(decide(a,edits[0]!,true)).toBe(decide(b,edits[1]!,false));
});
test('exchange omits private versions and paths and rejects malformed comments', () => {
  const pkg = packageReview(emptyReview('/private'),'body');
  expect(pkg).not.toMatch(/private|versions/);
  expect(readReview(pkg).content).toBe('body');
  expect(() => readReview(pkg.replace('[]','[{}]'))).toThrow();
});
