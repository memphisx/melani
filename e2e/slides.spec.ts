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
async function exportDeck(page: Page, label: string) {
  await button(page, 'Export slides').click();
  const download = page.waitForEvent('download');
  await page.locator('.mm-overlay-menu').getByText(label, { exact: true }).click();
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
  const publicFiles = unzipSync(await exportDeck(page, 'PowerPoint (.pptx)'));
  expect(strFromU8(publicFiles['ppt/notesSlides/notesSlide1.xml']!)).not.toContain('Private cue');
  const deck = await exportDeck(page, 'PowerPoint with speaker notes');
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
