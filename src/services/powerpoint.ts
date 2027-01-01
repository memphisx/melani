import { paletteFor, graphicSource } from './slideDesign';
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
    const palette = paletteFor(slide.theme);
    page.background = { color: palette.background };
    const video=slide.playback?.video;
    const rowsCount=slide.images.length+(video?1:0);
    const left = slide.layout === 'Image left';
    page.addShape(deck.ShapeType.rect, { x: 0.8, y: 0.55, w: 11.73, h: 0.05,
      fill: { color: palette.accent }, line: { transparency: 100 }, objectName: `Melani: ${slide.theme} / ${slide.layout}` });
    const style = { fontFace: 'Arial', color: palette.ink, align: slide.layout === 'Centred' ? 'center' as const : 'left' as const, margin: 0, fit: 'shrink' as const, valign: 'top' as const };
    if (slide.title) page.addText(xmlText(slide.title), {
      ...style, x: 0.8, y: 0.8, w: 11.73, h: 1.05, bold: true, fontSize: 34, objectName: 'Title',
    });
    if (slide.text) page.addText(xmlText(slide.text), {
      ...style, x: left && rowsCount ? 5.73 : 0.8, y: 1.95, w: rowsCount ? 6.8 : 11.73, h: 4.95,
      fontSize: slideFont(slide), objectName: 'Content',
    });
    for (const [i, data] of slide.images.entries()) {
      const graphic = slide.graphics[i - (slide.images.length - slide.graphics.length)];
      if(graphic?.kind==='bars') {
        const labels=graphic.rows.map(row=>xmlText(row.slice(0,row.lastIndexOf(':')).trim()));
        const values=graphic.rows.map(row=>Number(row.slice(row.lastIndexOf(':')+1)));
        const height=4.95/rowsCount;
        page.addChart(deck.ChartType.bar,[{name:'Values',labels,values}],{
          x:slide.text && !left ? 7.93 : .8,y:1.95+i*height,w:slide.text ? 4.6 : 11.73,h:height,
          barDir:'bar',showValue:true,showLegend:false,chartColors:[palette.accent],
          catAxisLabelColor:palette.ink,valAxisLabelColor:palette.ink,dataLabelColor:palette.ink,
          objectName:'Melani bars'
        });
        continue;
      }
      const image = new Image();
      image.src = data;
      await image.decode();
      const w = slide.text ? 4.6 : 11.73;
      const h = 4.95 / rowsCount;
      const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      let encoded = data;
      if (graphic) {
        const canvas = document.createElement('canvas');
        canvas.width = 1920;
        canvas.height = 1080;
        canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
        encoded = canvas.toDataURL();
      }
      page.addImage({ data: encoded, x: (slide.text && !left ? 7.93 : 0.8) + (w - width) / 2, y: 1.95 + h * i + (h - height) / 2,
        w: width, h: height, objectName: graphic ? 'Melani graphic' : 'Image ' + (i + 1),
        ...(graphic ? { altText: encodeURIComponent(graphicSource(graphic)) } : {}) });
    }
    if(video){
      const h=4.95/rowsCount;
      page.addMedia({type:'video', data:video, extn:video.startsWith('data:video/mp4;')?'mp4':'webm',
        x:slide.text&&!left?7.93:0.8,y:6.9-h,w:slide.text?4.6:11.73,h,objectName:'Melani video'});
    }
    if (includeNotes && slide.notes) page.addNotes(xmlText(slide.notes));
  }
  return new Uint8Array(await deck.write({ outputType: 'arraybuffer', compression: true }) as ArrayBuffer);
}
