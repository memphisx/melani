import { expect, test, vi } from 'vitest';

const context = vi.hoisted(() => ({
  app: { isPackaged: true, getVersion: () => '1.2.3', getAppPath: () => '/app' },
  signed: false,
  config: '',
  updater: { on: vi.fn(), setFeedURL: vi.fn(), checkForUpdates: vi.fn() },
}));
vi.mock('electron', () => ({ app: context.app }));
vi.mock('node:fs/promises', () => ({
  readFile: async (file: string) =>
    file.endsWith('package.json') ? JSON.stringify({ melaniSigned: context.signed }) : context.config,
}));
vi.mock('../src-electron/node_modules/electron-updater/out/main.js', () => ({
  default: { autoUpdater: context.updater },
}));

test('desktop updates require signed builds and a Windows publisher before checking once', async () => {
  const { desktopUpdates } = await import('../src-electron/services/updates');
  const runtime = Object.create(process);
  Object.defineProperties(runtime, {
    platform: { value: 'win32' },
    arch: { value: 'arm64' },
    resourcesPath: { value: '/resources' },
  });
  vi.stubGlobal('process', runtime);
  try {
    expect(await desktopUpdates(true)).toBe(false);
    context.signed = true;
    expect(await desktopUpdates(true)).toBe(false);
    context.config = 'publisherName:\n  - Example Ltd\n';
    expect(await desktopUpdates(false)).toBe(true);
    expect(context.updater.checkForUpdates).not.toHaveBeenCalled();
    await desktopUpdates(true);
    await desktopUpdates(true);
    expect(context.updater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(context.updater.setFeedURL).toHaveBeenCalledWith(expect.objectContaining({ channel: 'melani-arm64' }));
    expect(context.updater).toMatchObject({
      allowPrerelease: false,
      allowDowngrade: false,
      autoInstallOnAppQuit: true,
    });
  } finally {
    vi.unstubAllGlobals();
  }
});
