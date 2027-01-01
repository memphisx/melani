import { execFileSync } from 'node:child_process';
import { strFromU8, unzipSync } from 'fflate';
import { test, expect } from '@playwright/test';
import { _electron } from 'playwright';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('Electron opens a real file, saves edits and protects a later external revision', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mm-desktop-'));
  const path = join(dir, 'example.md');
  await writeFile(path, 'First revision');
  const research = join(dir, 'example.research.md');
  await writeFile(research, 'Source A');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(dir, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: file + '.docx' });
      dialog.showMessageBoxSync = () => 1;
    }, path);
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Open file').click();
    const editor = page.locator('.ProseMirror');
    await expect(editor).toContainText('First revision');
    await page.setViewportSize({ width: 1440, height: 950 });
    await button('Related notes').click();
    await page.getByText('research', { exact: true }).click();
    const note = page.getByLabel('Note Markdown');
    await expect(note).toHaveValue('Source A');
    await note.fill('Source B');
    await note.press('ControlOrMeta+s');
    await expect.poll(() => readFile(research, 'utf8')).toBe('Source B');
    expect(await readFile(path, 'utf8')).toBe('First revision');
    await button('Close related notes').click();
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('My revision');
    await button('Save').click();
    await expect.poll(() => readFile(path, 'utf8')).toContain('My revision');
    await button('Export…').click();
    await page.getByRole('menuitem', { name: 'Word document (.docx)' }).click();
    await expect(page.getByText('Exported example.md.docx')).toBeVisible();
    const exported = strFromU8(unzipSync(await readFile(path + '.docx'))['word/document.xml']!);
    expect(exported).toContain('My revision');
    expect(exported).not.toContain('Source B');
    expect(await readFile(path, 'utf8')).toContain('My revision');
    await writeFile(path, 'External revision');
    await editor.click();
    await page.keyboard.insertText('more');
    await button('Save').click();
    await expect(button('Save a copy')).toBeVisible();
    expect(await readFile(path, 'utf8')).toBe('External revision');
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});


