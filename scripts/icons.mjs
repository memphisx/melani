// Rasterize the editable SVG using the same Chrome installation as the editor tests.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';

const stem = 'src-electron/electron-assets/icons/melani';
const svg = await readFile('public/melani.svg', 'utf8');
const browser = await chromium.launch({ channel: process.env.CI ? 'chromium' : 'chrome' });
const webOnly = process.argv.includes('--web-only');
const images = new Map();
try {
  const page = await browser.newPage();
  for (const size of webOnly ? [192] : [16, 24, 32, 48, 64, 128, 192, 256, 512, 1024]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent('<style>body{margin:0}svg{display:block;width:100%;height:100%}</style>' + svg);
    images.set(size, await page.screenshot({ omitBackground: true }));
  }
} finally {
  await browser.close();
}
await writeFile('scripts/melani-192.png', images.get(192));
if (webOnly) process.exit(0);
await writeFile(stem + '.png', images.get(512));
const sizes = [16, 24, 32, 48, 64, 128, 256];
const directory = Buffer.alloc(6 + sizes.length * 16);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(sizes.length, 4);
let offset = directory.length;
const entries = sizes.map((size, i) => {
  const pos = 6 + i * 16;
  const png = images.get(size);
  directory[pos] = directory[pos + 1] = size % 256;
  directory.writeUInt16LE(1, pos + 4);
  directory.writeUInt16LE(32, pos + 6);
  directory.writeUInt32LE(png.length, pos + 8);
  directory.writeUInt32LE(offset, pos + 12);
  offset += png.length;
  return png;
});
await writeFile(stem + '.ico', Buffer.concat([directory, ...entries]));
function chunk(type, data) {
  const header = Buffer.alloc(8);
  header.write(type);
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}
const types = { icp4: 16, icp5: 32, icp6: 64, ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 };
await writeFile(stem + '.icns', chunk('icns', Buffer.concat(
  Object.entries(types).map(([type, size]) => chunk(type, images.get(size))),
)));
