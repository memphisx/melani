import { diff_match_patch } from 'diff-match-patch';
import type { Quote } from './anchor';
import { db } from './db';

export interface Thread extends Quote { id: string; resolved: boolean; messages: string[] }
export interface DraftVersion { id: string; name: string; body: string; base: string; branch: boolean }
export interface Review {
  path: string; revision: number; baseline: string | null; threads: Thread[]; versions: DraftVersion[];
}
export function emptyReview(path: string): Review {
  return { path, revision: 0, baseline: null, threads: [], versions: [] };
}
export function saveReview(next: Review) {
  const data = JSON.parse(JSON.stringify(next)) as Review;
  return db.transaction('rw', db.reviews, async () => {
    const previous = await db.reviews.get(data.path);
    if ((previous?.revision ?? 0) !== data.revision) throw new Error('Review changed in another window. Reopen Review.');
    data.revision++;
    await db.reviews.put(data);
    return data;
  });
}
export interface Change { oldStart: number; newStart: number; removed: string; added: string }
export function changes(before: string, after: string) {
  const dmp = new diff_match_patch();
  const diff = dmp.diff_main(before, after);
  dmp.diff_cleanupSemantic(diff);
  const result: Change[] = [];
  let oldStart = 0, newStart = 0;
  let current: Change | undefined;
  for (const [op, text] of diff) {
    if (!op) current = undefined;
    else {
      if (!current) {
        current = { oldStart, newStart, removed: '', added: '' };
        result.push(current);
      }
      if (op < 0) current.removed += text;
      else current.added += text;
    }
    if (op !== 1) oldStart += text.length;
    if (op !== -1) newStart += text.length;
  }
  return result;
}
export function decide(source: string, item: Change, accept: boolean) {
  const start = accept ? item.oldStart : item.newStart;
  const from = accept ? item.removed : item.added;
  const to = accept ? item.added : item.removed;
  if (source.slice(start, start + from.length) !== from) throw new Error('The draft changed. Review the latest text.');
  return source.slice(0, start) + to + source.slice(start + from.length);
}
export function packageReview(review: Review, content: string) {
  const { baseline, threads } = review;
  return JSON.stringify({ format: 'melani-review-1', baseline, threads, content });
}
export function readReview(text: string) {
  const data = JSON.parse(text);
  const bad = new Error('Invalid Melani review package.');
  if (data?.format !== 'melani-review-1' || typeof data.content !== 'string' ||
    (data.baseline !== null && typeof data.baseline !== 'string') || !Array.isArray(data.threads)) throw bad;
  const threads = data.threads.map((t: Thread) => {
    if (!t || !Number.isSafeInteger(t.start) || t.start < 0 || typeof t.resolved !== 'boolean' ||
      !Array.isArray(t.messages) || !t.messages.length || ![t.exact,t.prefix,t.suffix,...t.messages].every(v => typeof v === 'string')) throw bad;
    const { exact, prefix, suffix, start, resolved, messages } = t;
    return { id: crypto.randomUUID(), exact, prefix, suffix, start, resolved, messages };
  }) as Thread[];
  return { content: data.content as string, baseline: data.baseline as string | null, threads };
}
