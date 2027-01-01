import { browserMode, host } from '@/boot/host';
import { direct, type AgentProfile } from './types';

const native = (
  globalThis as typeof globalThis & { MelaniAndroid?: { protect?: (input: string, decrypt: boolean) => string } }
).MelaniAndroid;
export const canProtect = !browserMode || !!native?.protect;
async function transform(input: string, decrypt = false) {
  const result = browserMode
    ? native?.protect?.(input, decrypt)
    : await host.call('assistant:protect', { input, decrypt });
  if (!result) throw Error('Device key storage is unavailable. Use a session key instead.');
  return result;
}
export async function seal(p: AgentProfile) {
  if (!direct(p.type) || !p.apiKey.trim()) throw Error('Choose an API and enter its key.');
  return transform(JSON.stringify([p.id, p.type, p.apiKey]));
}
export async function unlock(p: AgentProfile) {
  if (!direct(p.type) || !p.sealedKey || p.apiKey) return;
  const original = p.sealedKey;
  const [id, type, key] = JSON.parse(await transform(original, true));
  if (p.id !== id || p.type !== type || typeof key !== 'string')
    throw Error('This key belongs to a different account.');
  if (!p.apiKey && p.sealedKey === original) p.apiKey = key;
}
