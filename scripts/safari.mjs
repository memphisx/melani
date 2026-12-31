// macOS only. Uses a disposable WebDriver session and the production SPA.
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { preview } from 'vite';
import { createServer } from 'node:net';
const socket = createServer();
await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
const { port } = socket.address();
await new Promise((resolve) => socket.close(resolve));
const server = await preview({
  configFile: false,
  build: { outDir: 'dist/spa' },
  preview: { host: '127.0.0.1', port: 9463, strictPort: true },
});
const driver = spawn('/usr/bin/safaridriver', ['-p', String(port)], { stdio: 'inherit' });
let session = '';
async function call(path, body, method = 'POST') {
  const response = await fetch('http://127.0.0.1:' + port + session + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const { value } = await response.json();
  if (!response.ok) throw Error(value.message);
  return value;
}
async function waitFor(script, args = []) {
  for (let i = 0; i < 50; i++) {
    if (await call('/execute/sync', { script, args })) return;
    await delay(200);
  }
  throw Error('Safari did not reach ' + (args[0] || 'editor'));
}
try {
  for (let i = 0; i < 30; i++) {
    try {
      await call('/status', undefined, 'GET');
      break;
    } catch {
      await delay(200);
    }
  }
  const { sessionId, capabilities } = await call('/session', {
    capabilities: { alwaysMatch: { browserName: 'safari' } },
  });
  session = '/session/' + sessionId;
  await call('/url', { url: server.resolvedUrls.local[0] });
  for (const name of ['Continue', 'Start writing', 'New file']) {
    await waitFor(
      `const b=[...document.querySelectorAll('button')].find(b=>b.offsetWidth &&
      (b.getAttribute('aria-label')===arguments[0] || b.innerText.trim().toLowerCase()===arguments[0].toLowerCase()));
      if(!b)return false;b.click();return true;`,
      [name],
    );
  }
  await waitFor("return !!document.querySelector('.ProseMirror[contenteditable=true]')");
  const key = 'element-6066-11e4-a52e-4f735466cecf';
  const el = await call('/element', { using: 'css selector', value: '.ProseMirror' });
  await call('/element/' + el[key] + '/value', { text: 'Draft 42' });
  await waitFor("return document.querySelector('.ProseMirror').textContent.includes('Draft 42')");
  console.log('Passed Safari', capabilities.browserVersion);
} finally {
  if (session) await call('', undefined, 'DELETE').catch(() => {});
  driver.kill();
  server.httpServer.close();
}
