import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { unzipSync, strFromU8 } from 'fflate';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function action(page: Page, name: string) {
  const direct = button(page, name);
  if (await direct.count()) await direct.click();
  else {
    await page.getByRole('toolbar').getByLabel('More', { exact: true }).first().click();
    await page.locator('.mm-overlay-menu').getByText(name, { exact: true }).click();
  }
}
async function exportDeck(page: Page, includeNotes = false) {
  await button(page, 'Export slides').click();
  const checkbox = page.getByRole('checkbox', { name: 'Include speaker notes' });
  await expect(checkbox).not.toBeChecked();
  if (includeNotes) await checkbox.click();
  await expect(page.getByText(includeNotes ? 'Slides and speaker notes' : 'Slides only', { exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.locator('.mm-overlay-menu').getByText('PowerPoint (.pptx)', { exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.pptx$/);
  return readFile(await file.path());
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
});

test('presentation mode navigates and round trips selected speaker notes and embedded images', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  const md = '# Μελάνι\n\n- First point\n\n<!-- notes -->\n\nPrivate cue\n\n---\n\n# End';
  await editor.fill(md);
  await button(page, 'Next slide').click();
  const images = page.waitForEvent('filechooser');
  await button(page, 'Insert slide image').click();
  await (await images).setFiles('scripts/melani-192.png');
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
  await button(page, 'Previous slide').click();
  await expect(page.getByLabel('Slide preview')).toContainText('Μελάνι');
  await button(page, 'Present').click();
  await expect(page.getByRole('dialog')).not.toContainText('Private cue');
  await button(page, 'Show notes').click();
  await expect(page.getByRole('dialog')).toContainText('Private cue');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Slide preview')).toContainText('End');
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
  await button(page, 'Edit').click();
  const publicFiles = unzipSync(await exportDeck(page));
  expect(strFromU8(publicFiles['ppt/notesSlides/notesSlide1.xml']!)).not.toContain('Private cue');
  const deck = await exportDeck(page, true);
  await button(page, 'Close presentation').click();
  const picker = page.waitForEvent('filechooser');
  await action(page, 'Import file…');
  await (await picker).setFiles({ name: 'Deck.pptx', mimeType: 'application/octet-stream', buffer: deck });
  const preview = page.getByLabel('Markdown preview');
  await expect(preview).toContainText('# Μελάνι');
  await expect(preview).toContainText('Private cue');
  await expect(preview).toContainText('# End');
  await expect(preview).toContainText('data:image/png;base64,');
  await button(page, 'Create Markdown copy').click();
  await button(page, 'Save').click();
  await expect(page.getByRole('banner')).toContainText('Deck.md');
  await action(page, 'Presentation');
  await expect(page.getByRole('dialog')).toContainText('1 / 2');
});

test('mobile slide controls add a slide and edit a note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.mm-bottombar')).toBeVisible();
  await action(page, 'New presentation');
  await button(page, 'Add slide').click();
  await expect(page.getByRole('dialog')).toContainText('3 / 3');
  await button(page, 'Add speaker notes').click();
  const editor = page.getByLabel('Presentation Markdown');
  await expect(editor).toHaveValue(/<!-- notes -->/);
  await page.keyboard.insertText('Rehearse');
  await button(page, 'Preview').click();
  await expect(page.getByRole('dialog').getByText('Rehearse', { exact: true })).toBeVisible();
});

