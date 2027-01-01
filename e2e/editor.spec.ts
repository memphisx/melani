import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function view(page: Page, name: string) {
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText(name, { exact: true }).last().click();
}
async function download(page: Page) {
  const ready = page.waitForEvent('download');
  await button(page, 'Download Markdown').click();
  const file = await ready;
  return readFile(await file.path(), 'utf8');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  await expect(button(page, 'Open folder')).toHaveCount(0);
});

test('rich edits survive immediate view changes, undo, browser save and reopen', async ({ page }) => {
  await button(page, 'New file').last().click();
  const rich = page.locator('.ProseMirror');
  await rich.click();
  await page.keyboard.insertText('Café α');
  await view(page, 'Source');
  const source = page.locator('.cm-content');
  await expect(source).toContainText('Café α');
  await source.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Replaced');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(source).toContainText('Café α');
  await button(page, 'Save in browser').click();
  await button(page, 'Save').click();
  await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  await page.reload();
  await button(page, 'Browser library').last().click();
  await button(page, 'Open').click();
  await expect(source).toContainText('Café α');
  expect(await download(page)).toContain('Café α');
});

test('import, split preview and download preserve untouched Markdown', async ({ page }) => {
  const original = '# Hello\r\n\r\n| A | B |\r\n|---|---|\r\n| x | y |\r\n\r\n```js\r\nlet a = 2;\r\n```\r\n';
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').click();
  await (await picker).setFiles({ name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(original) });
  await view(page, 'Side by side');
  await expect(page.locator('.ProseMirror table')).toBeVisible();
  await expect(page.locator('.ProseMirror pre')).toContainText('let a');
  expect(await download(page)).toBe(original);
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('# Updated');
  await expect(page.locator('.ProseMirror h1')).toHaveText('Updated');
});

test('unsaved work can be recovered as a separate tab after reload', async ({ page }) => {
  await button(page, 'New file').last().click();
  await page.locator('.ProseMirror').click();
  await page.keyboard.insertText('Keep this draft');
  await expect(page.getByRole('banner').locator('.mm-doctab__x.is-dirty')).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.reload();
  await button(page, 'Browser library').last().click();
  await button(page, 'Recover').click();
  await expect(page.locator('.ProseMirror')).toContainText('Keep this draft');
});

test('two browser tabs cannot silently overwrite one another', async ({ page, context }) => {
  await button(page, 'New file').last().click();
  await page.locator('.ProseMirror').click();
  await page.keyboard.insertText('First revision');
  await button(page, 'Save in browser').click();
  await button(page, 'Save').click();
  await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  const other = await context.newPage();
  await other.goto('/');
  await button(other, 'Browser library').last().click();
  await button(other, 'Open').click();
  await expect(other.locator('.ProseMirror')).toContainText('First revision');
  for (const [tab, text] of [[page, 'first tab'], [other, 'later tab']] as const) {
    await tab.locator('.ProseMirror').click();
    await tab.keyboard.insertText(text);
    await button(tab, 'Save in browser').click();
    if (tab === page) await expect(tab.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  }
  await expect(button(other, 'Save a copy')).toBeVisible();
  await button(other, 'Save a copy').click();
  await button(other, 'Save').click();
  await expect(other.getByText(/Saved a copy/)).toBeVisible();
});

test('narrow editor keeps browser actions in the Etesian bottom toolbar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('main').getByRole('button', { name: 'New file', exact: true }).click();
  const toolbar = page.locator('.mm-bottombar');
  await expect(toolbar.getByLabel('Save in browser')).toBeVisible();
  await expect(toolbar.getByLabel('Download Markdown')).toBeVisible();
  await expect(page.getByLabel('Minimise')).toHaveCount(0);
  await toolbar.getByLabel('More', { exact: true }).click();
  await expect(page.locator('.mm-overlay-menu').getByText('Browser library')).toBeVisible();
  await expect(page.locator('.mm-overlay-menu').getByText('Open folder…')).toHaveCount(0);
});

