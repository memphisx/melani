import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function start(page: Page, text = '# Example\n\nFirst paragraph') {
  await page.goto('/');
  await button(page,'Continue').click();
  await button(page,'Start writing').click();
  const picker = page.waitForEvent('filechooser');
  await button(page,'Import file').click();
  await (await picker).setFiles({ name: 'Chapter.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });
  await expect(page.locator('.ProseMirror')).toBeVisible();
}
async function command(page: Page, term: string) {
  await page.keyboard.press('F1');
  await page.getByLabel('Find a command').fill(term);
  await page.getByLabel('Find a command').press('Enter');
}
test('book preview, portable chapter selection and compilation', async ({ page }) => {
  await start(page);
  await command(page, 'Workspace');
  await page.getByRole('tab', {name:'Book',exact:true}).click();
  await expect(page.getByText(/1 chapters/)).toBeVisible();
  await page.getByLabel('Book title').fill('Coast');
  await page.getByText('Combined preview').click();
  await expect(page.frameLocator('iframe[title="Combined manuscript"]').locator('body')).toContainText('First paragraph');
  const ready = page.waitForEvent('download');
  await button(page,'Download book.yaml').click();
  expect(await readFile(await (await ready).path(),'utf8')).toContain('Chapter.md');
  await page.locator('.q-select').getByText('PDF', {exact:true}).click();
  await page.getByRole('option',{name:'DOCX'}).click();
  const doc = page.waitForEvent('download');
  await button(page,'Compile book').click();
  const file = await doc;
  expect(file.suggestedFilename()).toBe('Coast.docx');
  expect(strFromU8(unzipSync(await readFile(await file.path()))['word/document.xml']!)).toContain('First paragraph');
});
test('palette records and runs a custom shortcut', async ({ page }) => {
  await start(page);
  await page.keyboard.press('F1');
  await button(page,'Customise shortcuts').click();
  await page.getByLabel('Find a command').fill('Workspace');
  await page.getByLabel('Find a command').press('Enter');
  await page.keyboard.press('ControlOrMeta+Shift+J');
  await expect(page.getByText('Shortcut saved')).toBeVisible();
  await button(page,'Close commands').click();
  await expect(page.getByLabel('Find a command')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+J');
  await expect(page.getByLabel('Search workspace')).toBeVisible();
});

test('review accepts a baseline and rejects an edit', async ({ page }) => {
  await start(page);
  await command(page,'Review');
  await page.getByText('Track changes',{exact:true}).click();
  await expect(page.getByText(/0 pending changes/)).toBeVisible();
  await page.locator('.ProseMirror p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' extra');
  await button(page,'Reject').click();
  await expect(page.locator('.ProseMirror')).not.toContainText('extra');
  await page.keyboard.press('End');
});

test('create a branch and merge it into a new document', async ({page}) => {
  await start(page);
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Compare',exact:true}).click();
  await page.getByLabel('Version name').fill('Ending');
  await button(page,'Branch').click();
  await page.getByLabel('Branch text').fill('Alternative ending');
  await button(page,'Save branch').click();
  await expect(button(page,'Save branch')).toBeDisabled();
  await button(page,'Open merged draft').click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('Alternative ending');
});
