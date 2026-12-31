// Generate disposable samples with the real browser image decoders and exporters.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = await mkdtemp(join(tmpdir(), 'melani-formats-'));
const server = await createServer({ configFile: false, logLevel: 'error', server: { host: '127.0.0.1', hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.CI ? 'chromium' : 'chrome' });
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + 'melani.svg');
  const files = await page.evaluate(async png => {
    const { toDocx } = await import('/src/services/word.ts');
    const { toOdt, toHtml } = await import('/src/services/export.ts');
    const { slidesFromMarkdown, slideSeparator } = await import('/src/services/slides.ts');
    const { toPowerPoint } = await import('/src/services/powerpoint.ts');
    const image = '![Melani](data:image/png;base64,' + png + ')';
    const { imageMarkdown } = await import('/src/services/images.ts');
    const figure = imageMarkdown('data:image/png;base64,' + png, 'Melani', {
      width: 25, align: 'center', title: '', caption: 'Harbour emblem',
    });
    const style = { font: 'Arial', size: 12, line: 1.4, gap: 6, margin: 22, header: 'Station report', footer: 'Field notes', pageNumbers: true };
    const body = ['# Harbour · Λιμάνι', 'The **wind** changed. [Source](https://example.org/)',
      '- First reading\n- Second reading', '| Site | Speed |\n| --- | --- |\n| West | 15 |', figure,
      '<!-- pagebreak -->', '## Next visit', 'Check the weather.'].join('\n\n');
    const deck = '# Harbour · Λιμάνι\n\n- Wind\n- Weather\n\n' + image + '\n\n<!-- notes -->\n\nPrivate cue' +
      slideSeparator + '# A longer title for the next visit to the western station\n\nCheck the weather.';
    const slides = slidesFromMarkdown(deck);
    return {
      'report.md': body, 'report.docx': Array.from(await toDocx(body, 'Report', 'A4', style)), 'report.odt': Array.from(await toOdt(body, 'A4', style)),
      'report.html': toHtml(body, 'Report', 'A4', false, style), 'deck.md': deck,
      'public.pptx': Array.from(await toPowerPoint(slides, 'Harbour')),
      'presenter.pptx': Array.from(await toPowerPoint(slides, 'Harbour', true)),
    };
  }, (await readFile('scripts/melani-192.png')).toString('base64'));
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(dir, name), typeof content === 'string' ? content : Buffer.from(content));
  }
  console.log(dir);
} finally {
  await browser?.close();
  await server.close();
}
