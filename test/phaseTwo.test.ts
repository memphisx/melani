import { expect, it } from 'vitest';
import { openWorkbook, saveWorkbook } from '@/services/workbook';
import { sheet } from '@/services/sheet';
import { indexEntry } from '@/services/knowledge';
import { expandEmbeds } from '@/services/embeds';
import { annotatedPdf } from '@/services/annotatedPdf';
import { PDFDocument, PDFName, PDFDict } from 'pdf-lib';
it.each(['xlsx', 'ods'] as const)('round trips two sheets in %s', (format) => {
  const data = sheet([
    ['Item', 'Value'],
    ['Milk', '42'],
    ['Total', '=B2*2'],
  ]);
  const bytes = saveWorkbook(
    [
      { name: 'One', data },
      { name: 'Two', data },
    ],
    format,
  );
  const read = openWorkbook(bytes.buffer);
  expect(read.map((t) => t.name)).toEqual(['One', 'Two']);
  expect(read[1]?.data.rows[2]?.[1]).toBe('=B2*2');
});
it('resolves nested sections and leaves cycles and code as references', () => {
  const pages = ['![[B]]\n\n`![[C]]`', 'B body\n\n![[C]]', 'Last\n\n![[A]]'].map((content, i) =>
    indexEntry({ id: '' + i, name: 'ABC'[i] + '.md', content }),
  );
  const result = expandEmbeds(pages[0]!, pages);
  expect(result.content).toContain('Last');
  expect(result.content).toContain('`![[C]]`');
  expect(result.issues.join()).toContain('circular');
});
it('writes four native PDF markup types', async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = await annotatedPdf((await doc.save()).buffer as ArrayBuffer, [
    {
      file: 'a',
      page: 1,
      text: '',
      highlights: (['Ink', 'Highlight', 'StrikeOut', 'Underline'] as const).map((kind) => ({
        quote: '',
        comment: '',
        mark: {
          kind,
          points: [
            [0.2, 0.3],
            [0.5, 0.4],
          ],
        },
      })),
    },
  ]);
  const result = await PDFDocument.load(bytes);
  const annotations = result.getPage(0).node.Annots()!;
  expect(
    annotations.asArray().map((a) => result.context.lookup(a, PDFDict).get(PDFName.of('Subtype'))?.toString()),
  ).toEqual(['/Ink', '/Highlight', '/StrikeOut', '/Underline']);
});
import { graphic, graphicImage } from '@/services/slideDesign';
import { readPlayback, initialPlayback } from '@/services/playback';
it('renders multiple series and restricts video to embedded clips', () => {
  const lines = graphic('lines', 'A: 1,2\nB: 3,4')!;
  expect(decodeURIComponent(graphicImage(lines, 'Sage')).match(/polyline/g)).toHaveLength(2);
  const play = (video: string) =>
    readPlayback('<!-- playback: ' + JSON.stringify({ ...initialPlayback(), delays: { body: 1.25 }, video }) + ' -->');
  expect(play('https://invalid.example/video')).toBeUndefined();
  expect(play('data:video/mp4;base64,AA==')?.delays?.body).toBe(1.25);
});
import { moveDates, taskPlan, changeTask, criticalTasks, validatePlan } from '@/services/taskBoard';
import { consolidate } from '@/services/review';
import { rollupFormula } from '@/services/collectionMath';
it('keeps dependencies when rescheduling and rejects cycles', () => {
  const task = { offset: 3, checked: false, label: '@id(b) @after(a) @milestone @due(2028-02-28) Ship' };
  const plan = taskPlan(task),
    start = { ...plan, key: 'a', after: [] };
  expect(changeTask('- [ ] ' + task.label, task, moveDates(plan, 1))).toContain(
    '@after(a) @milestone @due(2028-02-29)',
  );
  expect(criticalTasks([start, plan]).has(plan)).toBe(true);
  expect(() => validatePlan([{ ...start, after: ['b'] }, plan], plan)).toThrow(/Circular/);
});
it('combines independent tracked reviews', () => {
  const common = { baseline: 'a\nb\nc\n', threads: [], decisions: [] };
  expect(
    consolidate([
      { ...common, content: 'A\nb\nc\n' },
      { ...common, content: 'a\nb\nC\n' },
    ]).content,
  ).toBe('A\nb\nC\n');
});
it('combines linked totals with numeric fields', () => {
  const pages = ['rate: 10', 'project: "[[Book]]"\nhours: 4', 'project: "[[Book]]"\nhours: 2'].map((yaml, i) =>
    indexEntry({ id: String(i), name: i ? i + '.md' : 'Book.md', content: '---\n' + yaml + '\n---\nBody' }),
  );
  expect(rollupFormula(pages[0]!, pages, 'SUM(project -> hours)*{rate}')).toBe('60');
});

it('preserves numeric formats, literal strings, booleans and mixed references through XLSX', async () => {
  const { read, write, utils } = await import('@e965/xlsx');
  const book = utils.book_new();
  const cells = utils.aoa_to_sheet([
    ['123', true, 0.25, '=1+2'],
    ['', 3],
  ]);
  cells.C1.z = '0.00%';
  utils.book_append_sheet(book, cells, 'Summary');
  const tabs = openWorkbook(write(book, { type: 'array', bookType: 'xlsx' }));
  tabs[0]!.data.rows[1]![0] = '=ROUND(SUM($C$1,B$2,ABS(-1.25)),1)';
  const output = read(saveWorkbook(tabs, 'xlsx'), { type: 'array', cellNF: true }).Sheets.Summary!;
  expect(output.A1.t).toBe('s');
  expect(output.B1.t).toBe('b');
  expect(output.C1.z).toBe('0.00%');
  expect(output.D1.f).toBeUndefined();
  expect(output.A2.v).toBe(4.5);
  expect(output.A2.f).toContain('$C$1');
});
