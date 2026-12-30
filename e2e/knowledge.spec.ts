import { test, expect, type Page } from '@playwright/test';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function action(page: Page, name: string) {
  const direct = button(page, name);
  if (await direct.count()) await direct.click();
  else {
    await page.getByRole('toolbar').getByLabel('More', { exact: true }).first().click();
    await page.locator('.mm-overlay-menu').getByText(name, { exact: true }).click();
  }
}

test('workspace searches across drafts and notes, follows backlinks and centres the graph', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  await action(page, 'Workspace');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true }).click();
  await tab('Templates');
  await button(page, 'New document from Project brief').click();
  await expect(page.getByRole('main')).toContainText('Milestones');
  await action(page, 'Workspace');
  await tab('Templates');
  await button(page, 'New note from Research note').click();
  const editor = page.getByLabel('Note text');
  await expect(editor).toHaveValue(/Findings/);
  await editor.fill('# Travel\n\n[[Project brief]] [[Missing source]] #Ιδέες\n\nProject brief summary\n\n- [x] Book tickets\n- [ ] Review itinerary');
  await button(page, 'Close notes').click();
  await action(page, 'Workspace');
  await page.getByText('#ιδέες · 1').click();
  await expect(page.getByLabel('Search workspace')).toHaveValue('#ιδέες');
  await expect(page.locator('.q-dialog--modal')).toContainText('1 results');
  await tab('Tasks');
  await expect(page.getByText('1 of 3 complete')).toBeVisible();
  await expect(page.locator('.q-dialog--modal').getByText('First draft', { exact: true })).toBeVisible();
  await expect(page.getByText('Book tickets', { exact: true })).toHaveCount(0);
  await page.getByText('Show completed', { exact: true }).click();
  await expect(page.getByText('Book tickets', { exact: true })).toBeVisible();
  await page.getByLabel('Filter tasks').fill('itinerary');
  await page.getByText('Review itinerary', { exact: true }).click();
  await expect(editor).toHaveValue(/Review itinerary/);
  await button(page, 'Close notes').click();
  await action(page, 'Workspace');
  await tab('Links');
  await expect(page.locator('.q-dialog--modal')).toContainText('Backlinks · 1');
  await expect(page.locator('.q-dialog--modal')).toContainText('Unlinked mentions · 1');
  await page.getByText('Check workspace links · 1').click();
  await expect(page.getByText('[[Missing source]] · Missing', { exact: true })).toBeVisible();
  await tab('Graph');
  const graphFilter = page.getByLabel('Filter graph');
  await graphFilter.fill('#unknown');
  await expect(button(page, 'Centre on Travel')).toHaveCount(0);
  await graphFilter.fill('#ιδέες');
  await page.getByLabel('Graph relationship').click();
  await page.getByRole('option', { name: 'Backlinks' }).click();
  await button(page, 'Centre on Travel').click();
  await expect(graphFilter).toHaveValue('');
  await button(page, 'Previous graph centre').click();
  await expect(graphFilter).toHaveValue('#ιδέες');
  await expect(button(page, 'Centre on Travel')).toBeVisible();
  await button(page, 'Next graph centre').click();
  await expect(page.locator('.q-dialog--modal')).toContainText('Outgoing links · 1');
  await page.locator('.q-dialog .q-item.mm-active').click();
  await expect(editor).toHaveValue(/summary/);
});

test('a reusable Markdown template creates independent quick notes without counting placeholder tasks', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').click();
  const content = '# Interview\n\n- [ ] Confirm time';
  await (await picker).setFiles({ name: 'Interview.template.md', mimeType: 'text/markdown', buffer: Buffer.from(content) });
  await expect(page.locator('.ProseMirror')).toContainText('Confirm time');
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Templates' }).click();
  await button(page, 'New note from Interview').click();
  const editor = page.getByLabel('Note text');
  await expect(editor).toHaveValue(content);
  await editor.fill('# Interview with Alex\n\n- [x] Confirm time');
  await button(page, 'Close notes').click();
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Tasks' }).click();
  await expect(page.getByText('1 of 1 complete')).toBeVisible();
  await page.getByRole('tab', { name: 'Templates' }).click();
  await button(page, 'New document from Interview').click();
  await expect(page.locator('.ProseMirror')).toContainText('Confirm time');
  await expect(page.locator('.ProseMirror')).not.toContainText('Alex');
});
