import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function action(page: Page, name: string) {
  const direct = button(page, name);
  if (await direct.count()) await direct.click();
  else {
    await page.getByRole('toolbar').getByLabel('More', { exact: true }).first().click();
    await page.locator('.mm-overlay-menu').getByText(name, { exact: true }).click();
  }
}
async function exportDeck(page: Page, includeNotes = false) {
  await button(page, 'Export slides').click();
  const checkbox = page.getByRole('checkbox', { name: 'Include speaker notes' });
  await expect(checkbox).not.toBeChecked();
  if (includeNotes) await checkbox.click();
  await expect(page.getByText(includeNotes ? 'Slides and speaker notes' : 'Slides only', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.locator('.mm-overlay-menu').getByText('PowerPoint (.pptx)', { exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.pptx$/);
  return readFile(await file.path());
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
});

test('presentation mode navigates and round trips selected speaker notes and embedded images', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  const md = '# Μελάνι\n\n- First point\n\n<!-- notes -->\n\nPrivate cue\n\n---\n\n# End';
  await editor.fill(md);
  await button(page, 'Next slide').click();
  const images = page.waitForEvent('filechooser');
  await button(page, 'Insert slide image').click();
  await (await images).setFiles('scripts/melani-192.png');
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
  await button(page, 'Previous slide').click();
  await expect(page.getByLabel('Slide preview')).toContainText('Μελάνι');
  await button(page, 'Present').click();
  await expect(page.getByRole('dialog')).not.toContainText('Private cue');
  await button(page, 'Show notes').click();
  await expect(page.getByRole('dialog')).toContainText('Private cue');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Slide preview')).toContainText('End');
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
  await button(page, 'Edit').click();
  const publicFiles = unzipSync(await exportDeck(page));
  expect(strFromU8(publicFiles['ppt/notesSlides/notesSlide1.xml']!)).not.toContain('Private cue');
  const deck = await exportDeck(page, true);
  await button(page, 'Close presentation').click();
  const picker = page.waitForEvent('filechooser');
  await action(page, 'Import file…');
  await (await picker).setFiles({ name: 'Deck.pptx', mimeType: 'application/octet-stream', buffer: deck });
  const preview = page.getByLabel('Markdown preview');
  await expect(preview).toContainText('# Μελάνι');
  await expect(preview).toContainText('Private cue');
  await expect(preview).toContainText('# End');
  await expect(preview).toContainText('data:image/png;base64,');
  await button(page, 'Create Markdown copy').click();
  await button(page, 'Save').click();
  await expect(page.getByRole('banner')).toContainText('Deck.md');
  await action(page, 'Presentation');
  await expect(page.getByRole('dialog')).toContainText('1 / 2');
});

test('mobile slide controls add a slide and edit a note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.mm-bottombar')).toBeVisible();
  await action(page, 'New presentation');
  await button(page, 'Add slide').click();
  await expect(page.getByRole('dialog')).toContainText('3 / 3');
  await button(page, 'Add speaker notes').click();
  const editor = page.getByLabel('Presentation Markdown');
  await expect(editor).toHaveValue(/<!-- notes -->/);
  await page.keyboard.insertText('Rehearse');
  await button(page, 'Preview').click();
  await expect(page.getByRole('dialog').getByText('Rehearse', { exact: true })).toBeVisible();
});

test('slide export fits compact screens and never remembers a private export', async ({ page }) => {
  await action(page, 'New presentation');
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await button(page, 'Export slides').click();
    const menu = page.locator('.mm-overlay-menu');
    const notes = menu.getByRole('checkbox', { name: 'Include speaker notes' });
    await expect(notes).not.toBeChecked();
    await notes.click();
    await expect(menu.getByText('Slides and speaker notes')).toBeVisible();
    expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
});

test('heading preview creates an independent deck and keeps private headings out of exports', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  const md = '# Coast\n\n## Harbour\n\n### Tides\n\nIncoming\n\n<!-- notes -->\n\n## Private cue';
  await editor.fill(md);
  await button(page, 'Split by heading').click();
  const menu = page.locator('.q-menu[aria-label="Split by heading"]');
  await expect(menu.locator('li')).toHaveText(['Coast', 'Harbour']);
  await menu.getByText('Headings 1–2').click();
  await page.getByRole('option', { name: 'Headings 1–3' }).click();
  await expect(menu.locator('li')).toHaveText(['Coast', 'Harbour', 'Tides']);
  await button(page, 'Cancel').click();
  await expect(editor).toHaveValue(md);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(button(page, 'Edit')).toBeVisible();
  await button(page, 'Split by heading').click();
  await button(page, 'Create deck copy').click();
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible();
  await button(page, 'Next slide').click();
  await expect(page.getByLabel('Slide preview')).toContainText('Harbour');
  const files = unzipSync(await exportDeck(page));
  expect(strFromU8(files['ppt/slides/slide2.xml']!)).toContain('Incoming');
  expect(Object.values(files).some(bytes => strFromU8(bytes).includes('Private cue'))).toBe(false);
  await button(page, 'Close presentation').click();
  await page.setViewportSize({ width: 1440, height: 950 });
  const tabs = page.getByRole('banner').getByRole('tab');
  await expect(tabs).toHaveCount(2);
  await tabs.first().click();
  await action(page, 'Presentation');
  await expect(editor).toHaveValue(md);
});
