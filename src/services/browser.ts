import { Dialog, Notify } from 'quasar';
import type { HostBridge, Req } from 'src-shared/host-api';
import { db } from './db';
import { officeFile } from './officeImport';
import { baseName } from './drop';

const android = (globalThis as typeof globalThis & {
  MelaniAndroid?: { print(name: string, html: string, slides: boolean): void; save(name: string, base64: string): void };
}).MelaniAndroid;
export const androidMode = !!android;
export const libraryLabel = androidMode ? 'On-device library' : 'Browser library';
export const storageLabel = androidMode ? 'Melani' : 'this browser';

const localPath = (name: string) => 'browser/' + crypto.randomUUID() + '/' + name;

export function download(name: string, content: string | Uint8Array) {
  if (android) {
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    // Whole triples keep padding confined to the last block.
    const block = 3 * 8192;
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += block) {
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + block))));
    }
    android.save(baseName(name), chunks.join(''));
    return;
  }
  const type = /\.pptx$/i.test(name) ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    : /\.docx$/i.test(name) ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    : /\.epub$/i.test(name) ? 'application/epub+zip'
    : /\.odt$/i.test(name) ? 'application/vnd.oasis.opendocument.text' : '';
  const url = URL.createObjectURL(new Blob([typeof content === 'string' ? content : new Uint8Array(content)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = baseName(name);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function importFile(file: File) {
  if (officeFile.test(file.name)) {
    const { importOffice } = await import('@/composables/office');
    return importOffice(file);
  }
  if (!/\.(md|mdx|markdown|txt)$/i.test(file.name)) {
    Notify.create({ type: 'warning', message: 'Choose a Markdown, text, DOCX, ODT or PPTX file.' });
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
    input.accept = '.md,.mdx,.markdown,.txt,.docx,.odt,.pptx';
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
      title: 'Save in ' + storageLabel,
      message: 'Download a copy to keep the file outside ' + storageLabel + '.',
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
      case 'app:updates': return false;
      case 'app:platform': return 'browser';
      case 'app:setTitle': document.title = (payload as Req<'app:setTitle'>).title; return;
      default: throw new Error('Desktop-only action: ' + channel);
    }
  },
  on: () => () => {},
};

/** Print the rendered document without any of the application chrome or side panels. */
export function printDocument(html: string, name = 'Melani', slides = false) {
  if (android) {
    android.print(name, html, slides);
    return;
  }
  const frame = document.createElement('iframe');
  frame.title = 'Print document';
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  const cleanup = () => frame.remove();
  frame.onload = () => {
    try {
      const target = frame.contentWindow;
      if (!target) throw new Error('Print preview is unavailable.');
      target.addEventListener('afterprint', cleanup, { once: true });
      target.print();
    } catch (error) {
      cleanup();
      Notify.create({ type: 'negative', message: String(error) });
    }
  };
  frame.srcdoc = html;
  document.body.append(frame);
  // Some mobile browsers never dispatch afterprint when the dialog is dismissed.
  window.setTimeout(cleanup, 120000);
}
