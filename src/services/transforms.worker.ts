import { transform } from './transforms';
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ value: transform(data.input, data.steps) });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
