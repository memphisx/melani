import { test, expect } from 'vitest';
import { PDFDocument, PDFName, PDFDict, PDFHexString, degrees } from 'pdf-lib';
import { annotatedPdf } from '../src/services/annotatedPdf';
test('rotated annotated copy stores Greek comments separately from the original', async () => {
  const doc = await PDFDocument.create();
  doc.addPage([200, 400]).setRotation(degrees(90));
  const original = await doc.save();
  const changed = await annotatedPdf(original.slice().buffer, [
    { file: 'x', page: 1, text: 'note', highlights: [{ quote: '', comment: 'Καλημέρα', pin: [0.25, 0.5] }] },
  ]);
  expect((await PDFDocument.load(original)).getPage(0).node.Annots()?.size() ?? 0).toBe(0);
  const notes = (await PDFDocument.load(changed)).getPage(0).node.Annots()!;
  expect(notes.size()).toBe(2);
  const pin = notes.lookup(1, PDFDict);
  expect(pin.lookup(PDFName.of('Contents'), PDFHexString).decodeText()).toBe('Καλημέρα');
  expect(String(pin.get(PDFName.of('Rect')))).toBe('[ 90 90 110 110 ]');
});
