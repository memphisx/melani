import { modelCache } from './modelCache';
import { env, pipeline } from '@huggingface/transformers';
env.allowLocalModels = false;
env.useBrowserCache = true;
const wasm = env.backends.onnx.wasm!;
wasm.numThreads = 1;
wasm.wasmPaths = {
  mjs: new URL('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs', import.meta.url).href,
  wasm: new URL('../../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm', import.meta.url)
    .href,
};
self.onmessage = async ({ data: { input, model } }) => {
  try {
    // Each job owns a worker. Only an explicit installation may fetch model files.
    if (input !== undefined) {
      env.fetch = async () => new Response(null, { status: 404 });
    } else if (!globalThis.caches) {
      throw Error('Model storage is unavailable. Use HTTPS or localhost and enable site storage.');
    }
    const cache = await modelCache();
    env.useCustomCache = true;
    env.customCache = cache;
    const speech = model === 'onnx-community/whisper-tiny';
    const options = {
      device: 'wasm' as const,
      dtype: speech ? ('q8' as const) : ('q4' as const),
      progress_callback: (e: { status: string }) => self.postMessage({ status: e.status }),
    };
    if (speech) {
      const transcribe = await pipeline('automatic-speech-recognition', model, options);
      cache.verify();
      const result = input ? await transcribe(input, { chunk_length_s: 25, stride_length_s: 4 }) : undefined;
      self.postMessage({ text: Array.isArray(result) ? result[0]?.text : result?.text });
    } else {
      const write = await pipeline('text-generation', model, options);
      cache.verify();
      const result = input
        ? await write([{ role: 'user', content: input }], { max_new_tokens: 384, do_sample: false })
        : undefined;
      const answer = (
        result as unknown as { generated_text: { content: string }[] }[] | undefined
      )?.[0]?.generated_text.at(-1)?.content;
      self.postMessage({ text: answer ?? '' });
    }
  } catch (e) {
    const detail = String(e).slice(0, 240);
    const missing = input !== undefined && /not found|404|could not locate/i.test(detail);
    self.postMessage({
      missing,
      error: missing ? 'Model missing from local storage. Download it again before use.' : detail,
    });
  }
};
