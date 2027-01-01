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
  await page.getByLabel('Export header').fill('Working title');
  await page.getByLabel('Export footer').fill('Private print');
  await page.getByText('Number exported pages',{exact:true}).click();
  await page.getByText('Arial', { exact: true }).click();
  await page.getByRole('option', { name: 'Georgia' }).click();
  await page.locator('.mm-settings').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.locator('.ProseMirror p')).toHaveCSS('font-family', /Georgia/);
  await expect(page.locator('.mm-wysiwyg__page')).not.toHaveClass(/is-full/);
  await expect(page.locator('.ProseMirror p')).toHaveText('A short paragraph.');
  await expect(page.locator('.mm-page-head')).toHaveText('Working title');
  await expect(page.locator('.mm-page-foot')).toHaveText('Private print');
  await expect(page.locator('.mm-page-number')).toHaveText('1');
  await expect(page.locator('.ProseMirror')).not.toContainText('Private print');
  await page.locator('.ProseMirror p').click();
  await page.keyboard.press('End');
  for (let i = 0; i < 32; i++) {
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('Paragraph ' + i);
  }
  await expect(page.locator('.mm-page-number').nth(1)).toHaveText('2');
  await expect(page.locator('.mm-page-head').nth(1)).toHaveText('Working title');
  await expect(page.locator('.ProseMirror')).not.toContainText('Working title');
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

test('workspace replacement previews captures and undoes only selected changes', async ({ page }) => {
  await start(page, 'Port 12\n\nPort 34\n\nport 56');
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Replace', exact: true }).click();
  await page.getByLabel('Find in Markdown').fill('Port (\\d+)');
  await page.getByLabel('Replace with').fill('Harbour $1');
  await page.getByText('Match case', { exact: true }).click();
  await page.getByText('Regular expression', { exact: true }).click();
  await button(page, 'Preview changes').click();
  await expect(page.locator('.q-dialog ins')).toHaveText(['Harbour 12', 'Harbour 34']);
  await page.getByRole('checkbox', { name: 'Chapter.md line 3' }).click();
  await button(page, 'Apply to drafts').click();
  await expect(button(page, 'Undo replacements')).toBeVisible();
  await button(page, 'Close workspace').click();
  await expect(page.locator('.ProseMirror p')).toHaveText(['Harbour 12', 'Port 34', 'port 56']);
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Replace', exact: true }).click();
  await button(page, 'Undo replacements').click();
  await button(page, 'Close workspace').click();
  await expect(page.locator('.ProseMirror p')).toHaveText(['Port 12', 'Port 34', 'port 56']);
});

test('phone workspace replacement invalidates stale previews and exposes deletion', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page, 'a.b and aXb');
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.locator('.mm-overlay-menu').getByText('Workspace', { exact: true }).click();
  await page.getByRole('tab', { name: 'Replace', exact: true }).click();
  const panel = page.locator('.replace-panel');
  await expect(page.getByText('Regular expression', { exact: true })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.getByLabel('Find in Markdown').fill('a.b');
  await button(page, 'Preview changes').click();
  await expect(page.locator('.q-dialog del')).toHaveText(['a.b']);
  await page.getByLabel('Replace with').fill('sample');
  await expect(button(page, 'Apply to drafts')).toHaveCount(0);
  await page.getByText('Regular expression', { exact: true }).click();
  await page.getByLabel('Find in Markdown').fill('[');
  await button(page, 'Preview changes').click();
  await expect(page.locator('.q-dialog [role=alert]')).toBeVisible();
  await page.getByLabel('Find in Markdown').fill('a.b');
  await button(page, 'Preview changes').click();
  await expect(page.locator('.q-dialog del')).toHaveCount(2);
  await expect(button(page, 'Apply to drafts')).toBeInViewport();
  await page.getByText('Select all', { exact: true }).click();
  await expect(button(page, 'Apply to drafts')).toBeDisabled();
});