test('assistant note preview is opt-in and can be cancelled without sending', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mm-preview-'));
  const path = join(dir, 'story.md');
  await writeFile(path, 'Draft');
  await writeFile(join(dir, 'story.sources.md'), 'Selected source');
  await writeFile(join(dir, 'story.private.md'), 'Excluded source');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(dir, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBoxSync = () => 1;
    }, path);
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Open file').waitFor();
    await page.evaluate(() => {
      const key = 'mm.settings.v2';
      const stored = localStorage.getItem(key)!;
      const prefix = stored.slice(0, stored.indexOf('{'));
      localStorage.setItem(key, prefix + JSON.stringify({
        onboarded: true, aiEnabled: true, enabledTypes: ['ollama'],
        agents: [{ id: 'test', name: 'Test', enabled: true, type: 'ollama', url: 'http://127.0.0.1:11434', model: 'fixture-model' }],
        projectAgents: { __loose__: { allowed: ['test'], defaultId: 'test' } },
      }));
    });
    await page.reload();
    await button('Open file').click();
    await expect(page.locator('.ProseMirror')).toContainText('Draft');
    await button('Assistant').click();
    const message = page.getByPlaceholder(/Ask the assistant/);
    await button('Edit suggestions').click();
    await page.getByLabel('One suggestion per line').fill('Check the ending');
    await button('Save suggestions').click();
    await button('Check the ending').click();
    await expect(message).toHaveValue('Check the ending');
    await page.getByText('Read-only editor tools',{exact:true}).click();
    await expect(page.getByText(/External CLI permissions/)).toBeVisible();
    await message.fill('Review');
    await button('Send with notes…').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Local server · fixture-model')).toBeVisible();
    await expect(dialog.getByText('story.private.md')).toBeVisible();
    await expect(button('Send with selected notes')).toBeDisabled();
    await dialog.getByRole('checkbox', { name: 'story.sources.md' }).click();
    await expect(dialog.locator('pre')).toContainText('Selected source');
    await expect(dialog.locator('pre')).not.toContainText('Excluded source');
    await dialog.getByRole('checkbox', { name: 'story.sources.md' }).click();
    await expect(dialog.locator('pre')).toHaveCount(0);
    await button('Cancel').click();
    await expect(message).toHaveValue('Review');
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('desktop prints one audience page per slide', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'melani-deck-'));
  const pdf = join(dir, 'Deck.pdf');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(dir, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
      dialog.showMessageBoxSync = () => 1;
    }, pdf);
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('New presentation').click();
    await page.getByLabel('Presentation Markdown').fill('# Opening\n\n<!-- notes -->\n\nPrivate\n\n---\n\n# Closing');
    await button('Present').click();
    const opening = app.waitForEvent('window');
    await button('Open audience window').click();
    const audience = await opening;
    await expect(audience.locator('h1')).toHaveText('Opening');
    await button('Show notes').click();
    await expect(audience.locator('body')).not.toContainText('Private');
    await button('Next slide').click();
    await expect(audience.locator('h1')).toHaveText('Closing');
    await button('Edit').click();
    await expect.poll(() => audience.isClosed()).toBe(true);
    await button('Export slides').click();
    await page.getByText('Slide PDF (.pdf)', { exact: true }).click();
    await expect(page.getByText('Exported Deck.pdf')).toBeVisible();
    const data = (await readFile(pdf)).toString('latin1');
    expect(data).toMatch(/^%PDF-/);
    expect(data.match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  } finally {
    await app.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

// Keep Electron's continuously changing profile outside watched test projects.
// Otherwise profile writes refresh the tree and invalidate open menu targets.
test('workspace finds unopened project files and prefers pending edits over disk content', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mm-search-'));
  const dir = join(root, 'project');
  await mkdir(dir);
  await mkdir(join(dir, 'Archive'));
  await mkdir(join(dir, 'Research'));
  const path = join(dir, 'coast.md');
  await writeFile(path, 'Estuary #shore');
  const reference = join(dir, 'reference.md');
  await writeFile(reference, '# Observations\n\nLow water');
  await writeFile(join(dir, 'index.md'), '![[reference#Observations]]\n\n![[private]]');
  await writeFile(join(dir, 'private.md'), 'Estuary #shore');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(root, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
      dialog.showMessageBoxSync = () => 1;
    }, dir);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1560, height: 960 });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Settings').click();
    await page.getByText('History & storage', { exact: true }).first().click();
    await page.getByLabel('Excluded names or relative paths').fill('private.md');
    await page.locator('.mm-settings').getByRole('button', { name: 'Close', exact: true }).click();
    await button('Open folder').click();
    await expect(page.locator('.q-tree')).toContainText('private.md');
    const folders = page.locator('.q-tree').getByText(/^(Archive|Research)$/);
    await expect(folders).toHaveText(['Archive', 'Research']);
    await folders.last().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Pin folder' }).click();
    await expect(folders).toHaveText(['Research', 'Archive']);
    await page.locator('.q-tree').getByText('index.md', { exact: true }).click();
    const previews = page.locator('.ProseMirror .mm-embed');
    await expect(previews.first()).toContainText('Low water');
    await expect(previews.last()).toHaveText('Missing');
    await writeFile(reference, '# Observations\n\nHigh water');
    await expect(previews.first()).toContainText('High water');
    await expect(page.locator('.mm-doctab__x.is-dirty')).toHaveCount(0);
    await expect(button('Close folder')).toBeVisible();
    await button('Workspace').click();
    const dialog = page.locator('.q-dialog--modal');
    await page.getByLabel('Search workspace').fill('estuary #shore');
    await expect(dialog.getByText('coast.md', { exact: true })).toBeVisible();
    await expect(dialog.getByText('private.md', { exact: true })).toHaveCount(0);
    await dialog.getByText('coast.md', { exact: true }).click();
    await page.locator('.ProseMirror').click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.insertText('Delta');
    await button('Workspace').click();
    await page.getByLabel('Search workspace').fill('Delta');
    await expect(dialog.getByText('coast.md', { exact: true })).toBeVisible();
    await page.getByLabel('Search workspace').fill('Estuary');
    await expect(dialog).toContainText('0 results');
    expect(await readFile(path, 'utf8')).toBe('Estuary #shore');
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('Electron previews a coordinated rename and remembers an explicit note parent', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mm-rename-'));
  const dir = join(root, 'project');
  await mkdir(dir);
  for (const name of ['book.md', 'book.review.md', 'book.review.a.md', 'taken.review.md']) {
    await writeFile(join(dir, name), 'Content of ' + name);
  }
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(root, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
      dialog.showMessageBoxSync = () => 1;
    }, dir);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1560, height: 960 });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const file = (name: string) => page.locator('.q-tree').getByText(name, { exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Open folder').click();
    await file('book.review.a.md').click();
    await button('Related notes').click();
    await page.getByText('Automatic · book.review.md', { exact: true }).click();
    await page.locator('.q-menu').getByText('book.md', { exact: true }).click();
    const parent = page.getByRole('region', { name: 'Related notes' }).locator('.q-select');
    await expect(parent.getByText('book.md', { exact: true })).toBeVisible();
    await button('Close related notes').click();
    await expect(parent).toBeHidden();
    await file('book.md').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Rename…' }).click();
    const input = page.getByLabel('File name', { exact: true });
    await input.fill('taken.md');
    await expect(page.getByText('book.md → taken.md', { exact: true })).toBeVisible();
    const include = page.getByRole('checkbox', { name: 'Rename related notes (2)' });
    await expect(include).not.toBeChecked();
    await include.click();
    await expect(include).toBeChecked();
    await expect(page.getByText('taken.review.md already exists.', { exact: true })).toBeVisible();
    await expect(button('Rename')).toBeDisabled();
    await input.fill('guide.md');
    await expect(page.getByText('book.review.a.md → guide.review.a.md')).toBeVisible();
    await button('Rename').click();
    await expect(input).toBeHidden();
    await expect(file('guide.review.a.md')).toBeVisible();
    await expect(page.locator('.mm-doctab__label')).toContainText('guide.review.a.md');
    await button('Related notes').click();
    await expect(parent.getByText('guide.md', { exact: true })).toBeVisible();
    expect(await readFile(join(dir, 'guide.review.a.md'), 'utf8')).toBe('Content of book.review.a.md');
    expect(await readFile(join(dir, 'taken.review.md'), 'utf8')).toBe('Content of taken.review.md');
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('desktop Git history compares a commit without replacing the working file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'melani-commits-'));
  const dir = join(root, 'project');
  await mkdir(dir);
  const path = join(dir, 'report.md');
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgSign=false', ...args], { cwd: dir });
  git('init', '-q');
  await writeFile(path, 'First revision');
  git('add', 'report.md');
  git('commit', '-qm', 'Original report');
  await writeFile(path, 'Working revision');
  const app = await _electron.launch({ args: ['--user-data-dir=' + join(root, 'profile'), resolve('dist/electron/UnPackaged')] });
  try {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showMessageBoxSync = () => 1;
    }, path);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1560, height: 960 });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Open file').click();
    await button('File history').click();
    await page.getByText('Load Git history').click();
    await page.getByText('Original report').click();
    await expect(page.locator('.mm-diff--del')).toContainText('First');
    await expect(page.locator('.mm-diff--add')).toContainText('Working');
    await button('Open as draft').click();
    await expect(page.locator('.ProseMirror')).toContainText('First revision');
    await expect(page.locator('header .mm-doctab__x.is-dirty')).toHaveCount(1);
    expect(await readFile(path, 'utf8')).toBe('Working revision');
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('workspace replacement reviews unopened files and stops saving on an external edit', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mm-replace-'));
  const dir = join(root, 'project');
  await mkdir(dir);
  const a = join(dir, 'a.md'), b = join(dir, 'b.md');
  await writeFile(a, 'blue sea');
  await writeFile(b, 'blue sky');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(root, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
      dialog.showMessageBoxSync = () => 1;
    }, dir);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1560, height: 960 });
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Continue').click();
    await button('Continue').click();
    await button('Start writing').click();
    await button('Open folder').click();
    await expect(page.locator('.q-tree')).toContainText('a.md');
    await button('Workspace').click();
    await page.getByRole('tab', { name: 'Replace', exact: true }).click();
    await page.getByLabel('Find in Markdown').fill('blue');
    await page.getByLabel('Replace with').fill('deep');
    await button('Preview changes').click();
    await expect(page.locator('.q-dialog ins')).toHaveCount(2);
    await button('Apply to drafts').click();
    await expect(button('Save eligible files (2)')).toBeVisible();
    expect(await readFile(a, 'utf8')).toBe('blue sea');
    await writeFile(b, 'external revision');
    await button('Save eligible files (2)').click();
    await expect(page.getByText(/Saving stopped at/)).toBeVisible();
    expect(await readFile(b, 'utf8')).toBe('external revision');
    expect(await readFile(a, 'utf8')).toBe('deep sea');
  } finally {
    await app.close();
    await rm(root, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('desktop distinguishes Claude sign-in from separately billed direct APIs',async()=>{
  test.skip(process.platform==='win32','POSIX CLI fixture');
  const root=await mkdtemp(join(tmpdir(),'mm-provider-'));
  await writeFile(join(root,'claude'),'#!/bin/sh\n[ "$*" = "auth login" ] || exit 1\n',{mode:0o755});
  const app=await _electron.launch({args:['--user-data-dir='+join(root,'profile'),resolve('dist/electron/UnPackaged')],
    env:{...process.env,PATH:root+':'+process.env.PATH,ANTHROPIC_API_KEY:'fixture-only'}});
  try{
    const page=await app.firstWindow();
    const button=(name:string)=>page.getByRole('button',{name,exact:true});
    await button('Continue').click();
    await page.getByText('Enable AI assistants',{exact:true}).click();
    for(const name of ['Claude Code','Claude API','OpenAI API']){
      const option=page.locator('.q-item').filter({has:page.getByText(name,{exact:true})}).getByRole('checkbox');
      await option.click();
      await expect(option).toBeChecked();
    }
    await button('Continue').click();
    await button('Add').first().click();
    await expect(page.getByText(/An Anthropic API key is set/)).toBeVisible();
    await button('Sign in through Claude Code').click();
    await expect(page.getByText(/Signed in through Claude Code/)).toBeVisible();
    await button('Cancel').click();
    await page.route('https://api.anthropic.com/v1/models',route=>route.fulfill({json:{data:[{id:'fixture-model'}]}}));
    await button('Add').nth(1).click();
    await expect(page.getByText(/Anthropic bills API use separately/).last()).toBeVisible();
    await page.locator('input[type=password]').fill('session-test-key');
    await button('Test connection').click();
    await expect(page.getByText(/Connected\. 1 model/)).toBeVisible();
    await button('Save').click();
    await expect(page.getByText(/fixture-model/)).toBeVisible();
    expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('session-test-key');
    await button('Add').nth(2).click();
    await expect(page.getByText(/separately from ChatGPT/).last()).toBeVisible();
    await button('Cancel').click();
    await page.route('https://openrouter.ai/api/v1/models', route => route.fulfill({
      json:{data:[{id:'other/model'},{id:'anthropic/claude-fixture'}]},
    }));
    await button('Add').nth(1).click();
    await page.getByLabel('Claude provider').click();
    await page.getByRole('option',{name:'Claude via OpenRouter'}).click();
    await expect(page.getByText(/Use an OpenRouter key/)).toBeVisible();
    await expect(page.locator('input[type=password]')).toHaveValue('');
    await page.locator('input[type=password]').fill('router-fixture');
    await button('Test connection').click();
    await expect(page.getByText(/Connected\. 1 model/)).toBeVisible();
    await button('Save').click();
    await expect(page.getByText(/anthropic\/claude-fixture/)).toBeVisible();
    expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toContain('router-fixture');
  }finally{await app.close();await rm(root,{recursive:true,force:true});}
});

test('desktop paper clicks survive focus loss and save every key in both layouts', async () => {
  test.setTimeout(120_000);
  const root = await mkdtemp(join(tmpdir(), 'mm-paper-'));
  const path = join(root, 'paper.md');
  await writeFile(path, 'Start');
  const app = await _electron.launch({
    args: ['--user-data-dir=' + join(root, 'profile'), resolve('dist/electron/UnPackaged')],
  });
  try {
    await app.evaluate(({dialog}, file) => {
      dialog.showOpenDialog = async () => ({canceled:false, filePaths:[file]});
      dialog.showMessageBoxSync = () => 1;
    }, path);
    const page = await app.firstWindow();
    const button = (name: string) => page.getByRole('button', {name, exact:true});
    for (const name of ['Continue','Continue','Start writing','Open file']) await button(name).click();
    const rich = page.locator('.ProseMirror');
    await expect(rich).toHaveText('Start');
    let text = 'Start';
    for (const full of [false,true]) {
      if (full) {
        await button('Page layout').click();
        await page.getByText('Full width', {exact:true}).click();
        await expect(page.locator('.mm-wysiwyg__page')).toHaveClass(/is-full/);
      }
      for (let i = 0; i < (process.env.MELANI_STRESS ? 100 : 3); i++) {
        await button('Save').focus();
        const paper = (await page.locator('.mm-wysiwyg__page').boundingBox())!;
        await page.mouse.click(paper.x + paper.width / 2, paper.y + 300);
        await page.keyboard.type('a');
        text += 'a';
        await expect(rich).toHaveText(text);
      }
      await button('Save').click();
      await expect.poll(async () => (await readFile(path,'utf8')).trim()).toBe(text);
    }
  } finally {
    await app.close();
    await rm(root, {recursive:true, force:true});
  }
});

test('OpenAI setup checks the signed-in Codex account without exposing CLI output', async () => {
  test.skip(process.platform === 'win32', 'POSIX CLI fixture');
  const root = await mkdtemp(join(tmpdir(), 'mm-signin-'));
  await writeFile(join(root,'codex'), `#!/bin/sh
case "$*" in
  "login") touch "$PROFILE_FIXTURE";;
  "login status")
    if test -e "$PROFILE_FIXTURE"; then echo "Logged in using ChatGPT" >&2
    else echo "Logged in using an API key: hidden-fixture" >&2; fi;;
  *) exit 1;;
esac`, {mode:0o755});
  const app = await _electron.launch({
    args:['--user-data-dir='+join(root,'profile'), resolve('dist/electron/UnPackaged')],
    env:{...process.env, PATH:root+':'+process.env.PATH, PROFILE_FIXTURE:join(root,'signed-in')},
  });
  try {
    const page = await app.firstWindow();
    const button = (name:string) => page.getByRole('button',{name,exact:true});
    await button('Continue').click();
    await page.getByText('Enable AI assistants',{exact:true}).click();
    await page.getByRole('checkbox',{name:'OpenAI API'}).click();
    await button('Continue').click();
    await button('Add').first().click();
    await page.getByLabel('OpenAI connection').click();
    await page.getByRole('option',{name:'Sign in with ChatGPT'}).click();
    await expect(page.locator('input[type=password]')).toHaveCount(0);
    await button('Test connection').click();
    await expect(page.getByText(/Codex is using an API key/)).toBeVisible();
    await expect(page.locator('body')).not.toContainText('hidden-fixture');
    await button('Sign in with ChatGPT').click();
    await expect(page.getByText(/Signed in with ChatGPT through Codex/)).toBeVisible();
    await button('Save').click();
    await expect(page.getByText('ChatGPT via Codex',{exact:true})).toBeVisible();
  } finally {
    await app.close();
    await rm(root,{recursive:true,force:true});
  }
});
