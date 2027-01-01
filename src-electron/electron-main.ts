import { keyPages } from '../src-shared/key-pages';
import { desktopUpdates } from './services/updates';
import {copyProject,backupEntries} from './services/projectCopies';
import { gitHistory, gitRevision, localBranches, gitChange } from './services/gitHistory';
import { renameFiles } from './services/rename';
import { safeStorage, shell, app, BrowserWindow, dialog, ipcMain, net, protocol } from 'electron';
import path from 'node:path';
import os from 'node:os';
import { existsSync, mkdirSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { registerQuasarRuntime, resolveElectronAssetsPath } from '#q-app/electron/main';
import { LOCAL_FILE_SCHEME, type Channel, type HostEvents, type Req, type Res } from '../src-shared/host-api';
import { fsService } from './services/fs';
import { createWatchService } from './services/watch';
import { createProcessService } from './services/process';
import { createMcpService } from './services/mcp-server';

const platform = process.platform || os.platform();

// Reuse pre-rename profiles without overriding explicit test or user profiles.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const folder=path.dirname(process.env.APPIMAGE||app.getPath('exe'));
  const portable=path.join(folder,'MelaniData');
  if(existsSync(path.join(folder,'melani.portable'))){
    mkdirSync(portable,{recursive:true});
    app.setPath('userData',portable);
    app.setPath('sessionData',portable);
  }
  const legacy = path.join(app.getPath('appData'), 'Markdown Master');
  if (!existsSync(path.join(folder,'melani.portable')) && !existsSync(app.getPath('userData')) && existsSync(legacy)) {
    app.setPath('userData', legacy);
    app.setPath('sessionData', legacy);
  }
}

// Dev-only: expose the renderer over CDP for automated checks (MM_DEBUG_PORT=9333).
if (import.meta.env.QUASAR_DEV && process.env.MM_DEBUG_PORT) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.MM_DEBUG_PORT);
}
let mainWindow: BrowserWindow | undefined;

function emit<E extends keyof HostEvents>(event: E, payload: HostEvents[E]) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(event, payload);
}

const watchSvc = createWatchService((e) => emit('watch:event', e));
const procSvc = createProcessService(
  (o) => emit('process:output', o),
  (e) => emit('process:exit', e),
);

const mcpSvc = createMcpService((c) => emit('mcp:call', c));

type Handler<C extends Channel> = (req: Req<C>) => Res<C> | Promise<Res<C>>;
const handlers: { [C in Channel]?: Handler<C> } = {
  'git:branches': localBranches,
  'git:change': async request=>{
    const {action,value,path}=request;
    const choice=await dialog.showMessageBox({
      type:'question',title:'Local Git',message:action==='commit'?'Commit the saved file?':action==='switch'?'Switch the whole repository to this branch?':'Create a local branch?',
      detail:path+'\n'+value+'\nOnly continue for a trusted repository. Git may run configured hooks and filters.',
      buttons:['Cancel','Continue'],defaultId:0,cancelId:0
    });
    if(choice.response!==1)throw Error('Git operation cancelled.');
    await gitChange(request);
  },
  'git:history': gitHistory,
  'git:revision': gitRevision,
  'backup:entries': backupEntries,
  'backup:project': request=>copyProject(request,path=>shell.trashItem(path)),
  'fs:readFile': fsService.readFile,
  'fs:writeFile': fsService.writeFile,
  'fs:copy': async ({ from, to }) => fsp.copyFile(from, to, fsp.constants.COPYFILE_EXCL),
  'fs:writeBytes': async ({ path: p, data }) => fsp.writeFile(p, Buffer.from(data)),
  'export:pdf': async ({ html, path: out, baseDir }) => {
    // Render in a hidden window from a temp file next to nothing else, so relative images resolve via <base>.
    const tmp = path.join(os.tmpdir(), `mm-export-${process.pid}-${Date.now()}.html`);
    const page = baseDir ? html.replace('<head>', `<head><base href="${pathToFileURL(baseDir + path.sep).href}">`) : html;
    await fsp.writeFile(tmp, page, 'utf8');
    const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
    try {
      await w.loadFile(tmp);
      const pdf = await w.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
      await fsp.writeFile(out, pdf);
    } finally {
      w.destroy();
      await fsp.rm(tmp, { force: true });
    }
  },
  'fs:stat': fsService.stat,
  'fs:readDir': fsService.readDir,
  'fs:rename': fsService.rename,
  'fs:renameFiles': ({ moves }) => renameFiles(moves),
  'fs:trash': fsService.trash,
  'fs:mkdir': fsService.mkdir,
  'watch:start': watchSvc.start,
  'watch:stop': watchSvc.stop,
  'dialog:openFile': async () => {
    const r = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'mdx', 'txt'] }],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  'dialog:openFolder': async () => {
    const r = await dialog.showOpenDialog(mainWindow!, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  },
  'dialog:saveAs': async ({ defaultPath, filters }) => {
    const r = await dialog.showSaveDialog(mainWindow!, {
      ...(defaultPath ? { defaultPath } : {}),
      filters: filters ?? [{ name: 'Markdown', extensions: ['md'] }],
    });
    return r.canceled ? null : (r.filePath ?? null);
  },
  'process:spawn': procSvc.spawn,
  'process:stdin': procSvc.stdin,
  'process:kill': procSvc.kill,
  'assistant:protect': ({input,decrypt})=>{
    if(typeof input!=='string'||input.length>16384||!safeStorage.isEncryptionAvailable())return '';
    if(process.platform==='linux'&&['basic_text','unknown'].includes(safeStorage.getSelectedStorageBackend()))return '';
    const prefix='melani.api.v1:';
    if(!decrypt)return safeStorage.encryptString(prefix+input).toString('base64');
    const value=safeStorage.decryptString(Buffer.from(input,'base64'));
    return value.startsWith(prefix)?value.slice(prefix.length):'';
  },
  'assistant:keyPage': ({type}) => {
    if (!Object.hasOwn(keyPages, type)) throw Error('Unknown provider');
    return shell.openExternal(keyPages[type]);
  },
  'codex:setup': () => shell.openExternal('https://developers.openai.com/codex/cli/'),
  'claude:setup': () => shell.openExternal('https://code.claude.com/docs/en/setup'),
  'claude:keyOverride': () => Boolean(process.env.ANTHROPIC_API_KEY),
  'process:which': procSvc.which,
  'mcp:start': mcpSvc.start,
  'mcp:stop': mcpSvc.stop,
  'mcp:issueToken': mcpSvc.issueToken,
  'mcp:revokeToken': mcpSvc.revokeToken,
  'mcp:result': mcpSvc.result,
  'app:paths': () => ({ home: app.getPath('home'), userData: app.getPath('userData') }),
  'app:setTitle': ({ title }) => mainWindow?.setTitle(title),
  'app:updates': ({ start }) => desktopUpdates(start === true),
  'app:platform': () => platform,
  'edit:command': ({ cmd }) => {
    const wc = mainWindow?.webContents;
    if (wc && ['cut', 'copy', 'paste', 'selectAll'].includes(cmd)) wc[cmd]();
  },
  'window:minimize': () => mainWindow?.minimize(),
  'window:toggleMaximize': () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  },
  'window:close': () => mainWindow?.close(),
  'window:isMaximized': () => mainWindow?.isMaximized() ?? false,
};

