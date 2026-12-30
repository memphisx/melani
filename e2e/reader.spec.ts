import { test, expect, type Page } from '@playwright/test';
const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true});
async function reader(page:Page) {
  await page.keyboard.press('F1');
  const prompt = page.getByLabel('Find a command');
  await prompt.fill('PDF and scan reader');
  await prompt.press('Enter');
  return page.locator('input[type=file][accept*=".pdf"]');
}
async function welcome(page:Page) {
  await page.goto('/');
  await button(page,'Continue').click();
  await button(page,'Start writing').click();
}
test('read a local PDF, extract text, retain a page annotation and create Markdown',async ({page,context}) => {
  await welcome(page);
  const source = await context.newPage();
  await source.setContent('<p>First island</p><p style="break-before:page">Second island</p>');
  const buffer = await source.pdf();
  await source.close();
  const input = {name:'Islands.pdf',mimeType:'application/pdf',buffer};
  await (await reader(page)).setInputFiles(input);
  await expect(page.getByLabel('Page text')).toHaveValue(/First island/);
  await page.getByLabel('Page text').fill('Corrected introduction');
  await page.getByText('Include page in draft').click();
  const position = page.getByRole('spinbutton',{name:'Page number'});
  await position.fill('3');
  await position.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Enter a page from 1 to 2');
  await position.fill('2');
  await position.press('Enter');
  await expect(page.getByLabel('Page text')).toHaveValue(/Second island/);
  await button(page,'Bookmark page').click();
  await page.getByLabel('Page text').selectText();
  await button(page,'Highlight selection').click();
  await page.getByLabel('Highlight comment').fill('Check crossing');
  await page.getByLabel('Page note').fill('Visit the lighthouse');
  await expect(page.getByText('Saved locally',{exact:true})).toBeVisible();
  await page.getByText('Include page in draft').click();
  const preview = page.getByRole('region',{name:'Page preview'});
  await preview.press('PageUp');
  await expect(page.getByLabel('Page text')).toHaveValue('Corrected introduction');
  await button(page,'Open selected pages (2)').click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('Corrected introduction');
  await expect(page.locator('.ProseMirror:visible')).toContainText('Second island');
  await button(page,'Close reader').click();
  await (await reader(page)).setInputFiles({...input,name:'Renamed.pdf'});
  await button(page,'Next page').click();
  await expect(page.getByLabel('Page note')).toHaveValue('Visit the lighthouse');
  await expect(button(page,'Bookmark page')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByLabel('Highlight comment')).toHaveValue('Check crossing');
  await button(page,'All notes as Markdown').click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('Visit the lighthouse');
});
test('offline OCR turns an image into an independent draft',async ({page}) => {
  await welcome(page);
  await checkScan(page);
});
async function checkScan(page:Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900; canvas.height = 230;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white'; ctx.fillRect(0,0,900,230);
    ctx.fillStyle = 'black'; ctx.font = '70px Arial';
    ctx.fillText('Island journal',70,135);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.route('**/*',route => route.request().url().startsWith('file:') || new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
  await (await reader(page)).setInputFiles({name:'scan.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  await button(page,'Recognise English text').click();
  await expect(page.getByLabel('Page text')).toHaveValue(/Island journal/i,{timeout:15000});
  await button(page,'Open text as new draft').click();
  await expect(page.locator('.ProseMirror')).toContainText('Island journal');
}

test('Electron recognises a scan using packaged assets',async () => {
  const { _electron } = await import('playwright');
  const { mkdtemp,rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join,resolve } = await import('node:path');
  const profile = await mkdtemp(join(tmpdir(),'melani-reader-'));
  const app = await _electron.launch({ args:['--user-data-dir='+profile,resolve('dist/electron/UnPackaged')] });
  try {
    await app.evaluate(({dialog}) => { dialog.showMessageBoxSync = () => 1; });
    const page = await app.firstWindow();
    await button(page,'Continue').click();
    await button(page,'Continue').click();
    await button(page,'Start writing').click();
    await checkScan(page);
  } finally {
    await app.close();
    await rm(profile,{recursive:true,force:true});
  }
});

test('batch OCR recognises two Greek pages without an external service',async ({page,context}) => {
  await welcome(page);
  const source = await context.newPage();
  await source.setContent('<p style="font:48px Arial">Καλημέρα κόσμε</p><p style="break-before:page;font:48px Arial">Καλημέρα Ελλάδα</p>');
  const buffer = await source.pdf();
  await source.close();
  await (await reader(page)).setInputFiles({name:'greek.pdf',mimeType:'application/pdf',buffer});
  await page.locator('.q-select').filter({hasText:'Recognition language'}).click();
  await page.getByRole('option',{name:'Greek'}).click();
  await button(page,'Recognise unedited pages').click();
  await button(page,'Open selected pages (2)').click({timeout:25000});
  await expect(page.locator('.ProseMirror')).toContainText(/Καλημ/);
});
