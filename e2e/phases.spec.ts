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
  // Linux WebKit can advertise a Mac user agent. Use the modifier the palette shows.
  const save = page.getByRole('option', { name: /^Save in browser/ });
  await expect(save).toContainText(/⌘S|Ctrl\+S/);
  const shortcut = (await save.innerText()).includes('⌘') ? 'Meta+Shift+J' : 'Control+Shift+J';
  await button(page,'Customise shortcuts').click();
  await page.getByLabel('Find a command').fill('Workspace');
  await page.getByLabel('Find a command').press('Enter');
  await expect(page.getByText('Press a shortcut now')).toBeVisible();
  await page.keyboard.press(shortcut);
  await expect(page.getByText('Shortcut saved')).toBeVisible();
  await button(page,'Close commands').click();
  await expect(page.getByLabel('Find a command')).toHaveCount(0);
  await page.keyboard.press(shortcut);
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

test('local math, diagram and dictionary', async ({page}) => {
  await start(page,'speling $x^2$\n\n```mermaid\ngraph TD\nA-->B\n```');
  await expect(page.locator('.mm-rendered .katex')).toBeVisible();
  await expect(page.getByAltText('Mermaid diagram')).toBeVisible();
  await command(page,'Writing tools');
  await page.getByText('Spelling · Automatic').click();
  await button(page,'Add to dictionary').click();
  await expect(page.getByText(/Spelling check finished/)).toBeVisible();
});

