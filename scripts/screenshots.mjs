// Run after npm run build:web. Use a temporary, empty browser context.
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const compare = process.argv.includes('--check');
const output = compare ? 'test-results/visual' : 'docs/screenshots';
await mkdir(output, { recursive:true });
const server = await preview({ configFile:false, build:{outDir:'dist/spa'}, preview:{host:'127.0.0.1',port:9495,strictPort:true} });
const browser = await chromium.launch();
const page = await browser.newPage({viewport:{width:1440,height:920},colorScheme:'light'});
page.setDefaultTimeout(5000);
const button = name => page.getByRole('button',{name,exact:true});
async function command(term) {
  await page.locator(".q-menu").first().waitFor({state:"hidden"});
  await page.keyboard.press('F1');
  const input = page.getByLabel('Find a command');
  await input.fill(term);
  await input.press('Enter');
}
async function capture(name) {
  await page.mouse.move(1,900);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const bytes = await page.screenshot({path:output+'/'+name+'.png',animations:'disabled',caret:'hide'});
  if (!compare) return;
  const actual = PNG.sync.read(bytes);
  const expected = PNG.sync.read(await readFile('docs/screenshots/'+name+'.png'));
  const {width,height} = expected;
  const diff = new PNG({width,height});
  const changed = pixelmatch(expected.data,actual.data,diff.data,width,height,{threshold:0.12});
  console.log(name,changed,'changed pixels');
  if (changed > width*height*0.002) {
    await writeFile(output+'/'+name+'-diff.png',PNG.sync.write(diff));
    process.exitCode = 1;
  }
}
const essay = `# The wind between islands

*Field journal · The Cyclades, September*

At six in the morning the harbour is a room full of small noises. A rope taps against a mast. Someone pulls a chair across the stones. The bakery opens its blue shutters, and the first ferry rounds the headland.

## Reading the water

From the old lighthouse, the sea looks like hammered silver. Look again and there are paths through it. Dark streaks mark the gusts coming down the slopes of **Naxos**. The pale patches are sheltered water.

> The first sign of the wind is often a change in colour.

By noon the fishing boats have slipped around to the southern cove. We take the footpath above the cliffs and stop to draw the coast.

## A notebook for the crossing

| Stop | Time | Observation |
| --- | --- | --- |
| Old harbour | 06:10 | Glassy water |
| Lighthouse | 09:40 | Whitecaps offshore |
| South cove | 12:15 | Shelter below the ridge |

## The way home

On the return crossing, a line of gulls follows us all the way to the breakwater.`;
try {
  await page.goto('http://127.0.0.1:9495');
  await button('Continue').click();
  await button('Start writing').click();
  const picking = page.waitForEvent('filechooser');
  await button('Import file').click();
  await (await picking).setFiles({name:'Island journal.md',mimeType:'text/markdown',buffer:Buffer.from(essay)});
  await page.locator('.ProseMirror').waitFor();
  await command('Writing tools');
  await button('Pin outline').click();
  await capture('writing');
  await button('Unpin outline').click();
  await page.getByRole('button',{name:/^View:/}).click();
  await page.getByText('Side by side',{exact:true}).last().click();
  await page.emulateMedia({colorScheme:'dark'});
  await capture('split');
  await page.emulateMedia({colorScheme:'light'});
  await page.getByRole('button',{name:/^View:/}).click();
  await page.getByText('Document',{exact:true}).last().click();
  await page.locator('.ProseMirror h2').first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' ');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(500);
  await command('Review');
  await page.getByText('Track changes',{exact:true}).click();
  await page.getByText(/0 pending changes/).waitFor();
  await page.locator('.ProseMirror h2').first().click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(' from the headland');
  await page.keyboard.press('Control+Home');
  await page.waitForTimeout(350);
  await page.locator('.mm-wysiwyg').evaluate(el => el.scrollTop = 0);
  await capture('review');
  await button('Close review').click();
  await command('Presentation');
  await page.getByLabel('Presentation Markdown').fill('# Island weather\n\nA field journal from the Cyclades\n\n---\n\n# Reading the water\n\n- Dark streaks mark the gusts\n- Pale patches mark sheltered water\n- Whitecaps form beyond the headland\n\n<!-- notes -->\n\nAsk the audience to look for changes in colour.\n\n---\n\n# South cove\n\nShelter below the ridge');
  await button('Next slide').click();
  await capture('slides');
} finally {
  await browser.close();
  await server.close();
}
