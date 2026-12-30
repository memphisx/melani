import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { changes, decide, saveReview, emptyReview, readReview, packageReview } from '@/services/review';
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

test('a stale window cannot overwrite a review, and a rename keeps the current baseline', async () => {
  const { renamePath } = await import('@/services/history');
  const { db } = await import('@/services/db');
  const start = emptyReview('/book/one.md');
  const saved = await saveReview({...start,baseline:'Original'});
  await expect(saveReview(start)).rejects.toThrow(/another window/);
  await renamePath(start.path,'/book/two.md');
  expect(await db.reviews.get(start.path)).toBeUndefined();
  expect(await db.reviews.get('/book/two.md')).toEqual({...saved,path:'/book/two.md'});
});

test('review exchange retains self-declared authors, timestamps and decisions',() => {
  const stamp = {author:'Maria',time:123};
  const thread = {id:'local',exact:'Text',prefix:'',suffix:'',start:0,resolved:false,messages:['Why?'],credits:[stamp]};
  const data = packageReview({...emptyReview('a'),threads:[thread],decisions:[{...stamp,line:2,action:'Accepted'}]},'Text');
  const parsed = readReview(data);
  expect(parsed.threads[0]?.credits).toEqual([stamp]);
  expect(parsed.decisions[0]?.author).toBe('Maria');
  expect(() => readReview(data.replace('"time":123','"time":-1'))).toThrow();
});
