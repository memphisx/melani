import { Dialog, Notify } from 'quasar';
import type { HostBridge, Req } from 'src-shared/host-api';
import { db } from './db';
import { baseName } from './drop';

const localPath = (name: string) => 'browser/' + crypto.randomUUID() + '/' + name;

export function download(name: string, content: string | Uint8Array) {
  const url = URL.createObjectURL(new Blob([typeof content === 'string' ? content : new Uint8Array(content)]));
  const link = document.createElement('a');
  link.href = url;
  link.download = baseName(name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function importFile(file: File) {
  if (!/\.(md|mdx|markdown|txt)$/i.test(file.name)) {
    Notify.create({ type: 'warning', message: 'Choose a Markdown or text file.' });
    return null;
  }
  try {
    const path = localPath(file.name);
    await db.library.add({ path, content: await file.text(), updatedAt: Date.now() });
    return path;
  } catch (error) {
    Notify.create({ type: 'negative', message: 'Import failed. ' + String(error) });
    return null;
  }
}

function pickFile() {
  return new Promise<string | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.md,.mdx,.markdown,.txt';
    input.onchange = () => resolve(input.files?.[0] ? importFile(input.files[0]) : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

function saveAs({ defaultPath, filters }: Req<'dialog:saveAs'>) {
  const name = baseName(defaultPath ?? 'Document.md');
  if (filters) return name;
  return new Promise<string | null>((resolve) => {
    Dialog.create({
      title: 'Save in this browser',
      message: 'Download a copy to keep the file outside this browser.',
      prompt: { model: name, isValid: (v: string) => !!v.trim() && !/[\\/]/.test(v) },
      cancel: true, ok: { label: 'Save', color: 'primary' },
    }).onOk((v: string) => resolve(localPath(/\.(md|mdx|markdown|txt)$/i.test(v.trim()) ? v.trim() : v.trim() + '.md')))
      .onCancel(() => resolve(null));
  });
}

async function save({ path, content, expected }: Req<'fs:writeFile'>) {
  if (!path.startsWith('browser/')) return download(path, content);
  await db.transaction('rw', db.library, async () => {
    const current = await db.library.get(path);
    if ((current?.content ?? null) !== (expected ?? null)) {
      throw new Error('This document changed in another tab. Save a copy to keep your edits.');
    }
    await db.library.put({ path, content, updatedAt: Date.now() });
  });
}

export const browserBridge: HostBridge = {
  async invoke(channel, payload) {
    switch (channel) {
      case 'dialog:openFile': return pickFile();
      case 'dialog:saveAs': return saveAs(payload as Req<'dialog:saveAs'>);
      case 'fs:readFile': {
        const item = await db.library.get((payload as Req<'fs:readFile'>).path);
        if (!item) throw new Error('This document is no longer in the browser library.');
        return item.content;
      }
      case 'fs:writeFile': return save(payload as Req<'fs:writeFile'>);
      case 'fs:writeBytes': {
        const { path, data } = payload as Req<'fs:writeBytes'>;
        return download(path, data);
      }
      case 'app:platform': return 'browser';
      case 'app:setTitle': document.title = (payload as Req<'app:setTitle'>).title; return;
      default: throw new Error('Desktop-only action: ' + channel);
    }
  },
  on: () => () => {},
};