test('opening a review retains the original tab and imported discussion', async ({page}) => {
  await start(page);
  await command(page,'Review');
  await page.getByRole('tab',{name:'Exchange'}).click();
  const pkg = {format:'melani-review-1',content:'Edited',baseline:'Initial',threads:[
    {start:0,exact:'Edited',prefix:'',suffix:'',resolved:false,messages:['Check wording','Agreed']}
  ]};
  await page.getByLabel('Review package',{exact:true}).setInputFiles({name:'draft.review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
  await button(page,'Open as new draft').click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('Edited');
  await page.getByRole('tab',{name:'Comments'}).click();
  await expect(page.getByText('Check wording')).toBeVisible();
  await button(page,'Resolve').click();
  await expect(button(page,'Reopen')).toBeVisible();
  await page.getByText('Chapter.md',{exact:true}).first().click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('First paragraph');
});

test('local extension commands create a separate draft and can be disabled',async ({page}) => {
  await start(page,'# Introduction\n\n- [ ] Visit the harbour');
  await command(page,'Manage extensions');
  await page.locator('input[type=file][accept=".json"]').setInputFiles('src/assets/writing.json');
  await button(page,'Install commands').click();
  await expect(page.getByLabel('Enable Writing')).toBeVisible();
  await button(page,'Close extensions').click();
  await expect(button(page,'Close extensions')).toBeHidden();
  await command(page,'Revision brief');
  await expect(page.locator('.ProseMirror:visible')).toContainText('Revision brief for Chapter.md');
  await page.getByText('Chapter.md',{exact:true}).first().click();
  await expect(page.locator('.ProseMirror:visible')).not.toContainText('Revision brief');
  await command(page,'Manage extensions');
  await page.getByLabel('Enable Writing').click();
  await button(page,'Close extensions').click();
  await expect(button(page,'Close extensions')).toBeHidden();
  await page.keyboard.press('F1');
  await page.getByLabel('Find a command').fill('Revision brief');
  await expect(page.getByText('No matching commands')).toBeVisible();
});

test('palette announces the active option and releases Tab during shortcut recording', async ({page}) => {
  await start(page);
  await page.keyboard.press('F1');
  const input = page.getByRole('combobox',{name:'Find a command'});
  await expect(input).toHaveAttribute('aria-activedescendant','mm-command-0');
  await input.press('ArrowDown');
  await expect(page.getByRole('option',{selected:true})).toHaveAttribute('id','mm-command-1');
  await button(page,'Customise shortcuts').click();
  await input.fill('Workspace');
  await input.press('Enter');
  await expect(page.getByText('Press a shortcut now')).toBeVisible();
  await input.press('Tab');
  await expect(page.getByText('Press a shortcut now')).toHaveCount(0);
  await expect(input).not.toBeFocused();
});

test('large reviews expose later changes and return to the previous group', async ({page}) => {
  await start(page);
  await command(page,'Review');
  await page.getByRole('tab',{name:'Exchange'}).click();
  const baseline = Array.from({length:101},(_,i) => 'A stable and distinctive sentence '+i+' stays the same. Red.').join('\n\n');
  const pkg = {format:'melani-review-1',content:baseline.replaceAll('Red','Blue'),baseline,threads:[]};
  await page.getByLabel('Review package',{exact:true}).setInputFiles({name:'chapter.review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pkg))});
  await button(page,'Open as new draft').click();
  await button(page,'Next changes').click();
  await expect(page.getByRole('group',{name:'Change 101 of 101'})).toBeVisible();
  await button(page,'Accept').click();
  await expect(page.getByRole('group',{name:'Change 1 of 100'})).toBeVisible();
});

test('mixed language spelling uses local Greek suggestions',async ({page}) => {
  await start(page,'Hello καλημερα');
  await command(page,'Writing tools');
  await page.getByText('Spelling · Automatic').click();
  await button(page,'καλημέρα').click();
  await expect(page.locator('.ProseMirror')).toContainText('Hello καλημέρα');
});

test('Word embeds typeset formulas and diagrams without changing Markdown',async ({page}) => {
  await start(page,'Energy $x^2$\n\n```mermaid\ngraph LR\nA-->B\n```');
  const ready = page.waitForEvent('download');
  await button(page,'Export…').click();
  await page.getByRole('menuitem',{name:'Word document (.docx)'}).click();
  const doc = unzipSync(await readFile(await (await ready).path()));
  expect(Object.keys(doc).filter(f => f.startsWith('word/media/') && f.endsWith('.png'))).toHaveLength(2);
  await expect(page.locator('.ProseMirror')).toContainText('$x^2$');
});

test('encrypted copy reopens outside the regular document list',async({page})=>{
  await start(page,'Private test content');
  await command(page,'Encrypted workspace');
  await button(page,'Copy active document').click();
  await page.getByLabel('Workspace password').fill('temporary test password');
  await page.getByLabel('Confirm password').fill('temporary test password');
  const download=page.waitForEvent('download');
  await button(page,'Save encrypted copy').click();
  const bytes=await readFile(await (await download).path());
  expect(bytes.includes('Private test content')).toBe(false);
  await button(page,'Lock workspace').click();
  await button(page,'Discard and lock').click();
  await expect(page.getByLabel('Private Markdown')).toHaveCount(0);
  await command(page,'Encrypted workspace');
  await page.getByLabel('Workspace password').fill('temporary test password');
  await page.locator('input[accept=".melani"]').setInputFiles({name:'test.melani',mimeType:'application/octet-stream',buffer:bytes});
  await expect(page.getByLabel('Private Markdown')).toHaveValue('Private test content');
});

test('transform extensions run locally and leave the original unchanged',async({page})=>{
  await start(page,'pears\napples\npears');
  await command(page,'Manage extensions');
  const pack={format:'melani-commands-1',id:'test',name:'Fruit',commands:[
    {id:'order',label:'Order fruit',template:'{{document}}',steps:['unique-lines','sort-lines','uppercase']}]};
  await page.locator('input[type=file][accept=".json"]').setInputFiles({name:'fruit.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});
  await button(page,'Install commands').click();
  await expect(page.getByLabel('Enable Fruit')).toBeVisible();
  await button(page,'Close extensions').click();
  await expect(button(page,'Close extensions')).toBeHidden();
  await command(page,'Order fruit');
  await expect(page.locator('.ProseMirror:visible')).toContainText('APPLES');
  await page.getByText('Chapter.md',{exact:true}).first().click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('pears');
});

test('local backup includes open drafts and is downloadable',async({page})=>{
  await start(page,'Backup example');
  await command(page,'Settings');
  await page.getByText('Setup & reset',{exact:true}).first().click();
  await page.getByText('Local backups and preferences',{exact:true}).click();
  await button(page,'Back up now').click();
  await expect(page.getByText('Local backup saved.')).toBeVisible();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:/^Download backup /}).first().click();
  const files=unzipSync(await readFile(await (await download).path()));
  expect(Object.entries(files).some(([name,data])=>name.startsWith('drafts/')&&strFromU8(data)==='Backup example')).toBe(true);
});

test('grammar suggestions are explicit and replace only the selected issue',async({page})=>{
  await start(page,'One eror here');
  let checks=0;
  await page.route('http://127.0.0.1:8081/v2/check',route=>{
    checks++;
    return route.fulfill({json:{matches:[{offset:4,length:4,message:'Spelling',replacements:[{value:'error'}]}]},
      headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await command(page,'Writing tools');
  await page.getByText('Grammar',{exact:true}).click();
  expect(checks).toBe(0);
  await button(page,'Check grammar').click();
  await button(page,'error').click();
  await expect(page.locator('.ProseMirror')).toContainText('One error here');
  expect(checks).toBe(1);
});

test('private rich edits survive a lock in encrypted history',async({page})=>{
  await start(page,'Ordinary');
  await command(page,'Encrypted workspace');
  await button(page,'New workspace').click();
  await page.getByLabel('Private Markdown').fill('# Private heading');
  await page.getByText('Rich editing',{exact:true}).click();
  const editor=page.locator('.mm-private-editor .ProseMirror');
  await expect(editor).toContainText('Private heading');
  await editor.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' edited');
  await page.getByLabel('Workspace password').fill('temporary test password');
  await page.getByLabel('Confirm password').fill('temporary test password');
  await button(page,'Enable encrypted history').click();
  await expect(page.getByText('Encrypted revision saved on this device.')).toBeVisible();
  await button(page,'Lock workspace').click();
  await expect(editor).toHaveCount(0);
  await expect(page.locator(".mm-private-editor")).toHaveCount(0);
  await expect(page.locator('.ProseMirror')).toHaveText('Ordinary');
  await command(page,'Encrypted workspace');
  await page.getByLabel('Workspace password').fill('temporary test password');
  await page.getByLabel('Local encrypted revision').click();
  await page.getByRole('option').first().click();
  await button(page,'Unlock revision').click();
  await expect(page.getByLabel('Private Markdown')).toHaveValue(/Private heading edited/);
});

test('WebAssembly commands require execution and document grants', async ({page})=>{
  await start(page,'item');
  await command(page,'Manage extensions');
  const pack=JSON.parse(await readFile('src/assets/plugin.json','utf8'));
  pack.commands[0].template='{{document}}';
  await page.locator('input[type=file][accept=".json"]').setInputFiles({name:'x.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});
  await expect(button(page,'Install commands')).toBeDisabled();
  await page.getByText('Run WebAssembly',{exact:true}).click();
  await page.getByText('Read document',{exact:true}).click();
  await button(page,'Install commands').click();
  await button(page,'Close extensions').click();
  await expect(button(page,'Close extensions')).toBeHidden();
  await command(page,'Exclaim');
  await expect(page.locator('.ProseMirror:visible')).toContainText('item!');
});

test('Greek interface persists without translating document content', async ({page})=>{
  await page.goto('/');
  await page.getByLabel('Language',{exact:true}).click();
  await page.getByRole('option',{name:'Ελληνικά'}).click();
  await button(page,'Συνέχεια').click();
  await button(page,'Έναρξη συγγραφής').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','el');
  await expect(page.getByRole('toolbar').getByRole('button',{name:'Νέο αρχείο',exact:true})).toBeVisible();
  await page.keyboard.press('F1');
  const search=page.getByLabel('Αναζήτηση εντολής');
  await search.fill('Νέο αρχείο');
  await search.press('Enter');
  const editor=page.locator('.ProseMirror:visible');
  await editor.click();
  await page.keyboard.type('Appearance');
  await expect(editor).toContainText('Appearance');
});

test('worksheet calculates and previews merged letters without editing the source',async({page})=>{
  await start(page,'Hello {{Name}}, total {{Total}}');
  await command(page,'Worksheet');
  await page.locator('input[type=file][accept*=".csv"]').setInputFiles({name:'data.csv',mimeType:'text/csv',buffer:Buffer.from('Name,Price,Total\nDana,12,=B2*2')});
  await expect(page.getByLabel('C2',{exact:true})).toHaveValue('24');
  await button(page,'Mail merge').click();
  await expect(page.getByText('Hello Dana, total 24',{exact:true})).toBeVisible();
  await button(page,'New merged draft').click();
  await expect(page.locator('.ProseMirror:visible')).toHaveText('Hello Dana, total 24');
});

test('German setup and worksheet controls preserve formula identifiers',async({page})=>{
  await page.goto('/');
  await page.getByLabel('Language',{exact:true}).click();
  await page.getByRole('option',{name:'Deutsch'}).click();
  await button(page,'Weiter').click();
  await button(page,'Schreiben beginnen').click();
  await expect(page.getByRole('main').getByRole('button',{name:'Neue Datei'})).toBeVisible();
  await page.keyboard.press('F1');
  const input=page.getByLabel('Befehl suchen');
  await input.fill('Arbeitsblatt');
  await input.press('Enter');
  await expect(page.getByLabel('Zellwert oder Formel')).toBeVisible();
  await page.getByLabel('A1',{exact:true}).fill('10');
  await page.getByLabel('B1',{exact:true}).fill('=A1*2');
  await page.getByLabel('C1',{exact:true}).click();
  await expect(page.getByLabel('B1',{exact:true})).toHaveValue('20');
});

test('Studio saves a project variable and the Home search finds it',async({page})=>{
 await start(page);
 await command(page,'Workspace');
 await page.getByRole('tab',{name:'Studio',exact:true}).click();
 await page.getByLabel('View',{exact:true}).click();
 await page.getByRole('option',{name:'Reusable text'}).click();
 await page.getByLabel('Title, token name or phrase to avoid').fill('projectcode');
 await page.getByLabel('Markdown or quotation').fill('Island');
 await button(page,'Save entry').click();
 await expect(button(page,'projectcode')).toBeVisible();
 await page.getByRole('tab',{name:'Home',exact:true}).click();
 await page.getByLabel('Search documents, sources, attachments and annotations').fill('projectcode');
 await expect(page.getByText('projectcode · Island')).toBeVisible();
});

test('handwriting saves an independent note without changing the draft',async({page})=>{
 await start(page,'Original');
 await command(page,'Capture and share');
 await page.getByRole('tab',{name:'Handwriting'}).click();
 const box=await page.getByLabel('Handwriting area').boundingBox();
 await page.mouse.move(box!.x+20,box!.y+20);
 await page.mouse.down();
 await page.mouse.move(box!.x+90,box!.y+40,{steps:5});
 await page.mouse.up();
 await button(page,'Save as quick note').click();
 await expect(page.getByText('Quick note saved')).toBeVisible();
 await button(page,'Close capture').click();
 await expect(page.locator('.ProseMirror')).toHaveText('Original');
});

test('extension replacements require preview approval and rules can be removed', async ({page})=>{
  await start(page,'First draft');
  await command(page,'Manage extensions');
  await page.getByText('Local automations',{exact:true}).click();
  await button(page,'Add rule').click();
  await button(page,'Delete rule').click();
  await expect(button(page,'Delete rule')).toHaveCount(0);
  const pack={format:'melani-commands-1',id:'revision',name:'Revision',commands:[
    {id:'revise',label:'Revise draft',template:'Final draft',output:'replace'}]};
  await page.locator('input[type=file][accept=".json"]').setInputFiles({name:'revision.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});
  await page.getByText('Propose replacement',{exact:true}).click();
  await button(page,'Install commands').click();
  await button(page,'Close extensions').click();
  await expect(button(page,'Close extensions')).toBeHidden();
  await command(page,'Revise draft');
  await expect(page.locator('.ProseMirror:visible')).toContainText('First draft');
  await button(page,'Replace document').click();
  await expect(page.locator('.ProseMirror:visible')).toContainText('Final draft');
});

test('keyboard users can move a scene on the corkboard and preserve the order',async({page})=>{
  await start(page);
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Studio',exact:true}).click();
  await page.getByLabel('View',{exact:true}).click();
  await page.getByRole('option',{name:'Corkboard'}).click();
  for(const title of ['Arrival','Departure']){
    await page.getByLabel('Title, token name or phrase to avoid').fill(title);
    await button(page,'Save entry').click();
    await expect(button(page,title)).toBeVisible();
    await expect(page.getByLabel('Title, token name or phrase to avoid')).toHaveValue('');
  }
  const move=button(page,'Move scene earlier · Departure');
  await expect(move).toBeEnabled();
  await move.press('Enter');
  await expect(button(page,'Move scene earlier · Arrival')).toBeEnabled();
  await expect(button(page,'Move scene earlier · Departure')).toBeDisabled();
  await page.getByRole('tab',{name:'Home',exact:true}).click();
  await page.getByRole('tab',{name:'Studio',exact:true}).click();
  await page.getByLabel('View',{exact:true}).click();
  await page.getByRole('option',{name:'Corkboard'}).click();
  await expect(button(page,'Move scene later · Arrival')).toBeDisabled();
  await expect(button(page,'Move scene earlier · Arrival')).toBeEnabled();
});

test('German capture controls use translated names for assistive technology',async({page})=>{
  await page.goto('/');
  await page.getByLabel('Language',{exact:true}).click();
  await page.getByRole('option',{name:'Deutsch'}).click();
  await button(page,'Weiter').click();
  await button(page,'Schreiben beginnen').click();
  await expect(page.getByRole('main').getByRole('button',{name:'Neue Datei'})).toBeVisible();
  await page.keyboard.press('F1');
  const input=page.getByLabel('Befehl suchen');
  await input.fill('Erfassen und teilen');
  await input.press('Enter');
  await page.getByRole('tab',{name:'Handschrift'}).click();
  await expect(page.getByLabel('Schreibfläche')).toBeVisible();
  await button(page,'Erfassung schließen').click();
});

test('portable archives keep history opt-in and include chosen extra files',async({page})=>{
  await start(page);
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Transfer',exact:true}).click();
  await button(page,'Select all visible documents').click();
  const exportZip=async()=>{
    const download=page.waitForEvent('download');
    await button(page,'Download project').click();
    return unzipSync(await readFile(await (await download).path()));
  };
  const plain=await exportZip();
  expect(JSON.parse(strFromU8(plain['melani.json']!)).details).toBeUndefined();
  await page.getByText('Include version history, review discussions and annotations',{exact:true}).click();
  await page.locator('.q-dialog input[type=file][multiple]').setInputFiles({name:'notes.csv',mimeType:'text/csv',buffer:Buffer.from('a,b')});
  const zip=await exportZip();
  expect(strFromU8(zip['Attachments/0-notes.csv']!)).toBe('a,b');
  expect(JSON.parse(strFromU8(zip['melani.json']!)).details['Documents/Chapter.md'].revisions.length).toBeGreaterThan(0);
});

test('worksheet moves between visible cells with Enter and vertical arrows',async({page})=>{
  await start(page);
  await command(page,'Worksheet');
  const at=(id:string)=>page.getByLabel(id,{exact:true});
  await at('A1').fill('10');
  await at('A1').press('Enter');
  await expect(at('A2')).toBeFocused();
  await at('A2').fill('=ROUND($A$1/3,1)');
  await at('A2').press('ArrowDown');
  await expect(at('A3')).toBeFocused();
  await expect(at('A2')).toHaveValue('3.3');
  await at('A3').press('Shift+Enter');
  await expect(at('A2')).toBeFocused();
  await at('A2').press('ArrowUp');
  await expect(at('A1')).toBeFocused();
});

test('book preview indexes selected terms and flags unresolved references',async({page})=>{
  await start(page,'# Journey\n\nShips in the harbour. [[Missing]]');
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Book',exact:true}).click();
  await page.getByText('Publication settings',{exact:true}).click();
  await page.getByLabel('Index terms · one per line').fill('harbour\ncity');
  await expect(page.getByText('Unmatched index terms · city')).toBeVisible();
  await page.getByText('Unresolved chapter links · 1').click();
  await expect(page.getByText('Chapter.md → Missing')).toBeVisible();
  await page.getByText('Combined preview').click();
  await expect(page.frameLocator('iframe[title="Combined manuscript"]').locator('body')).toContainText('harbour — 1');
});

test('book preview keeps author and running text when reusing a saved layout',async({page})=>{
  await start(page);
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Book',exact:true}).click();
  await page.getByText('Publication settings',{exact:true}).click();
  await page.getByLabel('Author',{exact:true}).fill('Private editor');
  await page.getByLabel('Running header').fill('Private heading');
  const apply=page.getByLabel('Apply print layout');
  await apply.click();
  await page.getByRole('option',{name:'Paperback'}).click();
  const ready=page.waitForEvent('download');
  await button(page,'Download print layout').click();
  const buffer=await readFile(await (await ready).path());
  expect(buffer.toString()).not.toContain('Private');
  await apply.click();
  await page.getByRole('option',{name:'Large print'}).click();
  await expect(page.getByLabel('Size (pt)',{exact:true})).toHaveValue('18');
  const picker=page.waitForEvent('filechooser');
  await button(page,'Load print layout').click();
  await (await picker).setFiles({name:'layout.yaml',mimeType:'text/yaml',buffer});
  await expect(page.getByLabel('Size (pt)',{exact:true})).toHaveValue('11');
  await expect(page.getByLabel('Author',{exact:true})).toHaveValue('Private editor');
  await expect(page.getByLabel('Running header')).toHaveValue('Private heading');
});

test('Studio checks prose and previews references without private abstracts', async ({page}) => {
  await start(page, 'Draft\n\n`Draft`');
  await command(page, 'Workspace');
  await page.getByRole('tab',{name:'Studio',exact:true}).click();
  const title = page.getByLabel('Title, token name or phrase to avoid');
  const body = page.getByLabel('Markdown or quotation');
  await title.fill('Island studies');
  await body.fill('Personal abstract');
  await button(page, 'Save entry').click();
  await expect(title).toHaveValue('');
  await title.fill('Second study');
  await button(page, 'Save entry').click();
  await expect(title).toHaveValue('');
  await page.getByText('Bibliography preview',{exact:true}).click();
  const preview = page.locator('.q-expansion-item').filter({hasText:'Bibliography preview'});
  await expect(preview).toContainText('Island studies');
  await expect(preview).not.toContainText('Personal abstract');
  await expect(preview).toContainText('Second study');
  await page.getByLabel('Sources to include').click();
  await page.getByRole('option',{name:'Island studies'}).click();
  await page.keyboard.press('Escape');
  await expect(preview).toContainText('Selected sources only');
  await expect(preview).not.toContainText('Second study');
  await page.getByLabel('View',{exact:true}).click();
  await page.getByRole('option',{name:'Style guide'}).click();
  await title.fill('Draft');
  await page.getByLabel('Preferred wording').fill('Manuscript');
  await button(page, 'Save entry').click();
  await page.getByText('Check project wording',{exact:true}).click();
  const report = page.locator('.q-expansion-item').filter({hasText:'Check project wording'});
  await expect(report).toContainText('Chapter.md (1)');
  await expect(report).toContainText('1 · Draft → Manuscript');
  await button(page, 'Preview changes').click();
  await expect(page.getByRole('checkbox',{name:'Prose only'})).toBeChecked();
  await expect(page.locator('.replace-panel ins')).toHaveText(['Manuscript']);
  await button(page, 'Apply to drafts').click();
  await expect(button(page, 'Undo replacements')).toBeVisible();
  await button(page, 'Close workspace').click();
  await expect(page.locator('.ProseMirror p')).toHaveText(['Manuscript','Draft']);
  await expect(page.locator('.q-dialog')).toHaveCount(0);
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Replace',exact:true}).click();
  await button(page,'Undo replacements').click();
  await button(page,'Close workspace').click();
  await expect(page.locator('.ProseMirror p')).toHaveText(['Draft','Draft']);
});

test('Studio inserts a multi-paragraph quotation with an editable credit', async ({page}) => {
  await start(page,'Chapter');
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Studio',exact:true}).click();
  const title = page.getByLabel('Title, token name or phrase to avoid');
  const body = page.getByLabel('Markdown or quotation');
  await title.fill('Tides');
  await body.fill('Private notes');
  await button(page,'Save entry').click();
  await expect(title).toHaveValue('');
  await page.getByLabel('Entry type',{exact:true}).click();
  await page.getByRole('option',{name:'Quotation'}).click();
  await title.fill('Excerpt');
  await button(page,'Choose a saved source').click();
  await page.getByLabel('Search sources').fill('tid');
  await page.locator('.q-menu').getByText('Tides',{exact:true}).click();
  await expect(page.getByLabel('Source, character or reference')).toHaveValue('Tides');
  await page.getByLabel('Page or section').fill('p. 14');
  await body.fill('First line\n\nSecond line');
  await button(page,'Save entry').click();
  const card = page.locator('.q-card').filter({has:button(page,'Excerpt')}).last();
  await expect(card).toContainText('Tides, p. 14');
  await card.getByRole('button',{name:'Insert',exact:true}).click();
  await expect(page.locator('.ProseMirror blockquote p')).toHaveText(['First line','Second line']);
  await expect(page.locator('.ProseMirror > p')).toHaveText(['Chapter','— Tides, p. 14']);
  await expect(page.locator('.ProseMirror')).not.toContainText('Private notes');
  await expect(page.locator('.q-dialog')).toHaveCount(0);
  await page.getByRole('button',{name:/^View:/}).click();
  await page.getByText('Source',{exact:true}).last().click();
  await expect(page.locator('.mm-overlay-menu')).toHaveCount(0);
  const lines = page.locator('.cm-line');
  await lines.first().click();
  await command(page,'Workspace');
  await page.getByRole('tab',{name:'Studio',exact:true}).click();
  await card.getByRole('button',{name:'Insert',exact:true}).click();
  await expect(lines.first()).toHaveText('Chapter');
  await expect(lines.filter({hasText:'> First line'})).toHaveCount(2);
  await expect(lines.filter({hasText:'— Tides, p. 14'})).toHaveCount(2);
});
