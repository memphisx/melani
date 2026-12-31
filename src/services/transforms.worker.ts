import {runModule} from './plugin';
import { transform } from './transforms';
self.onmessage = async ({ data }) => {
  try {
    const value=transform(data.input,data.steps);
    self.postMessage({value:data.wasm ? await runModule(data.wasm,value) : value});
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
