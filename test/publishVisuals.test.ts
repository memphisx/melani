import { test, expect } from 'vitest';
import { visuals } from '@/services/publishVisuals';

test('export locates fenced diagrams and formulas, skipping examples and metadata',() => {
  const md = '---\ntitle: $no$\n---\r\n\r\n`$sample$` $x^2$\r\n\r\n```mermaid\r\ngraph LR\r\nA-->B\r\n```';
  expect(visuals(md).map(v => md.slice(v.start,v.end))).toEqual(['$x^2$',md.slice(md.indexOf('```'))]);
});
