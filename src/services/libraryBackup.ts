import { personalWords } from './personal';
import { emptyReview, readReview, type Review, type DraftVersion } from './review';
import {validMark,type PageNote} from './pageNotes';
import { hash, reconstruct } from './history';
import { db, type AnnotationRecord, type VersionRecord, type LibraryEntry, type QuickNote, type ParentChoice } from './db';
import { baseName } from './drop';
import { folderPrefix, relationships } from './related';
import { noteTitle } from './notes';

const format = 'melani-library';
type Revision = Pick<VersionRecord, 'ts' | 'source' | 'label' | 'hash'> & { content: string };
type Comment = Omit<AnnotationRecord, 'id' | 'path'>;
type SavedReview = Pick<Review,'baseline'|'threads'|'versions'|'decisions'>;
type Extras = { words:string[]; pages:PageNote[] };
export type Details = { review?:SavedReview; revisions: Revision[]; annotations: Comment[] };
type Entry = { name: string; content: string } & (
  { group: number; parentName?: string | null; pinned?: never; details?: Details } | { pinned: boolean; group?: never; day?: string }
);

function timestamp(t: number) {
  return Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000;
}

// Explicit fields keep local IDs, project paths and import locations out of the archive.
function comment(a: Comment): Comment {
  if (!a || ![a.exact, a.prefix, a.suffix, a.note].every(v => typeof v === 'string') ||
      !Number.isSafeInteger(a.start) || !Number.isSafeInteger(a.end) || a.start < 0 || a.end < a.start ||
      !['open', 'resolved'].includes(a.status) || !timestamp(a.createdAt) || !timestamp(a.updatedAt)) {
    throw new Error('Invalid annotation in backup.');
  }
  const { exact, prefix, suffix, start, end, note, status, createdAt, updatedAt } = a;
  return { exact, prefix, suffix, start, end, note, status, createdAt, updatedAt };
}

function reviewCopy(value:SavedReview):SavedReview {
  const {baseline,threads,decisions} = readReview(JSON.stringify({format:'melani-review-1',content:'',decisions:value.decisions,baseline:value.baseline,threads:value.threads}));
  if (!Array.isArray(value.versions)) throw new Error('Invalid review versions.');
  const versions = value.versions.map((v:DraftVersion) => {
    if (!v || ![v.name,v.body,v.base].every(x => typeof x === 'string') || typeof v.branch !== 'boolean') throw new Error('Invalid draft version.');
    return { id:crypto.randomUUID(),name:v.name,body:v.body,base:v.base,branch:v.branch };
  });
  return {baseline,threads,versions,decisions};
}

function extras(data:Extras):Extras {
  if (!Array.isArray(data?.words) || !data.words.every(w => typeof w === 'string' && w.trim() && w.length <= 256)
    || !Array.isArray(data.pages)) throw new Error('Invalid dictionary or page notes.');
  const pages = data.pages.map(n => {
    if (!n || typeof n.file !== 'string' || !n.file || !Number.isSafeInteger(n.page) || n.page < 1 ||
      typeof n.text !== 'string' || (n.bookmark !== undefined && typeof n.bookmark !== 'boolean') ||
      (n.highlights !== undefined && (!Array.isArray(n.highlights) || !n.highlights.every(h => h && typeof h.quote === 'string' && typeof h.comment === 'string' && (h.mark===undefined||validMark(h.mark)) &&
        (h.pin===undefined || (Array.isArray(h.pin)&&h.pin.length===2&&h.pin.every((v:number)=>Number.isFinite(v)&&v>=0&&v<=1)))))))
      throw new Error('Invalid page note.');
    return {file:n.file,page:n.page,text:n.text,bookmark:!!n.bookmark,highlights:n.highlights?.map(({quote,comment,pin,mark})=>({quote,comment,...(mark?{mark}:{}),...(pin?{pin}:{})})) ?? []};
  });
  return { words:data.words, pages };
}

export function parseDetails(details: Details): Details {
  if (!Array.isArray(details?.revisions) || !Array.isArray(details.annotations)) throw new Error('Missing backup details.');
  const revisions = details.revisions.map(v => {
    if (!v || !timestamp(v.ts) || typeof v.content !== 'string' || typeof v.hash !== 'string' ||
        !['user', 'agent', 'external', 'restore', 'open'].includes(v.source) ||
        (v.label !== undefined && typeof v.label !== 'string')) throw new Error('Invalid revision in backup.');
    return { ts: v.ts, content: v.content, hash: v.hash, source: v.source, ...(v.label ? { label: v.label } : {}) };
  });
  return { revisions, annotations: details.annotations.map(comment), ...(details.review ? {review:reviewCopy(details.review)} : {}) };
}