test('workspace replacement keeps quick notes separate and supports undo', async ({ page }) => {
  await start(page, 'Cloudy');
  await action(page, 'Notes');
  await page.getByLabel('Note text', { exact: true }).fill('Cloudy');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await button(page, 'Close notes').click();
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Replace', exact: true }).click();
  await page.getByLabel('Find in Markdown').fill('Cloudy');
  await page.getByLabel('Replace with').fill('Sunny');
  await button(page, 'Preview changes').click();
  await expect(page.locator('.q-dialog ins')).toHaveCount(1);
  await page.getByText('Library and open tabs', { exact: true }).click();
  await page.getByRole('option', { name: 'Quick notes' }).click();
  await button(page, 'Preview changes').click();
  await button(page, 'Update selected notes').click();
  await expect(page.locator('.q-dialog').getByText('Sunny', { exact: true })).toBeVisible();
  await button(page, 'Undo replacements').click();
  await button(page, 'Close workspace').click();
  await expect(page.locator('.ProseMirror')).toHaveText('Cloudy');
  await action(page, 'Notes');
  await page.locator('aside .q-item').getByText('Cloudy', { exact: true }).click();
  await expect(page.getByLabel('Note text', { exact: true })).toHaveValue('Cloudy');
});

test('footnotes and citations survive rich editing and source reuse', async ({ page }) => {
  await start(page, 'First claim');
  async function open() {
    await action(page, 'Writing tools');
    await page.getByText('Footnotes and citations', { exact: true }).click();
  }
  const rich = page.locator('.ProseMirror');
  await rich.locator('p').first().click();
  await page.keyboard.press('End');
  await open();
  await page.getByText('New footnote', { exact: true }).click();
  await page.getByRole('option', { name: 'New citation' }).click();
  await page.getByLabel('Bibliography entry').fill('Author, 2026');
  await button(page, 'Insert citation').click();
  await expect(rich.locator('sup')).toHaveText('cite-1');
  await expect(rich).toContainText('Author, 2026');
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText('Source', { exact: true }).last().click();
  const source = page.locator('.cm-content');
  const first = source.locator('.cm-line').first();
  await first.click({ position: { x: 1, y: 6 } });
  await expect.poll(() => first.evaluate(line => {
    const selection = window.getSelection();
    if (!selection?.focusNode || !line.contains(selection.focusNode)) return -1;
    const range = document.createRange();
    range.selectNodeContents(line);
    range.setEnd(selection.focusNode, selection.focusOffset);
    return range.toString().length;
  })).toBe(0);
  await open();
  await page.getByText('New footnote', { exact: true }).click();
  await page.getByRole('option', { name: /cite-1/ }).click();
  await button(page, 'Reuse reference').click();
  await expect(source).toContainText('[^cite-1]First claim[^cite-1]');
  await open();
  await page.getByText('New footnote', { exact: true }).click();
  await page.getByRole('option', { name: /cite-1/ }).click();
  await expect(page.getByText(/2 references · Bibliography/)).toBeVisible();
  await page.getByLabel('Bibliography entry').fill('Updated source');
  await button(page, 'Update text').click();
  await expect(source).toContainText('[^cite-1]: Updated source');
});

test('document properties survive rich edits and saved collections follow draft changes', async ({ page }) => {
  await start(page, '---\ntags: [Coast] # editorial\n---\n# Shore\n\nStart');
  const rich = page.locator('.ProseMirror');
  await expect(rich).not.toContainText('editorial');
  await rich.locator('p').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' here');
  async function props() {
    await action(page, 'Writing tools');
    await page.getByText('Document properties', { exact: true }).click();
    // Firefox can fill the fields while the expanding panel still clips the
    // action row. Wait for Quasar to release the height and clipping first.
    const panel = page.locator('.q-expansion-item__content').filter({has:page.getByLabel('Property name')});
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('overflow-y', 'visible');
    await expect(button(page, 'Add property')).toBeInViewport({ratio: 0.99});
  }
  async function collections() {
    await action(page, 'Workspace');
    await page.getByRole('tab', { name: 'Collections', exact: true }).click();
  }
  await props();
  await page.getByLabel('Property name').fill('status');
  await page.getByLabel('Property value').fill('draft');
  await button(page, 'Add property').click();
  await expect(page.getByText('Text · draft')).toBeVisible();
  await button(page, 'Close writing tools').click();
  await collections();
  await page.getByLabel('Property', { exact: true }).fill('status');
  await page.getByLabel('Exact value').fill('draft');
  await page.getByLabel('Tag', { exact: true }).fill('#coast');
  await expect(page.getByText('1 result', { exact: true })).toBeVisible();
  await page.getByLabel('Collection name').fill('Working drafts');
  await button(page, 'Save collection').click();
  await expect(button(page, 'Working drafts')).toBeVisible();
  await button(page, 'Close workspace').click();
  await props();
  await page.getByText('Text · draft').click();
  await page.getByLabel('Property value').fill('final');
  await button(page, 'Update property').click();
  await button(page, 'Close writing tools').click();
  await collections();
  await button(page, 'Working drafts').click();
  await expect(page.getByText('No matches. Try removing a filter.')).toBeVisible();
  await button(page, 'Delete collection').click();
  await expect(button(page, 'Working drafts')).toHaveCount(0);
  await button(page, 'Close workspace').click();
  const ready = page.waitForEvent('download');
  await button(page, 'Download Markdown').click();
  const { readFile } = await import('node:fs/promises');
  const md = await readFile(await (await ready).path(), 'utf8');
  expect(md).toContain('tags: [Coast] # editorial\n"status": "final"');
  expect(md).toContain('Start here');
});

