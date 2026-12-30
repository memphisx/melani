import { expect, test } from 'vitest';
import { catalog, compile, defaults, readBook, writeBook } from '@/services/publication';
import { indexEntry } from '@/services/knowledge';
import { toHtml } from '@/services/export';

test('a portable manuscript respects selections, reference sheets and chapter-local citations', () => {
  const page = (name: string, content: string) => indexEntry({ name, content, id: '/root/' + name });
  const { chapters, files } = catalog([page('A.md', '# Start\n\n[[B]] [^cite-1]\n\n[^cite-1]: First source'),
    page('B.md', '# End\n\nFinal [^cite-1]\n\n[^cite-1]: Second source'),
    page('A.research.md', 'Secret'), page('Characters/test.md', 'Secret'), page('X.md', '---\npublish: false\n---\nSecret')], '/root');
  const book = readBook(writeBook({ ...defaults(), chapters }));
  const result = compile(book, files);
  expect(result.count).toBe(2);
  expect(result.content).not.toContain('Secret');
  expect(result.content).toContain('Chapter 2');
  expect(toHtml(result.content, 'T', 'A4', false)).toMatch(/First source.*Second source/s);
  files.delete('A.md');
  expect(compile(book, files).content).toBe('');
  expect(() => readBook('title: A\nchapters: [../private.md]')).toThrow();
});
