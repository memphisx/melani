import { expect, test } from '@playwright/test';

test('Android host uses the device library and exports Unicode Markdown through the picker bridge', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const files: { name: string; content: string }[] = [];
  await page.exposeFunction('captureExport', (name: string, content: string) => files.push({ name, content }));
  await page.addInitScript(() => {
    Object.assign(window, { MelaniAndroid: { save: Reflect.get(window, 'captureExport') } });
  });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Continue').click();
  await button('Start writing').click();
  await expect(page.getByRole('main').getByRole('button', { name: 'On-device library' })).toBeVisible();
  const picker = page.waitForEvent('filechooser');
  await button('Import file').click();
  const text = 'Μελάνι ✍️\n\n'.repeat(1500);
  await (await picker).setFiles({ name: 'note.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });
  await button('Download Markdown').click();
  await expect.poll(() => files.length).toBe(1);
  expect(files[0]?.name).toBe('note.md');
  expect(Buffer.from(files[0]!.content, 'base64').toString('utf8')).toBe(text);
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.getByText('Related notes', { exact: true }).click();
  await page.getByLabel('New note name').fill('ιδέες');
  await button('Add related note').click();
  await page.getByLabel('Note Markdown').fill('Πηγές');
  await button('Save note').click();
  await expect(button('Save note')).toBeDisabled();
  await button('Close related notes').click();
  await expect(button('Download Markdown')).toBeVisible();
});