test('task board moves and calendar dates update the original checklist draft', async ({ page }) => {
  await start(page, '# Plan\n\n- [ ] Write chapter\n- [ ] Edit chapter');
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Tasks', exact: true }).click();
  async function view(name: string) {
    await page.getByLabel('Task view', { exact: true }).click();
    await page.getByRole('option', { name, exact: true }).click();
  }
  await view('Board');
  const column = (name: string) => page.getByRole('region', { name, exact: true });
  await column('To do').getByText('Write chapter').dragTo(column('In progress'));
  await expect(column('In progress')).toContainText('Write chapter');
  await column('In progress').getByText('Write chapter').click();
  const today = await page.evaluate(() => {
    const d = new Date();
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  });
  for (const width of [1440, 760, 610]) {
    await page.setViewportSize({width,height:950});
    for (const label of ['Scheduled','Due date']) {
      const field=page.getByLabel(label,{exact:true});
      await expect.poll(()=>field.evaluate(el=>el.clientWidth)).toBeGreaterThan(110);
    }
  }
  await page.setViewportSize({width:1440,height:950});
  await page.getByLabel('Due date').fill(today);
  await button(page, 'Apply task').click();
  await expect(column('In progress')).toContainText('Due ' + today);
  await view('Calendar');
  await expect(page.getByText('Write chapter', { exact: true })).toBeVisible();
  await page.getByText('Write chapter', { exact: true }).click();
  await page.getByLabel('Task status').click();
  await page.getByRole('option', { name: 'Done', exact: true }).click();
  await button(page, 'Apply task').click();
  await expect(page.getByText('1 of 2 complete')).toBeVisible();
  await button(page, 'Daily note').click();
  await expect(page.getByLabel('Note text', { exact: true })).toHaveValue('# ' + today + '\n\n');
  await button(page, 'Close notes').click();
  const ready = page.waitForEvent('download');
  await button(page, 'Download Markdown').click();
  const { readFile } = await import('node:fs/promises');
  expect(await readFile(await (await ready).path(), 'utf8')).toBe('# Plan\n\n- [x] @due(' + today + ') Write chapter\n- [ ] Edit chapter');
});

test('phone task board saves scheduled quick notes without editing the active document', async ({ page }) => {
  await start(page, 'Unchanged');
  await action(page, 'Notes');
  await page.getByLabel('Note text', { exact: true }).fill('# Travel\n- [ ] Pack');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await button(page, 'Close notes').click();
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('.mm-bottombar').getByLabel('More').click();
  await page.locator('.mm-overlay-menu').getByText('Workspace', { exact: true }).click();
  await page.getByRole('tab', { name: 'Tasks', exact: true }).click();
  await page.locator('.q-select').getByText('List', { exact: true }).click();
  await page.getByRole('option', { name: 'Board' }).click();
  await page.getByText('Pack', { exact: true }).click();
  await expect(button(page, 'Apply task')).toBeInViewport({ ratio: 1 });
  await page.getByLabel('Scheduled', { exact: true }).fill('2028-01-10');
  await button(page, 'Apply task').click();
  await expect(page.getByText('Scheduled 2028-01-10')).toBeVisible();
  await page.getByText('Pack', { exact: true }).click();
  await button(page, 'Open source').click();
  await expect(page.getByLabel('Note text', { exact: true })).toHaveValue('# Travel\n- [ ] @scheduled(2028-01-10) Pack');
  await button(page, 'Close notes').click();
  await expect(page.locator('.ProseMirror')).toHaveText('Unchanged');
});

