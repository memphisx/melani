import type { Review } from './review';
import Dexie, { type Table } from 'dexie';

export type VersionSource = 'user' | 'agent' | 'external' | 'restore' | 'open';

export interface FileRecord {
  id?: number;
  path: string;
  project: string | null;
  lastHash: string;
  lastVersionId?: number;
  importedFrom?: string;
  deletedAt: number | null;
  updatedAt: number;
}

export interface VersionRecord {
  id?: number;
  fileId: number;
  ts: number;
  hash: string;
  size: number;
  source: VersionSource;
  label?: string;
  /** Full content (keyframe) — or null when `patch` is set. */
  content: string | null;
  /** diff-match-patch text patch from `baseId`'s content. */
  patch: string | null;
  baseId: number | null;
}

export interface AnnotationRecord {
  id: string;
  path: string;
  /** W3C TextQuote selector */
  exact: string;
  prefix: string;
  suffix: string;
  /** last known offsets (hint) */
  start: number;
  end: number;
  note: string;
  status: 'open' | 'resolved';
  createdAt: number;
  updatedAt: number;
}

export interface Draft {
  key: string;
  session: string;
  name: string;
  content: string;
  updatedAt: number;
}

export interface LibraryEntry {
  path: string;
  content: string;
  updatedAt: number;
}

export interface QuickNote {
  id: string;
  content: string;
  pinned: boolean;
  updatedAt: number;
}

export interface ParentChoice { path: string; parent: string | null }

class MMDatabase extends Dexie {
  noteParents!: Table<ParentChoice, string>;
  materials!: Table<import('./studio').Material,string>;
  attachments!: Table<import('./studio').Attachment,string>;
  notes!: Table<QuickNote, string>;
  drafts!: Table<Draft, string>;
  library!: Table<LibraryEntry, string>;
  files!: Table<FileRecord, number>;
  versions!: Table<VersionRecord, number>;
  words!: Table<{word:string},string>;
  pageNotes!: Table<import('./pageNotes').PageNote, [string,number]>;
  reviews!: Table<Review, string>;
  annotations!: Table<AnnotationRecord, string>;

  constructor() {
    super('markdown-master');
    this.version(1).stores({
      files: '++id, &path, project, deletedAt, updatedAt',
      versions: '++id, fileId, ts, [fileId+ts]',
      annotations: 'id, path, status, updatedAt',
    });
    this.version(2).stores({ drafts: "key, updatedAt", library: "path, updatedAt" });
    this.version(3).stores({ notes: 'id, updatedAt' });
    this.version(4).stores({ noteParents: 'path' });
    this.version(5).stores({ reviews: 'path' });
    this.version(6).stores({ pageNotes: '[file+page], file' });
    this.version(7).stores({ words:'word' });
    this.version(8).stores({materials:'id,scope',attachments:'id,scope'});
  }
}

export const db = new MMDatabase();
