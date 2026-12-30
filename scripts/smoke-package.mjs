// Start only the native package built on this runner. Never use a contributor's profile.
import { _electron, expect } from '@playwright/test';
import { mkdtemp, readFile, rm, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const suffix = process.arch === 'arm64' ? '-arm64' : '';
const relative = {
  darwin: 'mac'+suffix+'/Melani.app/Contents/MacOS/Melani',
  win32: 'win'+suffix+'-unpacked/Melani.exe',
  linux: 'linux'+suffix+'-unpacked/melani',
}[process.platform];
if (!relative) throw new Error('Unsupported package platform');
const executablePath = resolve('dist/electron/Packaged',relative);
await access(executablePath);
const root = await mkdtemp(join(tmpdir(),'melani-smoke-'));
const file = join(root,'Μελάνι.md');
const expected = JSON.parse(await readFile('package.json','utf8')).version;
let app;
try {
  await writeFile(file,'A first draft');
  app = await _electron.launch({executablePath,args:['--user-data-dir='+join(root,'profile')],timeout:30000});
  const actual = await app.evaluate(({app,dialog},file) => {
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[file]});
    dialog.showMessageBoxSync = () => 1;
    return {packaged:app.isPackaged,version:app.getVersion(),arch:process.arch};
  },file);
  expect(actual).toEqual({packaged:true,version:expected,arch:process.arch});
  const page = await app.firstWindow();
  page.setDefaultTimeout(12000);
  const button = name => page.getByRole('button',{name,exact:true});
  await button('Continue').click();
  await button('Continue').click();
  await button('Start writing').click();
  await button('Open file').click();
  const editor = page.locator('.ProseMirror');
  await expect(editor).toContainText('A first draft');
  await editor.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText('Νέο κείμενο');
  await button('Save').click();
  await expect.poll(() => readFile(file,'utf8')).toContain('Νέο κείμενο');
  console.log('Packaged application opened and saved a Unicode document.',actual);
} finally {
  await app?.close();
  await rm(root,{recursive:true,force:true,maxRetries:4});
}
