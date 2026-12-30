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

async function start(page: Page, markdown: string) {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Import file').click();
  await (await picker).setFiles({ name: 'Chapter.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown) });
  await expect(page.locator('.ProseMirror')).toBeVisible();
}

test('writing tools navigate headings, track progress and centre the caret in both editors', async ({ page }) => {
  await start(page, '# Start\n\n' + 'Paragraph\n\n'.repeat(50) + '## Last heading');
  await action(page, 'Writing tools');
  await expect(page.locator('.q-menu[aria-label="Writing tools"]')).toContainText('53 words');
  await page.getByLabel('Word goal per document').fill('60');
  await expect(page.locator('.q-menu[aria-label="Writing tools"]')).toContainText('7 words to go');
  await page.getByText('Typewriter mode', { exact: true }).click();
  await page.locator('.q-menu[aria-label="Writing tools"]').getByText('Last heading').click();
  await expect(page.locator('.ProseMirror h2')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Last heading');
  await action(page, 'Writing tools');
  await button(page, 'Focus mode').click();
  await expect(button(page, 'Exit focus mode')).toBeVisible();
  await expect(button(page, 'Show files')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(button(page, 'Exit focus mode')).toHaveCount(0);
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText('Source', { exact: true }).last().click();
  await action(page, 'Writing tools');
  await page.locator('.q-menu[aria-label="Writing tools"]').getByText('Last heading').click();
  await expect(page.locator('.cm-activeLine')).toContainText('Last heading');
  await expect.poll(() => page.locator('.cm-activeLine').evaluate(el => {
    const pane = el.closest('.cm-scroller')!.getBoundingClientRect();
    return Math.abs(el.getBoundingClientRect().top - pane.top - pane.height / 2);
  })).toBeLessThan(65);
});

test('comparison can exclude the unsaved draft and show two saved versions', async ({ page }) => {
  await start(page, 'Original');
  const rich = page.locator('.ProseMirror');
  await rich.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Revised');
  await button(page, 'Save in browser').click();
  await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
  await rich.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Pending');
  await action(page, 'File history');
  await expect(page.locator('.mm-diff')).toContainText('Pending');
  await page.getByText('Current draft', { exact: true }).click();
  await page.getByRole('option').filter({ hasText: '#1 ·' }).click();
  await expect(page.locator('.mm-diff--add').first()).toBeVisible();
  await expect(page.locator('.mm-diff')).not.toContainText('Pending');
  await expect(rich).toContainText('Pending');
});

test('Android print bridge receives only audience HTML for documents and decks', async ({ page }) => {
  const jobs: { html: string; slides: boolean }[] = [];
  await page.exposeFunction('capturePrint', (_name: string, html: string, slides: boolean) => jobs.push({ html, slides }));
  await page.addInitScript(() => Object.assign(window, { MelaniAndroid: { print: Reflect.get(window, 'capturePrint') } }));
  await start(page, '# Public\n\n<!-- notes -->\n\nHidden prompt');
  await action(page, 'Export…');
  await page.getByRole('menuitem', { name: 'Print / Save as PDF…' }).click();
  await action(page, 'Presentation');
  await button(page, 'Export slides').click();
  await page.getByText('Print slides / Save as PDF…', { exact: true }).click();
  await expect.poll(() => jobs.map(j => j.slides)).toEqual([false, true]);
  for (const j of jobs) {
    expect(j.html).toContain('Public');
    expect(j.html).not.toContain('Hidden prompt');
  }
});

test('phone workspace and focus controls remain reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, '# Field notes\n\nCoastal erosion #shore');
  const more = async (label: string) => {
    await page.locator('.mm-bottombar').getByLabel('More').click();
    await page.locator('.mm-overlay-menu').getByText(label, { exact: true }).click();
  };
  await more('Workspace');
  await page.getByLabel('Search workspace').fill('erosion #shore');
  await expect(page.locator('.q-dialog--modal')).toContainText('1 results');
  await button(page, 'Close workspace').click();
  await more('Writing tools');
  await button(page, 'Focus mode').click();
  await button(page, 'Exit focus mode').click();
  await expect(page.locator('.mm-bottombar').getByLabel('More')).toBeVisible();
});

test('restoring a selected revision confirms the source and retains the unsaved draft', async ({ page }) => {
  await start(page, 'Original');
  const rich = page.locator('.ProseMirror');
  await rich.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Pending');
  await action(page, 'File history');
  await button(page, 'Restore selected').click();
  await expect(page.getByText(/Restore #1 ·/)).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(rich).toContainText('Pending');
  await button(page, 'Restore selected').click();
  await button(page, 'Restore draft').click();
  await expect(rich).toContainText('Original');
  await action(page, 'File history');
  await page.getByText(/before restore/).click();
  await button(page, 'Full text').click();
  await expect(page.locator('.q-dialog pre')).toHaveText('Pending');
});

test('pinned outline folds, moves and restores whole branches', async ({ page }) => {
  await start(page, '# North\n\n## Harbour\n\nShips\n\n# South\n\nWind');
  await action(page, 'Writing tools');
  await button(page, 'Pin outline').click();
  const panel = page.getByRole('navigation', { name: 'Document outline' });
  await expect(button(page, 'Pin outline')).toBeHidden();
  await panel.getByRole('button', { name: 'Toggle North', exact: true }).click();
  await expect(panel.getByText('Harbour')).toBeHidden();
  await expect(page.locator('.ProseMirror h2')).toHaveText('Harbour');
  await panel.getByText('North', { exact: true }).dragTo(panel.getByText('South', { exact: true }));
  await expect(page.locator('.ProseMirror h1')).toHaveText(['South', 'North']);
  await expect(page.locator('.ProseMirror p')).toHaveText(['Wind', 'Ships']);
  await button(page, 'Undo section move').click();
  await expect(page.locator('.ProseMirror h1')).toHaveText(['North', 'South']);
  await button(page, 'Unpin outline').click();
  await expect(panel).toBeHidden();
});

test('custom document typography keeps the page and leaves Markdown unchanged', async ({ page }) => {
  await start(page, '# Sample\n\nA short paragraph.');
  await action(page, 'Settings');
  await page.getByText('Editing', { exact: true }).first().click();
  await page.getByText('Custom document style', { exact: true }).click();
  await page.getByText('Arial', { exact: true }).click();
  await page.getByRole('option', { name: 'Georgia' }).click();
  await page.locator('.mm-settings').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('.ProseMirror p')).toHaveCSS('font-family', /Georgia/);
  await expect(page.locator('.mm-wysiwyg__page')).not.toHaveClass(/is-full/);
  await expect(page.locator('.ProseMirror p')).toHaveText('A short paragraph.');
});

test('table tools edit rows, columns and Markdown alignment without moving the header', async ({ page }) => {
  await start(page, '| Port | Miles |\n| --- | --- |\n| East | 12 |\n| West | 24 |');
  const table = page.locator('.ProseMirror table');
  async function tools(text: string) {
    await table.getByText(text, { exact: true }).click();
    await button(page, 'Table').click();
    await expect(page.getByLabel('Table tools', { exact: true })).toBeVisible();
  }
  await tools('Port');
  await expect(button(page, 'Move row down')).toBeDisabled();
  await expect(button(page, 'Delete row')).toBeDisabled();
  await button(page, 'Close table tools').click();
  await tools('West');
  await button(page, 'Move row up').click();
  await expect(table.locator('td')).toHaveText(['West', '24', 'East', '12']);
  await tools('12');
  await button(page, 'Move column left').click();
  await expect(table.locator('th')).toHaveText(['Miles', 'Port']);
  await tools('24');
  await button(page, 'Align column right').click();
  await expect(table.locator('th').first()).toHaveCSS('text-align', 'right');
  await tools('East');
  await button(page, 'Insert row below').click();
  await expect(table.locator('tr')).toHaveCount(4);
  await tools('East');
  await button(page, 'Insert column after').click();
  await expect(table.locator('th')).toHaveCount(3);
  await table.locator('td').last().click();
  await button(page, 'Table').click();
  await button(page, 'Delete column').click();
  await expect(table.locator('th')).toHaveCount(2);
  await table.locator('td').last().click();
  await button(page, 'Table').click();
  await button(page, 'Delete row').click();
  await expect(table.locator('tr')).toHaveCount(3);
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText('Source', { exact: true }).last().click();
  await expect(page.locator('.cm-content')).toContainText(/Miles.*Port.*-+:.*24.*West.*12.*East/s);
});

test('phone table tools work from the folded formatting menu', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page, '| Port | Miles |\n| --- | --- |\n| East | 12 |');
  const table = page.locator('.ProseMirror table');
  await table.getByText('East').click();
  await button(page, 'More tools').click();
  await page.locator('.mm-overlay-menu').getByText('Table', { exact: true }).click();
  await expect(button(page, 'Delete row')).toBeDisabled();
  await button(page, 'Insert row below').click();
  await expect(table.locator('tr')).toHaveCount(3);
});

test('document images embed, resize and caption one picture without changing the other', async ({ page }) => {
  await start(page, '# Harbour\n\n![First](coast.png "Original title")\n\nLast paragraph');
  const rich = page.locator('.ProseMirror');
  const menu = page.getByLabel('Document images', { exact: true });
  const images = () => button(page, 'Image…').click();
  await rich.getByText('Last paragraph').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await images();
  const picker = page.waitForEvent('filechooser');
  await button(page, 'Embed image file').click();
  await (await picker).setFiles('scripts/melani-192.png');
  await expect(menu.getByLabel('Alternative text')).toHaveValue('melani-192');
  await menu.getByLabel('Alternative text').fill('Island');
  await menu.getByLabel('Caption').fill('Wind & waves');
  await menu.getByText('Inline', { exact: true }).click();
  await page.getByRole('option', { name: 'Centre' }).click();
  await menu.getByRole('slider').press('ArrowLeft');
  await button(page, 'Insert image').click();
  await expect(rich.locator('img[data-src]')).toHaveCount(2);
  await expect(rich.locator('img[data-src]').last()).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(rich.locator('[data-mm-figure]')).toHaveCSS('text-align', 'center');
  await expect(rich.locator('[data-mm-figure] img')).toHaveAttribute('style', /95%/);
  await expect(rich).toContainText('Wind & waves');
  await images();
  await menu.getByText('New image', { exact: true }).click();
  await page.getByRole('option', { name: '2 · Island' }).click();
  await menu.getByLabel('Caption').fill('Evening');
  await button(page, 'Apply changes').click();
  await expect(rich).toContainText('Evening');
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText('Source', { exact: true }).last().click();
  await expect(page.locator('.cm-content')).toContainText('melani:95:center:Evening');
  await images();
  await menu.getByText('New image', { exact: true }).click();
  await page.getByRole('option', { name: '2 · Island' }).click();
  await button(page, 'Remove image from document').click();
  await button(page, 'Remove image').click();
  await expect(page.locator('.cm-content')).not.toContainText('data:image');
  await expect(page.locator('.cm-content')).toContainText('Original title');
});
