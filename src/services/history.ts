import { diff_match_patch } from 'diff-match-patch';
import { db, type FileRecord, type VersionRecord, type VersionSource } from './db';

const dmp = new diff_match_patch();
/** Store a full keyframe every N versions so reconstruction stays cheap. */
const KEYFRAME_EVERY = 20;

export async function hash(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function getOrCreateFile(path: string, project: string | null): Promise<FileRecord> {
  const existing = await db.files.where('path').equals(path).first();
  if (existing) return existing;
  const rec: FileRecord = { path, project, lastHash: '', deletedAt: null, updatedAt: Date.now() };
  rec.id = await db.files.add(rec);
  return rec;
}

/** Records a snapshot if content changed. Returns the version id (or null if unchanged). */
export async function snapshot(
  path: string,
  content: string,
  source: VersionSource,
  project: string | null = null,
  label?: string,
): Promise<number | null> {
  const h = await hash(content);
  return db.transaction('rw', db.files, db.versions, async () => {
    const file = await getOrCreateFile(path, project);
    if (file.lastHash === h && !file.deletedAt) return null;

    let patch: string | null = null;
    let baseId: number | null = null;
    let full: string | null = content;
    if (file.lastVersionId) {
      const count = await db.versions.where('fileId').equals(file.id!).count();
      if (count % KEYFRAME_EVERY !== 0) {
        const prev = await reconstruct(file.lastVersionId);
        if (prev !== null) {
          patch = dmp.patch_toText(dmp.patch_make(prev, content));
          baseId = file.lastVersionId;
          full = null;
        }
      }
    }
    const v: VersionRecord = {
      fileId: file.id!,
      ts: Date.now(),
      hash: h,
      size: content.length,
      source,
      content: full,
      patch,
      baseId,
      ...(label ? { label } : {}),
    };
    const id = await db.versions.add(v);
    await db.files.update(file.id!, {
      lastHash: h,
      lastVersionId: id,
      deletedAt: null,
      updatedAt: v.ts,
      ...(project ? { project } : {}),
    });
    return id;
  });
}

/** Rebuilds a version's content by walking patches back to the nearest keyframe. */
export async function reconstruct(versionId: number): Promise<string | null> {
  const chain: VersionRecord[] = [];
  let cur = await db.versions.get(versionId);
  while (cur) {
    chain.push(cur);
    if (cur.content !== null) break;
    cur = cur.baseId != null ? await db.versions.get(cur.baseId) : undefined;
  }
  const base = chain.pop();
  if (!base || base.content === null) return null;
  let text = base.content;
  for (const v of chain.reverse()) {
    const [out] = dmp.patch_apply(dmp.patch_fromText(v.patch ?? ''), text);
    text = out;
  }
  return text;
}

export async function listVersions(path: string) {
  const file = await db.files.where('path').equals(path).first();
  if (!file) return [];
  return db.versions.where('fileId').equals(file.id!).reverse().sortBy('ts');
}

export async function markDeleted(path: string) {
  const file = await db.files.where('path').equals(path).first();
  if (file && !file.deletedAt) await db.files.update(file.id!, { deletedAt: Date.now() });
}

/**
 * A file or folder was renamed: its history (and notes) move with it, so nothing appears as "deleted".
 * A stale record already at a target path (an earlier, deleted file of that name) is kept, renamed aside.
 */
export async function renamePath(from: string, to: string) {
  return renamePaths([{ from, to }]);
}

export async function renamePaths(moves: { from: string; to: string }[]) {
  const moved = (p: string) => {
    const move = moves.find(({ from }) => p === from || p.startsWith(from + '/') || p.startsWith(from + '\\'));
    return move ? move.to + p.slice(move.from.length) : null;
  };
  await db.transaction('rw', db.files, db.annotations, db.noteParents, db.reviews, async () => {
    for (const review of await db.reviews.filter(r => moved(r.path) !== null).toArray()) {
      const path = moved(review.path)!;
      await db.reviews.delete(review.path);
      await db.reviews.add({ ...review, path });
    }
    const choices = await db.noteParents.toArray();
    for (const choice of choices) {
      const path = moved(choice.path);
      const parent = choice.parent && moved(choice.parent);
      if (!path && !parent) continue;
      if (path) await db.noteParents.delete(choice.path);
      await db.noteParents.put({ path: path ?? choice.path, parent: parent ?? choice.parent });
    }
    const files = await db.files.filter((f) => moved(f.path) !== null).toArray();
    for (const f of files) {
      const next = moved(f.path)!;
      const clash = await db.files.where('path').equals(next).first();
      if (clash && clash.id !== f.id) {
        await db.files.update(clash.id!, { path: `${next} (replaced ${new Date().toISOString().slice(0, 16).replace('T', ' ')})`, deletedAt: clash.deletedAt ?? Date.now() });
      }
      await db.files.update(f.id!, { path: next, deletedAt: null, updatedAt: Date.now() });
    }
    const notes = await db.annotations.filter((a) => moved(a.path) !== null).toArray();
    for (const a of notes) await db.annotations.update(a.id, { path: moved(a.path)! });
  });
}

export async function listDeleted(project?: string | null) {
  const all = await db.files.filter((f) => !!f.deletedAt).toArray();
  return all
    .filter((f) => !project || f.project === project || f.path.startsWith(project))
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

export async function latestContent(path: string): Promise<string | null> {
  const file = await db.files.where('path').equals(path).first();
  return file?.lastVersionId ? reconstruct(file.lastVersionId) : null;
}

// ---- storage management ----

export async function storageUsage() {
  const est = await navigator.storage?.estimate?.();
  return {
    usage: est?.usage ?? 0,
    quota: est?.quota ?? 0,
    files: await db.files.count(),
    versions: await db.versions.count(),
  };
}

async function deleteFileHistory(fileId: number) {
  await db.versions.where('fileId').equals(fileId).delete();
  await db.files.delete(fileId);
}

export async function clearFile(path: string) {
  const f = await db.files.where('path').equals(path).first();
  if (f) await db.transaction('rw', db.files, db.versions, () => deleteFileHistory(f.id!));
}

export async function clearProject(project: string) {
  const files = await db.files.filter((f) => f.project === project || f.path.startsWith(project)).toArray();
  await db.transaction('rw', db.files, db.versions, async () => {
    for (const f of files) await deleteFileHistory(f.id!);
  });
}

/**
 * Drops versions older than `days`, but never the latest version of a file.
 * Rewrites the oldest surviving version of each file as a keyframe so chains stay valid.
 */
export async function pruneOlderThan(days: number) {
  const cutoff = Date.now() - days * 86_400_000;
  const files = await db.files.toArray();
  for (const f of files) {
    const versions = await db.versions.where('fileId').equals(f.id!).sortBy('ts');
    const keep = versions.filter((v) => v.ts >= cutoff || v.id === f.lastVersionId);
    if (keep.length === versions.length) continue;
    const first = keep[0];
    if (first && first.content === null) {
      const full = await reconstruct(first.id!);
      await db.versions.update(first.id!, { content: full, patch: null, baseId: null });
    }
    const drop = versions.filter((v) => !keep.includes(v)).map((v) => v.id!);
    await db.versions.bulkDelete(drop);
  }
}

export async function clearAll() {
  await db.transaction('rw', db.files, db.versions, async () => {
    await db.versions.clear();
    await db.files.clear();
  });
}

// Count only user revisions in the last seven local calendar days.
export async function writingActivity(path: string, today = new Date()) {
  const file = await db.files.where('path').equals(path).first();
  const start = new Date(today);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const days = new Set<string>();
  let revisions = 0;
  if (file?.id) {
    await db.versions.where('[fileId+ts]').between([file.id, start.getTime()], [file.id, today.getTime()], true, true)
      .each(v => {
        if (v.source !== 'user') return;
        revisions++;
        days.add(new Date(v.ts).toDateString());
      });
  }
  return { revisions, days: days.size };
}