for (const [channel, fn] of Object.entries(handlers)) {
  ipcMain.handle(channel, (_e, payload) => (fn as (p: unknown) => unknown)(payload));
}

// Local images in documents: served read-only, image types only, so a page can't read arbitrary files through it.
protocol.registerSchemesAsPrivileged([{ scheme: LOCAL_FILE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico)$/i;
function serveLocalFiles() {
  protocol.handle(LOCAL_FILE_SCHEME, (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname.slice(1));
    if (!path.isAbsolute(p) || !IMAGE_EXT.test(p)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(p).href);
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    icon: resolveElectronAssetsPath('icons/melani.png'),
    width: 1400,
    height: 900,
    minWidth: 360,
    minHeight: 480,
    useContentSize: true,
    // Etesian desktop rule: the app toolbar is the title bar, window controls live at its right end.
    frame: false,
    backgroundColor: '#000000',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      preload: path.join(import.meta.dirname, 'electron-preload.cjs'),
    },
  });

  const win = mainWindow;
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    if (url !== 'about:blank' || frameName !== 'melani-audience') return { action: 'deny' };
    return { action: 'allow', overrideBrowserWindowOptions: {
      autoHideMenuBar: true, backgroundColor: '#000000',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
    } };
  });
  win.webContents.on('did-create-window', audience => {
    audience.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    audience.webContents.on('will-navigate', event => event.preventDefault());
  });
  win.webContents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      message: 'Close without saving?',
      detail: 'Recent edits may remain in Recover drafts. Unsaved private workspace edits cannot be recovered.',
      buttons: ['Keep editing', 'Close without saving'],
      defaultId: 0,
      cancelId: 0,
    });
    // Electron lets the unload proceed when this event is cancelled.
    if (choice === 1) event.preventDefault();
  });

  if (import.meta.env.QUASAR_DEV) await mainWindow.loadURL(import.meta.env.QUASAR_APP_URL);
  else await mainWindow.loadFile('index.html');

  if (import.meta.env.QUASAR_DEBUG) mainWindow.webContents.openDevTools();
  mainWindow.on('maximize', () => emit('window:maximized', true));
  mainWindow.on('unmaximize', () => emit('window:maximized', false));
  mainWindow.on('closed', () => (mainWindow = undefined));
  // A file dropped outside a drop target must never replace the app.
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(import.meta.env.QUASAR_DEV ? import.meta.env.QUASAR_APP_URL : 'file://__never__')) e.preventDefault();
  });
}

void app.whenReady().then(() => {
  registerQuasarRuntime();
  serveLocalFiles();
  void createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('will-quit', () => {
  procSvc.killAll();
  void mcpSvc.stop();
  void watchSvc.stopAll();
});

app.on('window-all-closed', () => {
  if (platform !== 'darwin') app.quit();
});