test('slide export fits compact screens and never remembers a private export', async ({ page }) => {
  await action(page, 'New presentation');
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await button(page, 'Export slides').click();
    const menu = page.locator('.mm-overlay-menu');
    const notes = menu.getByRole('checkbox', { name: 'Include speaker notes' });
    await expect(notes).not.toBeChecked();
    await notes.click();
    await expect(menu.getByText('Slides and speaker notes')).toBeVisible();
    expect(await menu.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
});

test('heading preview creates an independent deck and keeps private headings out of exports', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  const md = '# Coast\n\n## Harbour\n\n### Tides\n\nIncoming\n\n<!-- notes -->\n\n## Private cue';
  await editor.fill(md);
  await button(page, 'Split by heading').click();
  const menu = page.locator('.q-menu[aria-label="Split by heading"]');
  await expect(menu.locator('li')).toHaveText(['Coast', 'Harbour']);
  await menu.getByText('Headings 1–2').click();
  await page.getByRole('option', { name: 'Headings 1–3' }).click();
  await expect(menu.locator('li')).toHaveText(['Coast', 'Harbour', 'Tides']);
  await button(page, 'Cancel').click();
  await expect(editor).toHaveValue(md);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(button(page, 'Edit')).toBeVisible();
  await button(page, 'Split by heading').click();
  await button(page, 'Create deck copy').click();
  await expect(page.getByText('1 / 2', { exact: true })).toBeVisible();
  await button(page, 'Next slide').click();
  await expect(page.getByLabel('Slide preview')).toContainText('Harbour');
  const files = unzipSync(await exportDeck(page));
  expect(strFromU8(files['ppt/slides/slide2.xml']!)).toContain('Incoming');
  expect(Object.values(files).some(bytes => strFromU8(bytes).includes('Private cue'))).toBe(false);
  await button(page, 'Close presentation').click();
  await page.setViewportSize({ width: 1440, height: 950 });
  const tabs = page.getByRole('banner').getByRole('group', { name: 'Open documents' }).locator('button[aria-pressed]');
  await expect(tabs).toHaveCount(2);
  await expect(tabs.last()).toHaveAttribute('aria-pressed', 'true');
  await tabs.first().click();
  await expect(tabs.first()).toHaveAttribute('aria-pressed', 'true');
  await action(page, 'Presentation');
  await expect(editor).toHaveValue(md);
});

test('slide thumbnails move notes and timed audience view shows only slide content', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  await editor.fill('# One\n\n<!-- notes -->\n\nPrivate detail\n\n---\n\n# Two');
  await button(page, 'Slide 1: One').dragTo(button(page, 'Slide 2: Two'));
  await expect(editor).toHaveValue(/^# Two[\s\S]+# One[\s\S]+Private detail/);
  await button(page, 'Present').click();
  await button(page, 'Presentation timer').click();
  await page.getByText('Pause timer').click();
  const popup = page.waitForEvent('popup');
  await button(page, 'Open audience window').click();
  const audience = await popup;
  await expect(audience.locator('h1')).toHaveText('One');
  await button(page, 'Show notes').click();
  await expect(page.getByRole('dialog').getByText('Private detail', { exact: true })).toBeVisible();
  await expect(audience.locator('body')).not.toContainText('Private detail');
  await button(page, 'Previous slide').click();
  await expect(audience.locator('h1')).toHaveText('Two');
  await button(page, 'Edit').click();
  await expect.poll(() => audience.isClosed()).toBe(true);
});

