import { PDFDocument, PDFHexString } from 'pdf-lib';
import type { PageNote } from './pageNotes';

// Markup annotations are separate PDF objects, so the text and page content remain selectable.
export async function annotatedPdf(input: ArrayBuffer, notes: PageNote[]) {
  const doc = await PDFDocument.load(input, { updateMetadata: false });
  for (const note of notes) {
    const page = doc.getPage(note.page - 1);
    const { x, y, width, height } = page.getCropBox();
    const turn = ((page.getRotation().angle % 360) + 360) % 360;
    const items = [
      ...(note.text.trim() ? [{ quote: '', comment: note.text, pin: undefined }] : []),
      ...(note.highlights ?? []),
    ];
    for (const [i, item] of items.entries()) {
      const [u, v] = item.pin ?? [0.04, 0.05 + (i % 20) * 0.045];
      const px = x + width * (turn === 90 ? v : turn === 180 ? 1 - u : turn === 270 ? 1 - v : u);
      const py = y + height * (turn === 90 ? u : turn === 180 ? v : turn === 270 ? 1 - u : 1 - v);
      const size = Math.min(20, width, height);
      const left = Math.min(x + width - size, Math.max(x, px - size / 2)),
        bottom = Math.min(y + height - size, Math.max(y, py - size / 2));
      const annotation = doc.context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Name: 'Comment',
        C: [1, 0.68, 0],
        F: 4,
        Rect: [left, bottom, left + size, bottom + size],
        T: PDFHexString.fromText('Melani'),
        Contents: PDFHexString.fromText([item.quote, item.comment].filter(Boolean).join('\n\n')),
      });
      page.node.addAnnot(doc.context.register(annotation));
    }
  }
  return doc.save();
}