test('the welcome screen offers the matching browser source archive', async ({ page }) => {
  const ready = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Source code' }).click();
  const file = await ready;
  expect(file.suggestedFilename()).toBe('source.zip');
  expect(await readFile(await file.path())).toEqual(await readFile('dist/spa/source.zip'));
});

test('welcome illustration follows the system theme and the window icon loads', async ({ page }) => {
  const illustration = page.locator('main img');
  await expect.poll(() => page.locator('.mm-winbar__lead img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(illustration).toHaveAttribute('src', new RegExp(colorScheme === 'light' ? 'aegean-day' : 'aegean-night'));
    await expect.poll(() => illustration.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
});

test('related notes save separately and survive reopening the parent', async ({ page }) => {
  await button(page, 'New file').last().click();
  await button(page, 'Save in browser').click();
  await button(page, 'Save').click();
  await button(page, 'Related notes').click();
  await page.getByLabel('New note name').fill('research');
  await button(page, 'Add related note').click();
  const note = page.getByLabel('Note Markdown');
  await note.fill('Private sources');
  await button(page, 'Save note').click();
  await expect(button(page, 'Save note')).toBeDisabled();
  await button(page, 'Close related notes').click();
  expect(await download(page)).not.toContain('Private sources');
  await page.reload();
  await button(page, 'Browser library').last().click();
  await page.locator('.q-item').filter({ hasText: /Untitled-\d+\.md/ }).getByRole('button', { name: 'Open' }).click();
  await button(page, 'Related notes').click();
  await page.getByText('research', { exact: true }).click();
  await expect(note).toHaveValue('Private sources');
});

test('library backup previews conflicts and restores independent copies', async ({ page }) => {
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').last().click();
  await (await picker).setFiles({ name: 'chapter.md', mimeType: 'text/markdown', buffer: Buffer.from('Καλημέρα') });
  await expect(page.locator('.ProseMirror')).toContainText('Καλημέρα');
  await button(page, 'Browser library').click();
  const ready = page.waitForEvent('download');
  await page.getByText('Include version history and annotations').click();
  await button(page, 'Back up library').click();
  const file = await ready;
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Restore backup').click();
  await (await chooser).setFiles(await file.path());
  await expect(page.getByText('Same name')).toBeVisible();
  await expect(page.getByText('1 saved revisions · 0 annotations')).toBeVisible();
  await expect(button(page, 'Open')).toHaveCount(1);
  await button(page, 'Restore copies').click();
  await expect(button(page, 'Open')).toHaveCount(2);
  await expect(page.getByText(/Καλημέρα/).filter({ visible: true }).first()).toBeVisible();
});

test('quick notes autosave, link both ways and open as an independent Markdown draft', async ({ page }) => {
  await button(page, 'Notes').click();
  const editor = page.getByLabel('Note text', { exact: true });
  await expect(editor).toBeFocused();
  await editor.pressSequentially('Chapter');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await button(page, 'Pin note').click();
  await button(page, 'New note').click();
  await editor.fill('Sources\n[[Chapter]] #research');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await page.locator('.q-chip').getByText('Chapter').click();
  await expect(editor).toHaveValue('Chapter');
  await expect(page.getByText('Backlinks')).toBeVisible();
  await button(page, 'Close notes').click();
  await page.reload();
  await button(page, 'Notes').click();
  const list = page.locator('aside .q-item');
  await expect(list.first()).toContainText('Chapter');
  await page.getByLabel('Search notes').fill('#research');
  await expect(list).toHaveCount(1);
  await list.first().click();
  await expect(editor).toHaveValue('Sources\n[[Chapter]] #research');
  await button(page, 'Open copy in editor').click();
  await expect(page.locator('.ProseMirror')).toContainText('Sources');
  await expect(page.getByRole('banner').locator('.mm-doctab__x.is-dirty')).toHaveCount(1);
});

test('phone quick capture switches between list and editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.locator('.mm-overlay-menu').getByText('Notes', { exact: true }).click();
  await page.getByLabel('Note text', { exact: true }).fill('Idea');
  await button(page, 'Show notes').click();
  await page.locator('aside').getByText('Idea', { exact: true }).click();
  await expect(page.getByLabel('Note text', { exact: true })).toHaveValue('Idea');
});

test('daily checklist reopens by local date after a title change on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.locator('.mm-overlay-menu').getByText('Notes', { exact: true }).click();
  const today = button(page, "Today's note");
  const editor = page.getByLabel('Note text', { exact: true });
  await today.click();
  await expect(editor).toHaveValue(/^# \d{4}-\d{2}-\d{2}/);
  await editor.fill('# Journal\n');
  await button(page, 'Add task').click();
  await page.getByRole('dialog').last().getByRole('textbox').fill('Read draft');
  await button(page, 'Add').click();
  const item = page.getByRole('checkbox', { name: 'Read draft' });
  await item.click();
  await expect(editor).toHaveValue('# Journal\n- [x] Read draft');
  await button(page, 'New note').click();
  await today.click();
  await expect(item).toBeChecked();
  await expect(editor).toHaveValue('# Journal\n- [x] Read draft');
});

test('attaching a quick note makes a separate related file and rejects duplicate names', async ({ page }) => {
  await button(page, 'Notes').click();
  const quick = page.getByLabel('Note text', { exact: true });
  await quick.fill('Sources\nOriginal');
  await button(page, 'Close notes').click();
  await button(page, 'New file').last().click();
  await button(page, 'Save in browser').click();
  await button(page, 'Save').click();
  await button(page, 'Related notes').click();
  const attach = async () => {
    await button(page, 'Attach quick note').click();
    await page.getByLabel('Search quick notes').fill('Original');
    await page.getByText('Sources', { exact: true }).click();
    await page.getByLabel('Relationship').fill('research');
    await expect(page.locator('.q-menu[aria-label="Attach quick note"] pre')).toHaveText('Sources\nOriginal');
    await button(page, 'Attach copy').click();
  };
  await attach();
  const note = page.getByLabel('Note Markdown');
  await expect(note).toHaveValue('Sources\nOriginal');
  await note.fill('Independent copy');
  await button(page, 'Save note').click();
  await expect(button(page, 'Save note')).toBeDisabled();
  await attach();
  await expect(page.getByText(/That note already exists/)).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(note).toHaveValue('Independent copy');
  await button(page, 'Close related notes').click();
  await button(page, 'Notes').click();
  await page.locator('aside').getByText('Sources', { exact: true }).click();
  await expect(quick).toHaveValue('Sources\nOriginal');
});

test('Office export embeds inline images and keeps the Markdown intact', async ({ page }, info) => {
  const png = await readFile('scripts/melani-192.png');
  const source = [
    '# Μελάνι & Ink', 'Some **bold** and *italic* text. See [reference][r].[^a]',
    '- [x] First\n- [ ] Second', '| Name | Value |\n|---|---|\n| A | 2 |',
    '![Logo](data:image/png;base64,' + png.toString('base64') + ')',
    '<!-- pagebreak -->', 'Next page', '[r]: https://example.org/?a=1&b=2', '[^a]: More details.',
  ].join('\n\n');
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').last().click();
  await (await picker).setFiles({ name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
  await expect(page.locator('.ProseMirror')).toContainText('Μελάνι');
  const ready = page.waitForEvent('download');
  await button(page, 'Export…').click();
  await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
  const word = await ready;
  expect(word.suggestedFilename()).toBe('sample.docx');
  await word.saveAs(info.outputPath('sample.docx'));
  const parts = unzipSync(await readFile(await word.path()));
  const image = Object.keys(parts).find(key => key.startsWith('word/media/') && key.endsWith('.png'));
  expect(image).toBeTruthy();
  expect(Buffer.from(parts[image!]!).equals(png)).toBe(true);
  expect(strFromU8(parts['word/document.xml']!)).toContain('More details.');
  const downloading = page.waitForEvent('download');
  await button(page, 'Export…').click();
  await page.getByRole('menuitem', { name: 'OpenDocument Text (.odt)' }).click();
  const odtFile = await downloading;
  const odt = unzipSync(await readFile(await odtFile.path()));
  expect(Buffer.from(odt['Pictures/image-1.png']!).equals(png)).toBe(true);
  expect(strFromU8(odt['META-INF/manifest.xml']!)).toContain('image/png');
  expect(strFromU8(odt['content.xml']!)).toContain('<svg:title>Logo</svg:title>');
  for (const exported of [word, odtFile]) {
    const choose = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Import file/ }).last().click();
    await (await choose).setFiles({ name: exported.suggestedFilename(), mimeType: 'application/octet-stream',
      buffer: await readFile(await exported.path()) });
    await expect(page.getByLabel('Markdown preview')).toContainText('![Logo](data:image/png;base64,' + png.toString('base64') + ')');
    await button(page, 'Cancel').click();
  }
  expect(await download(page)).toBe(source);
});

test('browser print uses only the rendered document and cleans up after printing', async ({ page }) => {
  await button(page, 'New file').last().click();
  await page.locator('.ProseMirror').click();
  await page.keyboard.insertText('Print this draft');
  // Capture the print frame before the browser hands off to the system dialog.
  await page.evaluate(() => {
    document.addEventListener('load', event => {
      const frame = event.target;
      if (!(frame instanceof HTMLIFrameElement) || !frame.contentWindow) return;
      const target = frame.contentWindow;
      target.print = () => {
        document.body.dataset.printed = target.document.body.textContent ?? '';
        target.dispatchEvent(new Event('afterprint'));
      };
    }, true);
  });
  await button(page, 'Export…').click();
  await page.getByRole('menuitem', { name: 'Print / Save as PDF…' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'Print this draft');
  await expect(page.locator('iframe[title="Print document"]')).toHaveCount(0);
});

test('document picker focuses the active preview and restores the count on Escape', async ({ page }) => {
  await button(page, 'New file').last().click();
  for (const width of [1280, 360, 320]) {
    await page.setViewportSize({ width, height: 740 });
    const count = page.locator('.mm-doccount');
    await expect(count).toBeInViewport({ ratio: 0.95 });
    if (width < 600) {
      const targets = page.locator('.mm-toolrow button:visible');
      expect(await targets.evaluateAll(els => els.every(el => el.getBoundingClientRect().width >= 44 && el.getBoundingClientRect().height >= 44))).toBe(true);
    }
    await count.click();
    const picker = page.locator('.mm-picker');
    await expect(picker.locator('.is-on .mm-picker__shot')).toBeFocused();
    if (width > 600) expect((await picker.boundingBox())!.width).toBeLessThan(width / 2);
    await page.keyboard.press('Escape');
    await expect(picker).toBeHidden();
    await expect(count).toBeFocused();
    await count.click();
    await button(page, 'Dismiss document picker').click();
    await expect(picker).toBeHidden();
  }
});

test('rename previews quick note backlinks and updates them only with consent', async ({ page }) => {
  await button(page, 'Notes').click();
  const text = page.getByLabel('Note text', { exact: true });
  await text.fill('# Chapter\nDraft');
  await button(page, 'New note').click();
  await text.fill('Sources\n[[Chapter]]');
  await page.locator('.q-chip').getByText('Chapter').click();
  await button(page, 'Rename note').click();
  await expect(page.getByText('Sources · 1 link', { exact: true })).toBeVisible();
  const update = page.getByRole('checkbox', { name: 'Update links in quick notes' });
  await expect(update).not.toBeChecked();
  await update.click();
  await button(page, 'Cancel').click();
  await expect(text).toHaveValue('# Chapter\nDraft');
  await page.setViewportSize({ width: 320, height: 740 });
  await button(page, 'Rename note').click();
  await expect(update).not.toBeChecked();
  await page.getByLabel('New title').fill('Sources');
  await expect(button(page, 'Rename')).toBeDisabled();
  await page.getByLabel('New title').fill('First chapter');
  await update.click();
  await button(page, 'Rename').click();
  await expect(text).toHaveValue('# First chapter\nDraft');
  await page.locator('.q-chip').getByText('Sources').click();
  await expect(text).toHaveValue('Sources\n[[First chapter]]');
});

test('a browser note can dismiss its suggested parent and restore automatic matching', async ({ page }) => {
  await button(page, 'New file').last().click();
  await button(page, 'Save in browser').click();
  await button(page, 'Save').click();
  await button(page, 'Related notes').click();
  await page.getByLabel('New note name').fill('research');
  await button(page, 'Add related note').click();
  await button(page, 'Open note in editor').click();
  await button(page, 'Related notes').click();
  await page.getByText(/^Automatic · Untitled/).click();
  await page.locator('.q-menu').getByText('No parent').click();
  await expect(page.locator('.q-select')).toContainText('No parent');
  await button(page, 'Close related notes').click();
  await page.getByRole('banner').locator('.mm-doctab__label').filter({ hasText: /^Untitled-\d+\.md$/ }).click();
  await button(page, 'Related notes').click();
  await expect(page.getByText('Add a note or attach a copy from Notes.')).toBeVisible();
  await page.getByRole('banner').locator('.mm-doctab__label').filter({ hasText: /research\.md$/ }).click();
  await page.locator('.q-select').getByText('No parent').click();
  await page.locator('.q-menu').getByText(/^Automatic · Untitled/).click();
  await page.getByRole('banner').locator('.mm-doctab__label').filter({ hasText: /^Untitled-\d+\.md$/ }).click();
  await expect(page.getByText('research', { exact: true })).toBeVisible();
});

test('EPUB exports a cover, embedded art and navigable chapters without editing Markdown', async ({ page }, info) => {
  const png = await readFile('scripts/melani-192.png');
  const source = '# Start\n\n![Logo](data:image/png;base64,' + png.toString('base64') + ')\n\n## Related & more\n\nText[^cite-1]\n\n[^cite-1]: Research';
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').last().click();
  await (await picker).setFiles({ name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(source) });
  await expect(page.locator('.ProseMirror')).toContainText('Start');
  await button(page, 'Export…').click();
  await page.getByRole('menuitem', { name: /EPUB book/ }).click();
  await page.getByLabel('Book title').fill('Μελάνι & Ink');
  await page.getByLabel('Author', { exact: true }).fill('A Writer');
  await page.getByLabel('Language code').fill('el');
  await page.locator('[aria-label="Export EPUB"] input[type=file]').setInputFiles('scripts/melani-192.png');
  const ready = page.waitForEvent('download');
  await button(page, 'Export book').click();
  const book = await ready;
  expect(book.suggestedFilename()).toBe('sample.epub');
  await book.saveAs(info.outputPath('sample.epub'));
  const parts = unzipSync(await readFile(await book.path()));
  for (const name of ['cover.png', 'image-1.png']) expect(Buffer.from(parts['EPUB/' + name]!).equals(png)).toBe(true);
  const xml = (name: string) => strFromU8(parts['EPUB/' + name]!);
  expect(xml('book.opf')).toContain('properties="cover-image"');
  expect(xml('title.xhtml')).toContain('Μελάνι &amp; Ink');
  expect(xml('nav.xhtml')).toContain('text.xhtml#section-2');
  expect(xml('text.xhtml')).toContain('Bibliography');
  for (const [name, bytes] of Object.entries(parts)) {
    if (!/\.(xml|opf|xhtml)$/.test(name)) continue;
    expect(await page.evaluate(s => new DOMParser().parseFromString(s, 'application/xml').querySelector('parsererror')?.textContent ?? '', strFromU8(bytes)), name).toBe('');
  }
  expect(await download(page)).toBe(source);
});

test('paper clicks keep the caret and text through repeated editor swaps', async ({ page }) => {
  test.setTimeout(240_000);
  await button(page, 'New file').last().click();
  const rich = page.locator('.ProseMirror');
  const sheet = page.locator('.mm-wysiwyg__page');
  let expected = '';
  for (let i = 0; i < (process.env.MELANI_STRESS ? 60 : 3); i++) {
    await expect(rich).toBeVisible();
    const rect = (await sheet.boundingBox())!;
    const line = (await rich.boundingBox())!;
    expect(line.y - rect.y).toBeLessThan(120);
    const top = i % 3 === 1;
    await page.mouse.click(rect.x + rect.width / 2, top ? rect.y + 8 : rect.y + 360);
    await expect(rich).toBeFocused();
    await page.keyboard.type('x' + i);
    expected = top ? 'x' + i + expected : expected + 'x' + i;
    await expect(rich).toHaveText(expected);
    await view(page, i % 2 ? 'Side by side' : 'Source');
    await expect(page.locator(".mm-overlay-menu")).toHaveCount(0);
    await expect(page.locator('.cm-content')).toContainText(expected);
    await view(page, 'Document');
    await expect(page.locator(".mm-overlay-menu")).toHaveCount(0);
    await expect(rich).toHaveAttribute("contenteditable", "true");
    await expect(rich).toHaveText(expected);
  }
  expect((await download(page)).trim()).toBe(expected);
});

test('paper clicks after scrolling a long manuscript and changing tabs', async ({ page }) => {
  test.setTimeout(240_000);
  const paragraphs = process.env.MELANI_STRESS ? 1200 : 60;
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').click();
  await (await picker).setFiles({name:'Long.md', mimeType:'text/markdown',
    buffer:Buffer.from('Start\n\n' + 'A paragraph in the manuscript.\n\n'.repeat(paragraphs) + 'End')});
  const rich = page.locator('.ProseMirror');
  const tabs = page.getByRole('banner').locator('.mm-doctab__label');
  await expect(rich.locator('p').last()).toHaveText('End');
  await rich.locator('p').last().scrollIntoViewIfNeeded();
  await button(page,'New file').last().click();
  let typed = '';
  for (let i = 0; i < (process.env.MELANI_STRESS ? 20 : 2); i++) {
    await expect(rich).toHaveText(typed);
    await expect(rich.locator('p').first()).toBeInViewport();
    const box = (await page.locator('.mm-wysiwyg__page').boundingBox())!;
    await page.mouse.click(box.x + 12, box.y + 280);
    await page.keyboard.type('z');
    typed += 'z';
    await expect(rich).toHaveText(typed);
    await tabs.filter({ hasText: 'Long.md' }).click();
    await expect(rich.locator('p').first()).toHaveText('Start');
    await rich.locator('p').last().scrollIntoViewIfNeeded();
    await tabs.filter({ hasText: /^Untitled-/ }).click();
  }
  expect((await download(page)).trim()).toBe(typed);
});

test.describe('touch input', () => {
  test.use({hasTouch:true});
  test('paper clicks in typewriter mode start near the top at phone widths', async ({ page }) => {
    await button(page,'New file').last().click();
    await page.keyboard.press('F1');
    await page.getByLabel('Find a command').fill('Writing tools');
    await page.getByLabel('Find a command').press('Enter');
    await page.getByText('Typewriter mode',{exact:true}).click();
    await page.keyboard.press('Escape');
    await expect(page.locator(".q-menu")).toHaveCount(0);
    const paper = page.locator('.mm-typewriter .mm-wysiwyg__page');
    const rich = page.locator('.ProseMirror');
    await expect(paper).toBeVisible();
    let text = '';
    for (const width of [1440,900,600,390]) {
      await page.setViewportSize({width,height:800});
      await paper.waitFor({state:'visible'});
      await expect.poll(async () => (await paper.boundingBox())!.width).toBeLessThan(width);
      const box = (await paper.boundingBox())!;
      expect((await rich.boundingBox())!.y - box.y).toBeLessThan(100);
      for (let i = 0; i < (process.env.MELANI_STRESS ? 25 : 1); i++) {
        await paper.tap({position:{x:box.width / 2,y:280}});
        await page.keyboard.type('t');
        text += 't';
        await expect(rich).toHaveText(text);
      }
    }
  });
});