test('bookmarks persist across workspace and outline reopenings', async ({ page }) => {
  await start(page, '# North\n\n## Harbour\n\nShips\n\n# South');
  await action(page, 'Workspace');
  await button(page, 'Star Chapter.md').click();
  await page.getByLabel('Search workspace').fill('Ships');
  await button(page, 'Save search').click();
  await button(page, 'Close workspace').click();
  await action(page, 'Workspace');
  await button(page, 'Run search Ships').click();
  await expect(page.getByLabel('Search workspace')).toHaveValue('Ships');
  await button(page, 'Unstar Chapter.md').click();
  await button(page, 'Remove saved search').click();
  await button(page, 'Close workspace').click();
  await action(page, 'Writing tools');
  await button(page, 'Section options for Harbour').click();
  await page.getByText('Bookmark section', { exact: true }).click();
  await button(page, 'Close writing tools').click();
  await action(page, 'Writing tools');
  await button(page, 'Show bookmarked headings').click();
  const panel = page.getByRole('navigation', { name: 'Document outline' });
  await expect(panel.getByText('North', { exact: true })).toHaveCount(0);
  await panel.getByText('Harbour', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('Harbour');
});

test('wiki embeds use open drafts, remain read-only and navigate to sections and blocks', async ({ page }) => {
  await start(page, '# Coast\n\n## North\n\nTide table ^tide\n\n## South\n\nOther text');
  const rich = page.locator('.ProseMirror');
  await rich.locator('p').first().click({ position: { x: 1, y: 6 } });
  await page.keyboard.type('New ');
  await expect(rich.locator('p').first()).toContainText('New Tide table');
  const picker = page.waitForEvent('filechooser');
  await action(page, 'Import file…');
  const md = '# Plan\n\n![[Coast#North]]\n\n[[Coast#^tide]]\n\n![[Coast#Missing]]\n\n`![[Coast]]`\n\nEdit me';
  await (await picker).setFiles({ name: 'Plan.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
  const previews = rich.locator('.mm-embed');
  await expect(previews).toHaveCount(2);
  await expect(previews.first()).toContainText('New Tide table');
  await expect(previews.first()).not.toContainText('Other text');
  await expect(previews.first()).toHaveAttribute('contenteditable', 'false');
  await expect(previews.last()).toContainText('Missing anchor');
  await rich.locator('p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  const ready = page.waitForEvent('download');
  await button(page, 'Download Markdown').click();
  const { readFile } = await import('node:fs/promises');
  const exported = await readFile(await (await ready).path(), 'utf8');
  expect(exported).toContain('![[Coast#North]]');
  expect(exported).not.toContain('Tide table');
  await rich.locator('[data-wiki="Coast#^tide"]').click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toContain('New Tide table');
  await page.getByRole('banner').getByText('Plan.md', { exact: true }).click();
  await rich.locator('[data-wiki="Coast#North"]').click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.anchorNode?.textContent)).toBe('North');
});

test('wiki embeds can be followed from Workspace in Source view', async ({ page }) => {
  await start(page, '# Outline\n\n![[#Detail]]\n\n[[#^sample]]\n\n## Detail\n\nSpecific paragraph ^sample');
  await expect(page.locator('.mm-embed')).toContainText('Specific paragraph');
  await page.getByRole('button', { name: /^View:/ }).click();
  await page.getByText('Source', { exact: true }).last().click();
  await action(page, 'Workspace');
  await page.getByRole('tab', { name: 'Links', exact: true }).click();
  await page.locator('.q-dialog').getByText('#^sample', { exact: true }).click();
  await expect(page.locator('.cm-activeLine')).toContainText('Specific paragraph');
});

test('wiki embeds refresh after quick-note edits and jump to the marked paragraph on phones', async ({ page }) => {
  await start(page, '# Research\n\n![[Sources#^entry]]');
  const preview = page.locator('.ProseMirror .mm-embed');
  await expect(preview).toHaveText('Missing');
  await action(page, 'Notes');
  const note = page.getByLabel('Note text', { exact: true });
  const prefix = '# Sources\n\nBackground\n\n';
  await note.fill(prefix + 'Original ^entry');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await button(page, 'Close notes').click();
  await expect(preview).toHaveText('Original');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('[data-wiki="Sources#^entry"]').click();
  await expect(note).toHaveValue(prefix + 'Original ^entry');
  await expect.poll(() => note.evaluate(el => (el as HTMLTextAreaElement).selectionStart)).toBe(prefix.length);
  await note.fill(prefix + 'Revised ^entry');
  await expect(page.getByText('Saved locally')).toBeVisible();
  await button(page, 'Close notes').click();
  await expect(preview).toHaveText('Revised');
});

test('outline copies a portable section link without changing the document', async ({ page }) => {
  const copied: string[] = [];
  await page.exposeFunction('captureLink', (text: string) => copied.push(text));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: Reflect.get(window, 'captureLink') } });
  });
  await start(page, '# Introduction\n\n## Long **journey**\n\nBody');
  await action(page, 'Writing tools');
  await button(page, 'Section options for Long journey').click();
  await page.getByText('Copy section link', { exact: true }).click();
  await expect.poll(() => copied).toEqual(['[[Chapter#Long journey]]']);
  await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
});

