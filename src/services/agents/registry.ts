import { codexStatus } from './codex-auth';
import { discoverModels, type TestResult } from './discovery';
import type { AgentProfile, AgentProvider } from './types';
import { CodexProvider,DeviceProvider } from './additional';
import { ClaudeCodeProvider } from './claude-code';
import { AnthropicProvider, HermesApiProvider, OllamaProvider } from './http-agents';
import { HermesCliProvider } from './hermes-cli';
import { ProcessSession } from './process-session';
import { host } from '@/boot/host';

export function createProvider(profile: () => AgentProfile): AgentProvider {
  switch (profile().type) {
    case 'claude': return new ClaudeCodeProvider(profile);
    case 'ollama': return new OllamaProvider(profile);
    case 'hermes-cli': return new HermesCliProvider(profile);
    case 'anthropic': return new AnthropicProvider(profile);
    case 'device':return new DeviceProvider(profile);
    case 'codex':return new CodexProvider(profile);
    case 'gemini':case 'deepseek':case 'mistral':case 'groq':case 'openrouter':case 'lmstudio':
    case 'openai':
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

/** Checks that an agent profile is reachable, without sending any document content. */
export async function testAgent(p: AgentProfile, signal?: AbortSignal): Promise<TestResult> {
  try {
    switch (p.type) {
      case 'device':return {ok:typeof WebAssembly!=='undefined',message:'Select Download model before first use.'};
      case 'codex': return codexStatus(p);
      case 'claude':
      case 'hermes-cli': {
        const fallback = p.type==='hermes-cli'?'hermes':p.type;
        const bin = await host.call('process:which', { cmd: p.binary || fallback });
        if (!bin) return { ok: false, message: `"${p.binary || fallback}" was not found. Is it installed?` };
        const env = p.type === 'claude' && p.configDir ? { CLAUDE_CONFIG_DIR: p.configDir } : undefined;
        const r = await runOnce(bin, ['--version'], env);
        return r.code === 0
          ? { ok: true, message: `Found ${r.out.trim().split('\n')[0]} at ${bin}` }
          : { ok: false, message: r.out.trim().slice(0, 300) || `Exited with code ${r.code}` };
      }
      case 'gemini':case 'deepseek':case 'mistral':case 'groq':case 'openrouter':case 'lmstudio':
      case 'anthropic':
      case 'openai':
      case 'ollama':
      case 'hermes-api':
        return discoverModels(p, signal);
    }
  } catch (e) {
    return { ok: false, message: (e as Error).message };
  }
}