test('chart template and slide design round trip through PowerPoint', async ({ page }) => {
  await action(page, 'New presentation');
  await button(page, 'Slide design').click();
  await page.getByText('Add from template', { exact: true }).click();
  await page.getByText('Comparison', { exact: true }).click();
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
  await button(page, 'Slide design').click();
  await page.locator('.mm-overlay-menu .q-select').first().click();
  await page.getByRole('option', { name: 'Midnight' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Presentation Markdown')).toHaveValue(/design: Midnight/);
  const deck = await exportDeck(page);
  const files=Object.keys(unzipSync(deck));
  expect(files.some(name=>name.endsWith('.xlsx'))).toBe(true);
  expect(files.some(name=>name.startsWith('ppt/charts/chart'))).toBe(true);
  await button(page, 'Close presentation').click();
  const picker = page.waitForEvent('filechooser');
  await action(page, 'Import file…');
  await (await picker).setFiles({ name: 'Chart.pptx', mimeType: 'application/octet-stream', buffer: deck });
  const preview = page.getByLabel('Markdown preview');
  await expect(preview).toContainText('design: Midnight');
  await expect(preview).toContainText('~~~bars');
  await expect(preview).toContainText('March: 48');
});

test('creating a reusable slide template leaves notes and other slides behind', async ({ page }) => {
  await action(page, 'New presentation');
  const editor = page.getByLabel('Presentation Markdown');
  await editor.fill('# One\n\nPublic\n\n<!-- notes -->\n\nPrivate detail\n\n---\n\n# Two');
  await button(page, 'Slide design').click();
  await page.getByText('Create slide template copy').click();
  await expect(editor).toHaveValue('# One\n\nPublic');
  await expect(page.getByRole('dialog')).toContainText('One.template.md');
});

test('compact design menu adds a process slide and reorders without dragging', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.locator('.mm-bottombar')).toBeVisible();
  await action(page, 'New presentation');
  await button(page, 'Slide design').click();
  await page.getByText('Add from template', { exact: true }).click();
  await page.getByText('Process', { exact: true }).click();
  await expect(page.getByLabel('Presentation Markdown')).toHaveValue(/~~~flow/);
  await button(page, 'Slide design').click();
  await page.getByText('Move slide earlier', { exact: true }).click();
  await expect(page.getByLabel('Presentation Markdown')).toHaveValue(/~~~flow[\s\S]+# Next slide/);
  await button(page, 'Preview').click();
  await expect(page.getByLabel('Slide preview').locator('img')).toBeVisible();
});

test('chart editor writes Markdown and video captures only the slide stage',async({page,browserName})=>{
  test.skip(browserName!=='chromium');
  await action(page,'New presentation');
  await page.getByLabel('Presentation Markdown').fill('# Public\n\n<!-- notes -->\n\nPrivate cue');
  await button(page,'Slide design').click();
  await page.getByText('Chart editor',{exact:true}).click();
  await page.getByLabel('One row per line').fill('Q1: 20\nQ2: 40');
  await button(page,'Apply chart').click();
  await page.keyboard.press('Escape');
  await expect(page.getByLabel('Presentation Markdown')).toHaveValue(/~~~bars[\s\S]+<!-- notes -->/);
  await button(page,'Present').click();
  await button(page,'Record slides').click();
  await expect(page.locator('.record-stage')).not.toContainText('Private cue');
  await page.waitForFunction(()=>document.querySelector('.record-stage img') instanceof HTMLImageElement);
  await expect(page.locator('.record-stage')).toHaveAttribute('data-ready','true',{timeout:12000});
  const download=page.waitForEvent('download');
  await button(page,'Save recording').click();
  const bytes=await readFile(await (await download).path());
  expect(bytes.subarray(0,4).toString('hex')).toBe('1a45dfa3');
  expect(bytes.length).toBeGreaterThan(1000);
});

test('narrated slides request audio explicitly and stop the microphone after recording',async({page})=>{
  await page.evaluate(()=>{
    const context=new AudioContext();
    const dest=context.createMediaStreamDestination();
    const silence=context.createConstantSource();silence.offset.value=0;silence.connect(dest);silence.start();
    const stream=dest.stream;
    Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async(options:MediaStreamConstraints)=>{
      if(options.audio!==true || options.video!==false)throw Error('Unexpected capture');
      document.body.dataset.mic='on';
      await context.resume();
      const track=stream.getAudioTracks()[0]!;
      const stop=track.stop.bind(track);
      track.stop=()=>{stop();document.body.dataset.mic=track.readyState;};
      return stream;
    }});
  });
  await action(page,'New presentation');
  await button(page,'Slide design').click();
  await page.getByLabel('Object animation').click();
  await page.getByRole('option',{name:'Fade in sequence'}).click();
  await page.getByText('Include microphone when recording').click();
  await page.keyboard.press('Escape');
  await button(page,'Present').click();
  await expect(page.getByLabel('Slide preview').locator('h1')).toHaveAttribute('data-motion','Fade');
  await expect(page.getByLabel('Slide preview').locator('h1')).toHaveCSS('animation-name','deck-appear');
  await expect(page.locator('body')).not.toHaveAttribute('data-mic','on');
  await button(page,'Record with microphone').click();
  await expect(page.locator('.record-stage')).toHaveAttribute('data-ready','true',{timeout:12000});
  await button(page,'Save recording').click();
  await expect(page.locator('body')).toHaveAttribute('data-mic','ended');
});

