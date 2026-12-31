import { shallowRef } from 'vue';
import { validServer } from './discovery';
import type { AgentProfile } from './types';

export interface Proposal {
  id: string;
  agent: string;
  root: string | null;
  doc: string;
  name: string;
  before: string;
  start: number;
  end: number;
  replacement: string;
}
export const proposals = shallowRef<Proposal[]>([]);
export function propose(change: Omit<Proposal, 'id'>) {
  if (proposals.value.length >= 30) throw new Error('Review pending edits before requesting more.');
  proposals.value = [...proposals.value, { ...change, id: crypto.randomUUID() }];
  return 'Queued for user approval. The source is unchanged. Do not mark the annotation resolved.';
}
export function accepted(change: Proposal, text: string) {
  if (text !== change.before) throw new Error('The draft changed. Request a new suggestion.');
  return text.slice(0, change.start) + change.replacement + text.slice(change.end);
}
export function instructions(role: string, project: string) {
  return [role && 'Assistant role: ' + role, project && 'Project instructions: ' + project].filter(Boolean).join('\n');
}
export async function capabilities(p: AgentProfile) {
  const url = validServer(p.url);
  if (!url || p.type !== 'ollama') throw Error('Requires an Ollama profile.');
  url.pathname = url.pathname.replace(/\/+$/, '') + '/api/show';
  const response = await fetch(url, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: p.model }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw Error('Model details unavailable.');
  const { capabilities, model_info } = await response.json();
  const size = Object.entries(model_info ?? {}).find(([k]) => k.endsWith('.context_length'))?.[1];
  return [
    Array.isArray(capabilities) ? capabilities.join(', ') : 'Capabilities unknown',
    typeof size === 'number' ? size + ' tokens maximum' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
export function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length || !a.every(Number.isFinite) || !b.every(Number.isFinite))
    throw Error('Invalid embeddings.');
  const dot = (x: number[], y: number[]) => x.reduce((n, v, i) => n + v * y[i]!, 0);
  return dot(a, b) / (Math.sqrt(dot(a, a) * dot(b, b)) || 1);
}
export async function retrieve(text: string, query: string, model: string, signal: AbortSignal) {
  if (!query.trim() || !model.trim() || !text.trim() || text.length > 96000)
    throw Error('Enter a query and model, and use a draft up to 96,000 characters.');
  const chunks = text.match(/[\s\S]{1,1500}/gu)!;
  const response = await fetch('http://127.0.0.1:11434/api/embed', {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: [query, ...chunks] }),
    signal,
  });
  if (!response.ok) throw Error('Check the local Ollama embedding model.');
  const { embeddings } = await response.json();
  if (!Array.isArray(embeddings) || embeddings.length !== chunks.length + 1) throw Error('Incomplete embeddings.');
  return chunks
    .map((text, i) => ({ text, score: cosine(embeddings[0], embeddings[i + 1]) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

// Move only proposals for untouched ranges on the exact same source revision.
// Overlaps keep the old baseline so accepting one will require a fresh suggestion.
export function afterApproval(items: Proposal[], applied: Proposal, content: string) {
  const delta = applied.replacement.length - (applied.end - applied.start);
  return items
    .filter((p) => p.id !== applied.id)
    .map((p) => {
      if (p.doc !== applied.doc || p.root !== applied.root || p.agent !== applied.agent || p.before !== applied.before)
        return p;
      if (p.start === applied.start) return p;
      if (p.end <= applied.start) return { ...p, before: content };
      if (p.start >= applied.end) return { ...p, before: content, start: p.start + delta, end: p.end + delta };
      return p;
    });
}
