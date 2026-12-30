import { expect, it } from 'vitest';
import { relatedNotes, notePath } from '../src/services/related';

it('finds siblings using literal stems and the closest existing parent', () => {
  const doc = '/Book/Draft [1].md';
  const paths = [doc, '/Book/Draft [1]0.md', '/Other/Draft [1].x.md', '/Book/Draft [1].x/y.md',
    '/Book/Draft [1]..md', '/Book/Draft [1].review.v2.md', '/Book/Draft [1].α notes.MD'];
  expect(relatedNotes(doc, paths).map(n => n.label).sort()).toEqual(['review.v2', 'α notes']);
  const review = notePath(doc, 'review');
  paths.push(review);
  expect(relatedNotes(doc, paths).map(n => n.label).sort()).toEqual(['review', 'α notes']);
  expect(relatedNotes(review, paths)[0]?.label).toBe('v2');
});

it('keeps Windows paths and separate browser library IDs intact', () => {
  const path = 'C:\\Books\\One.MD';
  const child = notePath(path, '  research.2 ');
  expect(child).toBe('C:\\Books\\One.research.2.md');
  expect(relatedNotes(path, [child])).toEqual([{ path: child, label: 'research.2' }]);
  expect(relatedNotes('browser/a/one.md', ['browser/b/one.note.md'])).toEqual([]);
});

it.each([' ', 'a/b', 'x\\y', 'a:b', 'x\nq'])('rejects invalid labels %j', label => {
  expect(() => notePath('/a.md', label)).toThrow();
});
