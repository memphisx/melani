import { expect, test, type Page } from '@playwright/test';
import { _electron } from 'playwright';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { toOdt } from '../src/services/export';
import { toDocx } from '../src/services/word';

const source = [
  '# Title α', 'Inline `a_b` code','~~~\nconst result = a_b;\n~~~', 'Read **this** and [more](https://example.org/).',
  '- [x] Checked\n- [ ] Todo', '| Key | Value |\n|---|---:|\n| Count | 42 |',
  '<!-- pagebreak -->', 'Next page',
].join('\n\n');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function start(page: Page) {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
}
async function choose(page: Page, name: string, bytes: Uint8Array) {
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Import file/ }).last().click();
  await (await picker).setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
}

for (const ext of ['docx', 'odt']) {
  test(ext + ' previews Markdown before saving an independent copy with history', async ({ page }) => {
    await start(page);
    const name = 'Report.' + ext;
    const input = ext === 'docx' ? await toDocx(source, 'Title', 'A4') : await toOdt(source, 'A4');
    await choose(page, name, input);
    const preview = page.getByLabel('Markdown preview');
    for (const text of ['# Title α', '`a_b`','~~~\nconst result = a_b;\n~~~', '**this**', '[more](<https://example.org/>)', '- [x] Checked', '| Count | 42 |', '| --- | ---: |', '<!-- pagebreak -->']) {
      await expect(preview).toContainText(text);
    }
    await button(page, 'Cancel').click();
    await button(page, 'Browser library').last().click();
    await expect(button(page, 'Open')).toHaveCount(0);
    await button(page, 'Close library').click();
    await choose(page, name, input);
    await button(page, 'Create Markdown copy').click();
    await button(page, 'Save').click();
    await expect(page.locator('.ProseMirror h1')).toHaveText('Title α');
    await button(page, 'File history').click();
    await expect(page.getByText('Imported from ' + name, { exact: false })).toBeVisible();
    await page.keyboard.press('Escape');
    await choose(page, name, input);
    await button(page, 'Create Markdown copy').click();
    await button(page, 'Save').click();
    await expect(page.locator('header .mm-doctab__x')).toHaveCount(2);
    await button(page, 'Browser library').click();
    await expect(button(page, 'Open')).toHaveCount(2);
  });
}

test('ODT warns about embedded images and malformed inputs do not open a draft', async ({ page }) => {
  await start(page);
  const xml = '<document xmlns:t="urn:test"><body><text><t:p>Body<t:frame t:name="Map"/></t:p></text></body></document>';
  await choose(page, 'Images.odt', zipSync({ 'content.xml': strToU8(xml) }));
  await expect(page.getByText(/Images and embedded objects/)).toBeVisible();
  await button(page, 'Cancel').click();
  await choose(page, 'Broken.docx', zipSync({ 'word/document.xml': strToU8('<invalid>') }));
  await expect(page.getByText(/Import failed/)).toBeVisible();
  await expect(page.getByLabel('Markdown preview')).toHaveCount(0);
});

test('desktop imports a Word copy without replacing existing files, including later exports', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'melani-office-'));
  const original = join(dir, 'Report.docx');
  const target = join(dir, 'Copy.md');
  const existing = join(dir, 'Report.md');
  const input = Buffer.from(await toDocx(source, 'Report', 'A4'));
  await writeFile(original, input);
  await writeFile(existing, 'Existing file');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(dir, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, paths) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: paths.shift()! });
      dialog.showMessageBoxSync = () => 1;
    }, [existing, target, original]);
    const page = await app.firstWindow();
    await button(page, 'Continue').click();
    await button(page, 'Continue').click();
    await button(page, 'Start writing').click();
    const picker = page.waitForEvent('filechooser');
    await button(page, 'Import Office file').click();
    await (await picker).setFiles(original);
    await button(page, 'Create Markdown copy').click();
    await expect(page.getByText(/Existing files will not be replaced/)).toBeVisible();
    await button(page, 'Create Markdown copy').click();
    await expect(page.locator('.ProseMirror h1')).toHaveText('Title α');
    expect(await readFile(target, 'utf8')).toContain('# Title α');
    await page.setViewportSize({ width: 1440, height: 950 });
    await button(page, 'Export…').click();
    await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
    await expect(page.getByText(/keep the imported original intact/)).toBeVisible();
    expect(await readFile(existing, 'utf8')).toBe('Existing file');
    expect((await readFile(original)).equals(input)).toBe(true);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('Android picker imports an ODT while offline and records later edits', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => { Object.assign(window, { MelaniAndroid: { save() {} } }); });
  await start(page);
  await context.setOffline(true);
  await choose(page, 'Μέρος.odt', await toOdt('Greek text', 'A4'));
  await expect(page.getByLabel('Markdown preview')).toHaveText('Greek text');
  await button(page, 'Create Markdown copy').click();
  await button(page, 'Save').click();
  const editor = page.locator('.ProseMirror');
  await expect(editor).toHaveText('Greek text');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Revised');
  await button(page, 'Save').click();
  await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.locator('.mm-overlay-menu').getByText('File history').click();
  await expect(page.getByText(/Imported from Μέρος.odt/)).toBeVisible();
  await expect(page.getByRole('dialog').locator('.q-list .q-item')).toHaveCount(2);
});

test('review a reimport against both a draft and a saved copy before cancelling', async ({ page }) => {
  await start(page);
  await choose(page, 'Report.odt', await toOdt('Original', 'A4'));
  await button(page, 'Create Markdown copy').click();
  await button(page, 'Save').click();
  const rich = page.locator('.ProseMirror');
  await rich.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Pending');
  await choose(page, 'Report.odt', await toOdt('Revised', 'A4'));
  await page.getByText('Markdown preview', { exact: true }).click();
  await page.getByRole('option', { name: /Current draft/ }).click();
  const diff = page.getByLabel('Import changes');
  await expect(diff).toContainText('Pending');
  await page.locator('.q-select').getByText(/^Current draft ·/).click();
  await page.getByRole('option', { name: /#1 ·/ }).click();
  await expect(diff).toContainText('Original');
  await expect(diff).not.toContainText('Pending');
  await button(page, 'Cancel').click();
  await expect(rich).toContainText('Pending');
});

test('import keeps inherited Word headings, notes and positions after merged cells',async({page})=>{
 await start(page);
 const input=zipSync({
  'word/document.xml':strToU8('<document><body><p><pPr><pStyle val="Custom"/></pPr><r><t>Document</t><footnoteReference id="1"/></r></p><tbl><tr><tc><tcPr><gridSpan val="2"/></tcPr><p><r><t>Left</t></r></p></tc><tc><p><r><t>Right</t></r></p></tc></tr></tbl></body></document>'),
  'word/styles.xml':strToU8('<styles><style styleId="Custom"><basedOn val="Title"/></style><style styleId="Title"><name val="Heading 2"/></style></styles>'),
  'word/footnotes.xml':strToU8('<footnotes><footnote id="1"><p><r><t>Reference</t></r></p></footnote></footnotes>')
 });
 await choose(page,'example.docx',input);
 const preview=page.getByLabel('Markdown preview');
 await expect(preview).toContainText('## Document[^footnote1]');
 await expect(preview).toContainText('[^footnote1]: Reference');
 await expect(preview).toContainText('| Left |  | Right |');
});