export async function detailsFor(path: string): Promise<Details> {
  const annotations = (await db.annotations.where('path').equals(path).toArray()).map(comment);
  const revisions: Revision[] = [];
  const file = await db.files.where('path').equals(path).first();
  if (file) {
    // Primary key order preserves the save sequence even for identical timestamps.
    for (const v of await db.versions.where('fileId').equals(file.id!).toArray()) {
      const content = v.content ?? await reconstruct(v.id!);
      if (content === null) throw new Error('Missing revision data for ' + baseName(path));
      revisions.push({ ts: v.ts, source: v.source, hash: v.hash, content, ...(v.label ? { label: v.label } : {}) });
    }
  }
  const review = await db.reviews.get(path);
  return { revisions, annotations, ...(review ? {review:reviewCopy(review)} : {}) };
}

// Run Web Crypto outside IndexedDB transactions so a slow digest cannot auto-commit a write.
export async function checkHistory(entries: Entry[]) {
  for (const entry of entries) {
    if (entry.pinned !== undefined) continue;
    for (const v of entry.details?.revisions ?? []) {
      if (await hash(v.content) !== v.hash) throw new Error('Damaged revision for ' + entry.name);
    }
  }
}

const tables = [db.library, db.notes, db.files, db.versions, db.annotations, db.noteParents, db.reviews, db.words, db.pageNotes];
export async function backupLibrary(includeDetails = false) {
  if (includeDetails) await personalWords();
  let extra:Extras = {words:[],pages:[]};
  const groups = new Map<string, number>();
  const entries: Entry[] = [];
  const notes = await db.transaction('r', tables, async () => {
    const files = await db.library.toArray();
    const paths = new Set(files.map(f => f.path));
    const choices = new Map((await db.noteParents.toArray()).map(c => [c.path, c.parent]));
    for (const { path, content } of files) {
      const parent = choices.get(path);
      const folder = folderPrefix(path);
      if (!groups.has(folder)) groups.set(folder, groups.size);
      entries.push({ group: groups.get(folder)!, name: baseName(path), content,
        ...(parent === undefined ? {} : { parentName: parent && paths.has(parent) ? baseName(parent) : null }),
        ...(includeDetails ? { details: await detailsFor(path) } : {}) });
    }
    if (includeDetails) extra = extras({ words:await db.words.toCollection().primaryKeys(), pages:await db.pageNotes.toArray() });
    return db.notes.toArray();
  });
  if (includeDetails) await checkHistory(entries);
  for (const { id, content, pinned } of notes) {
    const daily = id.startsWith('daily:') ? { day: id.slice(6) } : {};
    entries.push({ name: noteTitle(content), content, pinned, ...daily });
  }
  if (!entries.length && !extra.words.length && !extra.pages.length) throw new Error('There are no saved files to back up.');
  return JSON.stringify({ format, version: includeDetails ? 4 : notes.length ? 2 : 1, entries, ...(includeDetails ? {extra} : {}) });
}

export function parseBackup(text: string): Entry[] & {extra?:Extras} {
  const data = JSON.parse(text);
  if (data?.format !== format || ![1, 2, 3, 4].includes(data.version) || !Array.isArray(data.entries) || (!data.entries.length && data.version !== 4)) {
    throw new Error('Choose a Melani library backup.');
  }
  const seen = new Set<string>();
  const entries: Entry[] = data.entries.map((entry: Entry) => {
    if (data.version >= 2 && typeof entry?.pinned === 'boolean' && entry.group === undefined && typeof entry.content === 'string') {
      const note = { name: noteTitle(entry.content), content: entry.content, pinned: entry.pinned };
      if (entry.day === undefined) return note;
      if (typeof entry.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.day) ||
          !Number.isFinite(Date.parse(entry.day)) || new Date(entry.day).toISOString().slice(0, 10) !== entry.day) {
        throw new Error('Invalid daily note date.');
      }
      return { ...note, day: entry.day };
    }
    if (!entry || entry.pinned !== undefined || entry.group === undefined || !Number.isSafeInteger(entry.group) || entry.group < 0 ||
        typeof entry.name !== 'string' || !entry.name.trim() || /[\\/\x00]/.test(entry.name) ||
        ['.', '..'].includes(entry.name) || typeof entry.content !== 'string') {
      throw new Error('Invalid library entry. No files were restored.');
    }
    const key = entry.group + '/' + entry.name;
    if (seen.has(key)) throw new Error('Duplicate file in backup. No files were restored.');
    seen.add(key);
    const parent = entry.parentName;
    if (parent !== undefined && parent !== null && (typeof parent !== 'string' ||
        !relationships([parent]).candidates(entry.name).includes(parent))) {
      throw new Error('Invalid parent document in backup.');
    }
    return { group: entry.group, name: entry.name, content: entry.content,
      ...(parent !== undefined ? { parentName: parent } : {}),
      ...(data.version >= 3 ? { details: parseDetails(entry.details!) } : {}) };
  });
  if (data.version !== 4) return entries;
  const extra = extras(data.extra);
  if (!entries.length && !extra.words.length && !extra.pages.length) throw new Error('Empty backup.');
  return Object.assign(entries,{extra});
}

