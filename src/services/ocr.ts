import { createWorker, OEM } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url';

export async function withOCR(language:'eng'|'ell', progress:(message:string)=>void,
  run:(read:(canvas:HTMLCanvasElement)=>Promise<string>)=>Promise<void>) {
  const langPath = import.meta.env.DEV ? '/node_modules/@tesseract.js-data/'+language+'/4.0.0_best_int' : './assets';
  const worker = await createWorker(language, OEM.LSTM_ONLY, {
    langPath, gzip:import.meta.env.DEV, workerPath, corePath, workerBlobURL:false, cacheMethod:'none',
    logger: event => progress(event.status + ' ' + Math.round(event.progress * 100) + '%'),
  });
  try { await run(async canvas => (await worker.recognize(canvas)).data.text.trim()); }
  finally { await worker.terminate(); }
}
