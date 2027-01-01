import { expect, test, type Page } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';

test('a missing local model does not initiate a download during inference', async ({ page }) => {
  const remote: string[] = [];
  await page.route('https://**/*', async (route) => {
    remote.push(route.request().url());
    await route.abort();
  });
  await page.goto('/');
  const script = (await readdir('dist/spa/assets')).find((f) => /^inference\.worker-.*\.js$/.test(f));
  expect(script).toBeTruthy();
  const error = await page.evaluate(
    (url) =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker(url, { type: 'module' });
        worker.onerror = (e) => reject(Error(e.message));
        worker.onmessage = ({ data }) => {
          if (data.status) return;
          worker.terminate();
          resolve(data.error);
        };
        worker.postMessage({ model: 'onnx-community/whisper-tiny', input: new Float32Array(100) });
      }),
    '/assets/' + script,
  );
  expect(remote).toEqual([]);
  expect(error).toContain('Model missing');
});

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
async function openTransfer(page: Page) {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  await expect(button(page, 'Import file')).toBeVisible();
  await page.keyboard.press('F1');
  await page.getByLabel('Find a command').fill('Capture and share');
  await page.getByLabel('Find a command').press('Enter');
  await page.getByRole('tab', { name: 'Local transfer' }).click();
}
// Set MELANI_LIVE_RTC=1 on a network that permits direct peer connections.
const live = process.env.MELANI_LIVE_RTC === '1';
test(
  'local transfer exchanges a file via ' + (live ? 'WebRTC' : 'a browser test channel'),
  async ({ page, browser, baseURL }) => {
    const recipient = live ? await browser.newPage({ baseURL: baseURL! }) : await page.context().newPage();
    try {
      if (!live)
        await page.context().addInitScript(() => {
          class Channel extends BroadcastChannel {
            label = 'melani';
            bufferedAmount = 0;
            onopen?: () => void;
            send(value: unknown) {
              this.postMessage(value);
            }
          }
          class Peer {
            iceGatheringState = 'complete';
            channel = new Channel('transfer-test');
            localDescription?: RTCSessionDescriptionInit;
            ondatachannel?: (e: { channel: Channel }) => void;
            answering = false;
            createDataChannel() {
              return this.channel;
            }
            async setRemoteDescription({ type }: RTCSessionDescriptionInit) {
              this.answering = type === 'offer';
              if (this.answering) this.ondatachannel?.({ channel: this.channel });
              this.channel.onopen?.();
            }
            async setLocalDescription() {
              this.localDescription = { type: this.answering ? 'answer' : 'offer', sdp: 'm=application' };
            }
            close() {
              this.channel.close();
            }
          }
          Object.defineProperty(window, 'RTCPeerConnection', { value: Peer });
        });
      await Promise.all([openTransfer(page), openTransfer(recipient)]);
      await button(page, 'Create offer').click();
      const exchange = async (from: Page, to: Page) => {
        await to.getByLabel('Paste the other device’s code').fill(await from.getByLabel('Your code').inputValue());
      };
      await exchange(page, recipient);
      await button(recipient, 'Answer offer').click();
      await exchange(recipient, page);
      await button(page, 'Accept answer').click();
      const data = Buffer.from('A direct transfer\n'.repeat(5000));
      await page
        .locator('input[type=file]:visible')
        .setInputFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: data });
      await button(page, 'Send file').click();
      const pending = recipient.waitForEvent('download');
      await button(recipient, 'Download draft.md').click();
      expect((await readFile(await (await pending).path())).equals(data)).toBeTruthy();
    } finally {
      await recipient.close();
    }
  },
);

test('file commands create independent drafts, text downloads and filtered page views', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Continue').click();
  await button(page, 'Start writing').click();
  await expect(button(page, 'Import file')).toBeVisible();
  async function run(label: string) {
    await page.keyboard.press('F1');
    const input = page.getByLabel('Find a command');
    await input.fill(label);
    await input.press('Enter');
  }
  await run('Manage extensions');
  const pack = {
    format: 'melani-commands-1',
    id: 'files',
    name: 'Files',
    commands: [
      { id: 'import', label: 'Load transcript', input: 'file', template: '# {{name}}\n\n{{document}}' },
      { id: 'export', label: 'Save transcript', output: 'export', extension: 'md', template: '{{document}}' },
      { id: 'inventory', label: 'Page inventory', output: 'workspace', template: 'Page heading {{outline}}' },
    ],
  };
  await page
    .locator('input[type=file][accept=".json"]')
    .setInputFiles({ name: 'files.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack)) });
  for (const label of [
    'Read a chosen file',
    'Read name',
    'Read document',
    'Prepare download',
    'Read workspace pages',
    'Read outline',
  ]) {
    await page.getByText(label, { exact: true }).click();
  }
  await button(page, 'Install commands').click();
  await button(page, 'Close extensions').click();
  await expect(button(page, 'Close extensions')).toBeHidden();
  const picker = page.waitForEvent('filechooser');
  await run('Load transcript');
  await (await picker).setFiles({ name: 'Story.txt', mimeType: 'text/plain', buffer: Buffer.from('Chapter one') });
  await expect(page.locator('.ProseMirror:visible')).toContainText('Chapter one');
  await run('Save transcript');
  const downloading = page.waitForEvent('download');
  await button(page, 'Download file').click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('export.md');
  expect(await readFile(await file.path(), 'utf8')).toContain('Chapter one');
  await page.keyboard.press('Escape');
  await expect(button(page, 'Download file')).toBeHidden();
  await run('Page inventory');
  await expect(page.getByText(/Page heading .*Story.txt/)).toBeVisible();
  await page.getByLabel('Filter by filename').fill('no-such-page');
  await expect(page.getByText(/Page heading .*Story.txt/)).toHaveCount(0);
});

// Opt in only on a host with bandwidth and disk space for public model weights.
if (process.env.MELANI_LIVE_MODEL) {
  test('download and reload a real model without networking', async ({ page }) => {
    test.setTimeout(300000);
    const name = process.env.MELANI_LIVE_MODEL!;
    expect(['whisper-tiny', 'Qwen2.5-0.5B-Instruct', 'Qwen2.5-1.5B-Instruct']).toContain(name);
    const script = (await readdir('dist/spa/assets')).find((f) => /^inference\.worker-.*\.js$/.test(f));
    expect(script).toBeTruthy();
    await page.goto('/');
    const run = (install: boolean) =>
      page.evaluate(
        ({ name, script, install }) =>
          new Promise<string>((resolve, reject) => {
            const worker = new Worker('/assets/' + script, { type: 'module' });
            worker.onerror = (e) => reject(Error(e.message));
            worker.onmessage = ({ data }) => {
              if (data.status) return;
              worker.terminate();
              if (data.error) reject(Error(data.error));
              else resolve(data.text ?? '');
            };
            worker.postMessage({
              model: 'onnx-community/' + name,
              input: install ? undefined : name === 'whisper-tiny' ? new Float32Array(16000) : 'Say hello in one word.',
            });
          }),
        { name, script, install },
      );
    await button(page, 'Continue').click();
    await button(page, 'Start writing').click();
    await button(page, 'Browser library').last().click();
    await button(page, 'Enable offline use').click();
    await expect(page.getByText('Ready offline')).toBeVisible({timeout:30000});
    await run(true);
    await page.context().setOffline(true);
    await page.reload();
    const answer = await run(false);
    if (name !== 'whisper-tiny') expect(answer.trim()).toBeTruthy();
  });
}