test('embedded slide audio reaches WebM without microphone permission',async({page,browserName})=>{
  test.skip(browserName!=='chromium');
  const wav=Buffer.alloc(16044);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(16000,40);
  await action(page,'New presentation');
  await button(page,'Slide design').click();
  await page.locator('input[type=file][accept*="audio/mpeg"]').setInputFiles({name:'silent.wav',mimeType:'audio/wav',buffer:wav});
  await expect(button(page,'Remove audio')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(page,'Present').click();
  await button(page,'Record slides').click();
  await expect(page.locator('.record-stage')).toHaveAttribute('data-ready','true',{timeout:12000});
  const download=page.waitForEvent('download');
  await button(page,'Save recording').click();
  const bytes=await readFile(await (await download).path());
  expect(bytes.includes(Buffer.from('A_OPUS'))).toBe(true);
});

test('embedded WebM survives a PowerPoint round trip and reaches the recording canvas',async({page})=>{
  const clip=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=160;canvas.height=90;
    const ctx=canvas.getContext('2d')!;
    const stream=canvas.captureStream(12);
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm'});
    const chunks:Blob[]=[];
    recorder.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise<void>(resolve=>recorder.onstop=()=>resolve());
    recorder.start();
    for(let i=0;i<8;i++){
      ctx.fillStyle='#00ff00';ctx.fillRect(0,0,160,90);
      ctx.fillStyle='red';ctx.fillRect(i,0,2,2);
      await new Promise(r=>setTimeout(r,90));
    }
    recorder.stop();await done;
    stream.getTracks().forEach(t=>t.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  await action(page,'New presentation');
  await button(page,'Slide design').click();
  await page.locator('input[type=file][accept*="video/mp4"]').setInputFiles({name:'clip.webm',mimeType:'video/webm',buffer:Buffer.from(clip)});
  await expect(button(page,'Remove video')).toBeVisible();
  await page.keyboard.press('Escape');
  const deck=await exportDeck(page);
  await button(page,'Present').click();
  const movie=page.getByLabel('Slide preview').locator('video');
  await movie.evaluate(async(v:HTMLVideoElement)=>{v.loop=true;await v.play()});
  await button(page,'Record slides').click();
  await expect(page.locator('.record-stage')).toHaveAttribute('data-ready','true',{timeout:12000});
  const download=page.waitForEvent('download');
  await button(page,'Save recording').click();
  const output=await readFile(await (await download).path());
  const green=await page.evaluate(async(data)=>{
    const movie=document.createElement('video');
    movie.muted=true;
    movie.src='data:video/webm;base64,'+data;
    await movie.play();
    const c=document.createElement('canvas');
    const ctx=c.getContext('2d')!;
    ctx.drawImage(movie,0,0,c.width,c.height);
    const px=ctx.getImageData(0,0,c.width,c.height).data;
    return px.some((x,i)=>i%4===1&&x>200&&px[i-1]!<50&&px[i+1]!<50);
  },output.toString('base64'));
  expect(green).toBe(true);
  await button(page,'Edit').click();
  await button(page,'Close presentation').click();
  const picker=page.waitForEvent('filechooser');
  await action(page,'Import file…');
  await (await picker).setFiles({name:'Video.pptx',mimeType:'application/octet-stream',buffer:deck});
  await expect(page.getByLabel('Markdown preview')).toContainText('data:video/webm;base64,'+Buffer.from(clip).toString('base64'));
});