export async function restoreLibrary(entries: ReturnType<typeof parseBackup>) {
  await checkHistory(entries);
  const metadata = new Map<string, Details>();
  const groups = new Map<number, string>();
  const updatedAt = Date.now();
  const copies: LibraryEntry[] = [];
  const choices: ParentChoice[] = [];
  const notes: QuickNote[] = [];
  for (const entry of entries) {
    const { group, name, content, pinned } = entry;
    if (pinned !== undefined) {
      const id = entry.day ? 'daily:' + entry.day : crypto.randomUUID();
      notes.push({ id, content, pinned, updatedAt });
      continue;
    }
    if (!groups.has(group)) groups.set(group, crypto.randomUUID());
    const path = 'browser/' + groups.get(group) + '/' + name;
    copies.push({ path, content, updatedAt });
    if (entry.parentName !== undefined) {
      choices.push({ path, parent: entry.parentName === null ? null : folderPrefix(path) + entry.parentName });
    }
    if (entry.details) metadata.set(path, entry.details);
  }
  // An explicit transaction rolls back even the successful inserts on a failed bulkAdd.
  await db.transaction('rw', tables, async () => {
    // Preserve an existing daily note. Additional copies are ordinary quick notes.
    const days = new Set(await db.notes.where('id').startsWith('daily:').primaryKeys());
    for (const note of notes) {
      if (!note.id.startsWith('daily:')) continue;
      if (days.has(note.id)) note.id = crypto.randomUUID();
      else days.add(note.id);
    }
    await db.notes.bulkAdd(notes);
    await db.library.bulkAdd(copies);
    await db.noteParents.bulkAdd(choices);
    if (entries.extra) {
      await db.words.bulkPut(entries.extra.words.map(word => ({word})));
      for (const note of entries.extra.pages) {
        const current = await db.pageNotes.get([note.file,note.page]);
        if (!current) { await db.pageNotes.add(note); continue; }
        const highlights = [...(current.highlights ?? [])];
        for (const h of note.highlights ?? []) if (!highlights.some(v => v.quote === h.quote && v.comment === h.comment && JSON.stringify(v.pin)===JSON.stringify(h.pin)&&JSON.stringify(v.mark)===JSON.stringify(h.mark))) highlights.push(h);
        const text = [current.text,note.text].filter(Boolean).filter((v,i,a) => a.indexOf(v) === i).join('\n\n');
        await db.pageNotes.put({...current, text, highlights, bookmark:!!(current.bookmark || note.bookmark)});
      }
    }
    await restoreDetails(metadata, null);
  });
}

// Called inside the same transaction as the destination documents.
export async function restoreDetails(metadata: Map<string, Details>, project: string | null) {
  for (const [path, { revisions, annotations, review }] of metadata) {
    if (review) await db.reviews.add({...emptyReview(path),...review,revision:1});
    await db.annotations.bulkAdd(annotations.map(a => ({ ...a, id: crypto.randomUUID(), path })));
    const last = revisions.at(-1);
    if (!last) continue;
    const fileId = await db.files.add({ path, project, lastHash: last.hash, updatedAt: last.ts, deletedAt: null });
    const lastVersionId = await db.versions.bulkAdd(revisions.map(v => ({
      ...v, fileId, size: v.content.length, patch: null, baseId: null,
    })));
    await db.files.update(fileId, { lastVersionId });
  }
}
