import { reactive } from 'vue';
import type { AgentProfile } from './types';

export type Totals = { input: number; output: number; usd: number; estimated: boolean };
export function cost(p: AgentProfile, input: number, output: number) {
  return (input * Math.max(0, Number(p.inputRate) || 0) + output * Math.max(0, Number(p.outputRate) || 0)) / 1e6;
}
export const tokens = (text: string) => Math.ceil(new TextEncoder().encode(text).length / 3);
const totals = reactive(new Map<string, Totals>());
function key(p: AgentProfile) {
  return 'mm.usage.' + p.id + '.' + new Date().toISOString().slice(0, 7);
}
export function usage(p: AgentProfile) {
  const id = key(p);
  if (!totals.has(id)) {
    const blank: Totals = { input: 0, output: 0, usd: 0, estimated: false };
    try {
      const saved = JSON.parse(localStorage.getItem(id) ?? 'null');
      if (saved && [saved.input, saved.output, saved.usd].every(Number.isFinite)) Object.assign(blank, saved);
    } catch {}
    totals.set(id, blank);
  }
  return totals.get(id)!;
}
export function recordUsage(p: AgentProfile, input: number, output: number, estimated: boolean) {
  const row = usage(p);
  row.input += input;
  row.output += output;
  row.usd += cost(p, input, output);
  row.estimated ||= estimated;
  try {
    localStorage.setItem(key(p), JSON.stringify(row));
  } catch {}
}
