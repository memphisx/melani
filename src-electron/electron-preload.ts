import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';

// Generic, dumb transport. All typing lives in src-shared/host-api.ts.
contextBridge.exposeInMainWorld('mmHost', {
  invoke: (channel: string, payload: unknown) => ipcRenderer.invoke(channel, payload),
  on: (event: string, cb: (payload: unknown) => void) => {
    const h = (_e: IpcRendererEvent, p: unknown) => cb(p);
    ipcRenderer.on(event, h);
    return () => ipcRenderer.removeListener(event, h);
  },
  // The real path of a dropped file (File.path is gone since Electron 32).
  pathForFile: (file: File) => webUtils.getPathForFile(file),
});
