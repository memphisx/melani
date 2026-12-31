import { app } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

let started = false;
export async function desktopUpdates(start: boolean) {
  if (
    !app.isPackaged ||
    !['win32', 'darwin'].includes(process.platform) ||
    !['arm64', 'x64'].includes(process.arch) ||
    !/^\d+\.\d+\.\d+$/.test(app.getVersion())
  )
    return false;
  const metadata = JSON.parse(await readFile(join(app.getAppPath(), 'package.json'), 'utf8'));
  if (metadata.melaniSigned !== true) return false;
  const config = await readFile(join(process.resourcesPath, 'app-update.yml'), 'utf8');
  // NSIS skips signature checks if electron-builder cannot determine the publisher.
  if (process.platform === 'win32' && !/^publisherName:\s*(?:-\s+)?(?!null\b|\[\]|''|"")[^\s]/m.test(config))
    return false;
  if (!start || started) return true;
  started = true;
  const { default: updater } = await import('electron-updater');
  const client = updater.autoUpdater;
  client.on('error', (error) => console.warn('Desktop update unavailable', error.message));
  client.setFeedURL({
    provider: 'generic',
    url: 'https://github.com/memphisx/melani/releases/latest/download/',
    channel: 'melani-' + process.arch,
    useMultipleRangeRequest: false,
  });
  client.allowPrerelease = false;
  client.allowDowngrade = false;
  client.disableDifferentialDownload = true;
  client.autoInstallOnAppQuit = true;
  await client.checkForUpdates();
  return true;
}
