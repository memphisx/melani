import { defineConfig } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  timeout: 45000,
  workers: 2,
  use: { screenshot: base.use!.screenshot!, baseURL: base.use!.baseURL!, viewport: { width: 1440, height: 950 } },
  projects: [
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  testMatch: /(?:editor|slides|office|phases|writing)\.spec\.ts$/,
  grep: /phases\.spec\.ts|wiki embeds|task board|document properties|EPUB exports|Office export embeds|paper clicks|rich edits survive|related notes save|review a reimport|restoring a selected|heading preview creates|rename previews|document picker focuses|table tools|pinned outline|custom document typography|document images embed|workspace replacement|footnotes and citations|local bibliography/,
});
