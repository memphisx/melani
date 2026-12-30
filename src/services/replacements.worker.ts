import { previewReplacements, type PreviewRequest, type PreviewResponse } from './replacements';

// The caller can terminate this worker even when a regular expression is still evaluating.
self.onmessage = (event: MessageEvent<PreviewRequest>) => {
  let response: PreviewResponse;
  try {
    response = { groups: previewReplacements(event.data) };
  } catch (error) {
    response = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
