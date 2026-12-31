import Dexie, { type Table } from 'dexie';
import { cosine } from './assistance';

interface Vectors {
  root: string;
  model: string;
  path: string;
  digest: string;
  vectors: number[][];
}
const database = new Dexie('melani-embeddings');
database.version(1).stores({ vectors: '[root+model+path],root,[root+model]' });
const cache: Table<Vectors, [string, string, string]> = database.table('vectors');
export async function forgetProject(root: string) {
  await cache.where('root').equals(root).delete();
}

async function embed(input: string[], model: string, signal: AbortSignal): Promise<number[][]> {
  const res = await fetch('http://127.0.0.1:11434/api/embed', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  if (!res.ok) throw Error('Local embedding request failed (' + res.status + ').');
  const { embeddings } = await res.json();
  if (
    !Array.isArray(embeddings) ||
    embeddings.length !== input.length ||
    embeddings.some((v) => !Array.isArray(v) || !v.length || !v.every(Number.isFinite))
  )
    throw Error('Incomplete embeddings.');
  return embeddings;
}

export async function projectSearch(
  root: string,
  paths: string[],
  read: (path: string) => Promise<string>,
  query: string,
  model: string,
  signal: AbortSignal,
  progress: (value: string) => void,
  indexOnly=false,
) {
  if (!root || (!indexOnly && !query.trim()) || !model.trim()) throw Error('Choose a project, query and model.');
  signal.throwIfAborted();
  const current = new Set(paths);
  await cache
    .where('[root+model]')
    .equals([root, model])
    .filter((row) => !current.has(row.path))
    .delete();
  const [target] = indexOnly?[]:await embed([query], model, signal);
  const hits: { text: string; path: string; score: number }[] = [];
  let n = 0;
  for (const path of paths) {
    signal.throwIfAborted();
    progress('Indexing ' + ++n + ' of ' + paths.length);
    const text = await read(path);
    signal.throwIfAborted();
    const chunks = text.match(/[\s\S]{1,1500}/gu) ?? [];
    const digest = Array.from(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))),
    ).join('.');
    const previous = await cache.get([root, model, path]);
    let vectors = previous?.vectors ?? [];
    if (previous?.digest !== digest || vectors.length !== chunks.length || (target && vectors[0]?.length !== target.length)) {
      vectors = [];
      for (let start = 0; start < chunks.length; start += 16) {
        signal.throwIfAborted();
        vectors.push(...(await embed(chunks.slice(start, start + 16), model, signal)));
      }
      signal.throwIfAborted();
      await cache.put({ root, model, path, digest, vectors });
    }
    if(!target)continue;
    chunks.forEach((text, i) => {
      hits.push({ text, path, score: cosine(target!, vectors[i]!) });
      hits.sort((a, b) => b.score - a.score);
      if (hits.length > 8) hits.pop();
    });
  }
  progress((indexOnly?'Indexed ':'Searched ') + n + ' documents.');
  return hits;
}
