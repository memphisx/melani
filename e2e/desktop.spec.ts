import { test, expect } from '@playwright/test';
import { _electron } from 'playwright';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
