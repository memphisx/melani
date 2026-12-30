import { readFile } from 'node:fs/promises';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const library = (page: Page) => button(page, 'Browser library').last().click();

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
});

test('offline editor cold starts, saves changes and removes only its own cache', async ({ page, context }) => {
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const manifest = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  expect(manifest).toMatchObject({ name: 'Melani', display: 'standalone', start_url: '/' });
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512']);
  await page.evaluate(async () => { await caches.open('another-app'); });
  await library(page);
  await button(page, 'Enable offline use').click();
  await expect(page.getByText('Ready offline')).toBeVisible({ timeout: 12000 });
  await page.close();
  await context.setOffline(true);
  const offline = await context.newPage();
  await offline.goto('/');
  const resources = await offline.evaluate(async () => {
    const training = await (await fetch('/assets/eng.traineddata')).arrayBuffer();
    const response = await fetch('/source.zip');
    return { bytes: training.byteLength, source: response.ok };
  });
  expect(resources.bytes).toBeGreaterThan(1000000);
  expect(resources.source).toBe(true);
  await button(offline, 'New file').last().click();
  await offline.locator('.ProseMirror').click();
  await offline.keyboard.insertText('Written offline');
  await button(offline, 'Save in browser').click();
  await button(offline, 'Save').click();
  await expect(offline.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  await offline.reload();
  await library(offline);
  await expect(offline.getByText('Ready offline')).toBeVisible();
  await button(offline, 'Open').click();
  await expect(offline.locator('.ProseMirror')).toContainText('Written offline');
  const downloading = offline.waitForEvent('download');
  await button(offline, 'Export…').click();
  await offline.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
  const word = await downloading;
  expect(word.suggestedFilename()).toMatch(/\.docx$/);
  expect(strFromU8(unzipSync(await readFile(await word.path()))['word/document.xml']!)).toContain('Written offline');
  await context.setOffline(false);
  await library(offline);
  await button(offline, 'Remove offline app').click();
  await expect(button(offline, 'Enable offline use')).toBeVisible();
  expect(await offline.evaluate(() => caches.keys())).toEqual(['another-app']);
  await offline.reload();
  await library(offline);
  await expect(button(offline, 'Open')).toBeVisible();
});

test('offline setup reports a failed download and can retry', async ({ page, context }) => {
  await library(page);
  await context.setOffline(true);
  await button(page, 'Enable offline use').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Ready offline')).toHaveCount(0);
  await context.setOffline(false);
  await button(page, 'Enable offline use').click();
  await expect(page.getByText('Ready offline')).toBeVisible({ timeout: 12000 });
});

test('browser library warns when storage is nearly full', async ({ page }) => {
  await page.evaluate(() => {
    navigator.storage.estimate = async () => ({ usage: 950, quota: 1000 });
  });
  await library(page);
  await expect(page.getByRole('alert')).toContainText('Browser storage is nearly full');
});
