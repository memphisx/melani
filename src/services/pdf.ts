import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';

GlobalWorkerOptions.workerSrc = worker;
export function openPdf(data:ArrayBuffer) {
  return getDocument({ data, useWasm:false, useSystemFonts:true, maxImageSize:24000000, enableXfa:false });
}
export async function pageText(pdf:Awaited<ReturnType<typeof openPdf>['promise']>, number:number, canvas:HTMLCanvasElement) {
  const page = await pdf.getPage(number);
  try {
    const size = page.getViewport({scale:1});
    const scale = Math.min(3,3200/Math.max(size.width,size.height));
    const viewport = page.getViewport({scale});
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const text = await page.getTextContent();
    return text.items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('').trim();
  } finally { page.cleanup(); }
}
