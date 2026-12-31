import { it, expect } from 'vitest';
import { calculate, fromTable, sheet, csv, mergeLetters, importSheet, htmlTable, table } from '@/services/sheet';
it('calculates numeric cells without evaluating code and detects cycles', () => {
  const rows = [
    ['2', '3', '=A1+B1*2'],
    ['=SUM(A1:C1)', '=AVERAGE(A1:B1)', '=A2/0'],
    ['=B3', '=A3', '=alert(1)'],
  ];
  expect(calculate(rows)).toEqual([
    ['2', '3', '8'],
    ['13', '2.5', '#ERROR'],
    ['#ERROR', '#ERROR', '#ERROR'],
  ]);
});
it('quotes data and substitutes CSV fields once', () => {
  const rows = importSheet('Name,City\r\n"Doe, Jane","New\nYork"').rows;
  expect(mergeLetters('Dear {{Name}} in {{City}}', rows)).toEqual(['Dear Doe, Jane in New\nYork']);
  expect(csv([['=1+2']])).toContain("'=1+2");
  expect(() => mergeLetters('{{unknown}}', rows)).toThrow();
  expect(
    fromTable(
      table([
        ['A', 'B'],
        ['a|b', 'c'],
      ]),
    ).rows[1],
  ).toEqual(['a|b', 'c']);
});
it('retains merged widths in sheets and HTML while escaping text', () => {
  const x = sheet([['<script>', '']]);
  x.spans.A1 = 2;
  expect(importSheet(JSON.stringify({ format: 'melani-sheet-1', ...x }), true)).toEqual(x);
  expect(htmlTable(x, x.rows)).toContain('colspan="2">&lt;script&gt;');
});
