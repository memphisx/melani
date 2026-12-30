import { expect, it } from 'vitest';
import { relatedNotes, notePath, planRename, relationships } from '../src/services/related';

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

it('supports pinning, dismissal and a missing parent without reassigning a note', () => {
  const root = 'browser/id/book.md', review = 'browser/id/book.review.md', child = 'browser/id/book.review.a.md';
  const paths = [root, review, child];
  expect(relationships(paths).candidates(child)).toEqual([review, root]);
  const choices = new Map<string, string | null>([[child, root]]);
  expect(relatedNotes(root, paths, choices).map(n => n.label)).toEqual(['review', 'review.a']);
  expect(relatedNotes(review, paths, choices)).toEqual([]);
  choices.set(child, null);
  expect(relationships(paths, choices).parentOf(child)).toBeUndefined();
  choices.set(child, review);
  expect(relationships([root, child], choices).parentOf(child)).toBeUndefined();
});

it('plans descendants in parent order, excluding dismissed branches and other folders', () => {
  const names = ['a.b.a.MD', 'a.b.md', 'a.md', 'a.c.md', 'a.c.d.md', 'a.other.txt', 'a.b/a.md', 'ab.md'];
  expect(planRename('a.md', 'new.md', names, new Map([['a.c.md', null]]))).toEqual([
    { from: 'a.md', to: 'new.md' },
    { from: 'a.b.md', to: 'new.b.md' },
    { from: 'a.b.a.MD', to: 'new.b.a.MD' },
  ]);
});