test('collection table, dashboard and canvas reuse the same project data',async({page})=>{
  await start(page,'---\nstatus: drafting\n---\n# Shore\n\n- [ ] @due(2020-01-01) Send copy');
  await action(page,'Workspace');
  await page.getByRole('tab',{name:'Collections'}).click();
  async function view(name:string){
    await page.getByLabel('Collection view',{exact:true}).click();
    await page.getByRole('option',{name,exact:true}).click();
  }
  await view('Table');
  await expect(page.getByRole('cell',{name:'drafting'})).toBeVisible();
  await view('Dashboard');
  await expect(page.getByText(/1 due or overdue/)).toBeVisible();
  await view('Canvas');
  await page.getByLabel('Add a document',{exact:true}).click();
  await page.getByRole('option').first().click();
  const card=page.getByRole('button',{name:/^Move .*md$/});
  await expect(card).toBeVisible();
  await card.press('ArrowRight');
  await view('List');
  await view('Canvas');
  await expect(card).toBeVisible();
});

test('import a local bibliography for offline citation formatting',async({page})=>{
 await start(page,'A claim');
 await action(page,'Writing tools');
 await page.getByText('Footnotes and citations',{exact:true}).click();
 // Keep the citation parser pending until the user-facing loading state is observable.
 let resume!:()=>void;
 const ready=new Promise<void>(resolve=>{resume=resolve});
 await page.route('**/assets/citations-*.js',async route=>{await ready;await route.continue()});
 await page.locator('input[accept=".bib,.ris"]').setInputFiles({name:'library.bib',mimeType:'text/plain',buffer:Buffer.from('@book{book,title={Example},author={Doe, Jane},year={2024}}')});
 const picker=page.getByLabel('Imported reference');
 try { await expect(picker).toBeDisabled(); } finally { resume(); }
 await expect(picker).toBeEnabled();
 await picker.click();
 await page.getByRole('option',{name:'Example'}).click();
 await expect(page.getByLabel('Bibliography entry')).toHaveValue(/Doe, J.*2024/);
});

test('page layout honours a running section header without custom typography',async({page})=>{
 const section=encodeURIComponent(JSON.stringify({landscape:true,columns:1,header:'Results',footer:'Appendix'}));
 await start(page,'# Intro\n\nBody\n\n<!-- section: '+section+' -->\n\n# Analysis\n\nDetails');
 await expect(page.locator('.mm-page-head')).toHaveText('Results');
 await expect(page.locator('.mm-page-foot')).toHaveText('Appendix');
 await expect(page.locator('.mm-page-gap')).toHaveCount(1);
});

test('task board keeps completed dependencies when rescheduling a filtered Gantt view', async ({page})=>{
  await start(page,'# Plan\n\n- [x] @id(start) @due(2027-05-01) Collect sources\n- [ ] @id(finish) @after(start) @due(2027-05-02) Write summary');
  await action(page,'Workspace');
  await page.getByRole('tab',{name:'Tasks',exact:true}).click();
  await page.getByLabel('Task view',{exact:true}).click();
  await page.getByRole('option',{name:'Gantt',exact:true}).click();
  await expect(page.locator('.q-dialog')).not.toContainText('Collect sources');
  await button(page,'Move one day later').click();
  await expect(page.locator('.q-dialog')).toContainText('2027-05-03');
});
