import type { AgentProfile, AgentProvider } from './types';
import { ClaudeCodeProvider } from './claude-code';
import { HermesApiProvider, OllamaProvider } from './http-agents';
import { HermesCliProvider } from './hermes-cli';
import { ProcessSession } from './process-session';
import { host } from '@/boot/host';

export function createProvider(profile: () => AgentProfile): AgentProvider {
  switch (profile().type) {
    case 'claude': return new ClaudeCodeProvider(profile);
    case 'ollama': return new OllamaProvider(profile);
    case 'hermes-cli': return new HermesCliProvider(profile);
    case 'hermes-api': return new HermesApiProvider(profile);
  }
}

/** Runs a command to completion and returns its output (for version checks). */
function runOnce(cmd: string, args: string[], env?: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    let out = '';
    const p = new ProcessSession(
      (l) => (out += l + '\n'),
      (t) => (out += t),
      (code, error) => resolve({ code, out: error ?? out }),
    );
    p.start(cmd, args, env ? { env } : undefined).catch((e: unknown) => resolve({ code: -1, out: (e as Error).message }));
    setTimeout(() => p.kill(), 15_000);
  });
}

export interface TestResult {
  ok: boolean;
  message: string;
  models?: string[];
}

/** Checks that an agent profile is reachable, without sending any document content. */
export async function testAgent(p: AgentProfile): Promise<TestResult> {
  try {
    switch (p.type) {
      case 'claude':
      case 'hermes-cli': {
        const fallback = p.type === 'claude' ? 'claude' : 'hermes';
        const bin = await host.call('process:which', { cmd: p.binary || fallback });
        if (!bin) return { ok: false, message: `"${p.binary || fallback}" was not found. Is it installed?` };
        const env = p.type === 'claude' && p.configDir ? { CLAUDE_CONFIG_DIR: p.configDir } : undefined;
        const r = await runOnce(bin, ['--version'], env);
        return r.code === 0
          ? { ok: true, message: `Found ${r.out.trim().split('\n')[0]} at ${bin}` }
          : { ok: false, message: r.out.trim().slice(0, 300) || `Exited with code ${r.code}` };
      }
      case 'ollama': {
        const res = await fetch(`${p.url.replace(/\/$/, '')}/api/tags`);
        if (!res.ok) return { ok: false, message: `Server answered HTTP ${res.status}` };
        const models = ((await res.json()) as { models: { name: string }[] }).models.map((m) => m.name);
        return { ok: true, message: `Connected, ${models.length} model(s) available`, models };
      }
      case 'hermes-api': {
        const res = await fetch(`${p.url.replace(/\/$/, '')}/models`, {
          headers: p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {},
        });
        if (!res.ok) return { ok: false, message: `Server answered HTTP ${res.status}` };
        const j = (await res.json()) as { data?: { id: string }[] };
        const models = (j.data ?? []).map((m) => m.id);
        return { ok: true, message: `Connected, ${models.length} model(s) available`, models };
      }
    }
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
