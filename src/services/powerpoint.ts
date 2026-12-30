import PptxGenJS from 'pptxgenjs';
import { slideFont, type Slide } from './slides';
import { xmlText } from './exportTree';

export async function toPowerPoint(slides: Slide[], title: string, includeNotes = false) {
  const deck = new PptxGenJS();
  deck.layout = 'LAYOUT_WIDE';
  deck.author = 'Melani';
  deck.title = xmlText(title);
  for (const slide of slides) {
    const page = deck.addSlide();
    page.addShape(deck.ShapeType.rect, { x: 0.8, y: 0.55, w: 11.73, h: 0.05,
      fill: { color: 'EA650A' }, line: { transparency: 100 }, objectName: 'Accent' });
    const style = { fontFace: 'Arial', color: '172333', margin: 0, fit: 'shrink' as const, valign: 'top' as const };
    if (slide.title) page.addText(xmlText(slide.title), {
      ...style, x: 0.8, y: 0.8, w: 11.73, h: 1.05, bold: true, fontSize: 34, objectName: 'Title',
    });
    if (slide.text) page.addText(xmlText(slide.text), {
      ...style, x: 0.8, y: 1.95, w: slide.images.length ? 6.8 : 11.73, h: 4.95,
      fontSize: slideFont(slide), objectName: 'Content',
    });
    for (const [i, data] of slide.images.entries()) {
      const image = new Image();
      image.src = data;
      await image.decode();
      const w = slide.text ? 4.6 : 11.73;
      const h = 4.95 / slide.images.length;
      const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      page.addImage({ data, x: (slide.text ? 7.93 : 0.8) + (w - width) / 2, y: 1.95 + h * i + (h - height) / 2,
        w: width, h: height, objectName: 'Image ' + (i + 1) });
    }
    if (includeNotes && slide.notes) page.addNotes(xmlText(slide.notes));
  }
  return new Uint8Array(await deck.write({ outputType: 'arraybuffer', compression: true }) as ArrayBuffer);
}
