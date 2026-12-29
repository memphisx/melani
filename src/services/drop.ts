/** Pure helpers for dropping files into documents: what a file is, and the Markdown that links to it. */
import { localFileUrl } from 'src-shared/host-api';

export const isMarkdown = (p: string) => /\.(md|markdown|mdx)$/i.test(p);
export const isImage = (p: string) => /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(p);

const sepRe = /[\\/]/;
export const baseName = (p: string) => p.split(sepRe).pop() ?? p;
export const dirOf = (p: string) => p.slice(0, Math.max(0, p.length - baseName(p).length - 1));
const toPosix = (p: string) => p.replace(/\\/g, '/');

/** Path of `target` relative to the folder `fromDir` (both absolute), with forward slashes. */
export function relativePath(fromDir: string, target: string): string {
  const a = toPosix(fromDir).split('/').filter(Boolean);
  const b = toPosix(target).split('/').filter(Boolean);
  // Different drives (Windows) can't be relative.
  if (a[0] !== b[0] && /:$/.test(a[0] ?? '')) return toPosix(target);
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  const up = a.length - i;
  return [...Array(up).fill('..'), ...b.slice(i)].join('/') || baseName(target);
}

/** A Markdown link (or image) to `target`, relative to the document's folder when it has one. */
export function linkMarkdown(target: string, docDir: string | null): string {
  const href = encodeURI(docDir ? relativePath(docDir, target) : toPosix(target)).replace(/\(/g, '%28').replace(/\)/g, '%29');
  const name = baseName(target);
  if (isImage(target)) return `![${name.replace(/\.[^.]+$/, '').replace(/[[\]]/g, '')}](${href})`;
  return `[${name.replace(/[[\]]/g, '')}](${href})`;
}

/** A free name in `dir` for `name`: name.png, name-1.png, name-2.png… (`exists` checks a full path). */
export async function freeName(dir: string, name: string, exists: (p: string) => Promise<boolean>): Promise<string> {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 0; ; i++) {
    const p = `${dir}/${i ? `${stem}-${i}` : stem}${ext}`;
    if (!(await exists(p))) return p;
  }
}

/** How an image's `src` from the Markdown is shown in the editor: local paths go through the host's image scheme. */
export function resolveImageSrc(src: string, docDir: string | null): string {
  if (!src || /^(https?:|data:|blob:|mm-file:)/i.test(src)) return src;
  let p: string;
  try { p = decodeURI(src); } catch { p = src; }
  if (p.startsWith('file://')) p = p.slice(7);
  const abs = /^([a-z]:)?[\\/]/i.test(p) ? p : docDir ? `${toPosix(docDir)}/${p}` : null;
  if (!abs) return src;
  // Normalise ./ and ../ segments.
  const out: string[] = [];
  for (const seg of toPosix(abs).split('/')) {
    if (seg === '..') out.pop();
    else if (seg !== '.') out.push(seg);
  }
  return localFileUrl(out.join('/'));
}
