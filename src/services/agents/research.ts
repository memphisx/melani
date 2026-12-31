import { validServer } from './discovery';
import type { AgentProfile } from './types';

export function localModelServer(p: AgentProfile) {
  const url = validServer(p.url);
  if (p.type !== 'ollama' || !url || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

export async function manageModel(p: AgentProfile, action: 'pull' | 'delete', model: string, signal: AbortSignal) {
  const base = localModelServer(p);
  if (!base || !/^([a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?::[a-zA-Z0-9_.-]+)?$/.test(model))
    throw Error('Choose a local Ollama server and a valid model name.');
  const result = await fetch(base + '/api/' + action, {
    method: action === 'pull' ? 'POST' : 'DELETE',
    redirect: 'error',
    credentials: 'omit',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, ...(action === 'pull' ? { stream: false } : {}) }),
  });
  if (!result.ok) throw Error('Ollama returned ' + result.status);
  if (action === 'pull' && (await result.json()).status !== 'success') throw Error('Download did not complete.');
}
export function variants(text: string, terms: string) {
  const list = [
    ...new Set(
      terms
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  const result: { term: string; count: number }[] = [];
  for (const term of list) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const count = text.match(new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'gu'))?.length ?? 0;
    if (count) result.push({ term, count });
  }
  return result;
}
