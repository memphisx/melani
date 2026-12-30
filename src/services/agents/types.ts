import { validServer } from './discovery';

export type AgentType = 'claude' | 'ollama' | 'hermes-cli' | 'hermes-api';

/** A named, configured agent. Users may have several per type (work/personal, several servers…). */
export interface AgentProfile {
  id: string;
  name: string;
  type: AgentType;
  enabled: boolean;
  /** CLI types: command or absolute path */
  binary: string;
  /** claude: CLAUDE_CONFIG_DIR override ('' = default) */
  configDir: string;
  /** ollama / hermes-api: base URL */
  url: string;
  model: string;
  apiKey: string;
}

export interface AgentTypeInfo {
  type: AgentType;
  label: string;
  description: string;
  icon: string;
  color: string;
  /** where data goes by default; shown in exposure warnings */
  locality: 'local' | 'cloud';
}

export const AGENT_TYPES: AgentTypeInfo[] = [
  {
    type: 'claude', label: 'Claude Code', icon: 'auto_awesome', color: 'deep-orange-5', locality: 'cloud',
    description: 'Uses your locally installed Claude Code CLI and its subscription (personal, Team or Enterprise).',
  },
  {
    type: 'ollama', label: 'Ollama', icon: 'memory', color: 'grey-7', locality: 'local',
    description: 'Models served by an Ollama server, on this machine or on your network.',
  },
  {
    type: 'hermes-cli', label: 'Hermes Agent (CLI)', icon: 'terminal', color: 'indigo-6', locality: 'cloud',
    description: "Nous Research's Hermes Agent command-line tool.",
  },
  {
    type: 'hermes-api', label: 'Hermes / OpenAI-compatible API', icon: 'cloud', color: 'indigo-4', locality: 'cloud',
    description: 'Any OpenAI-compatible endpoint, such as the Nous Portal API or a self-hosted server.',
  },
];
export const typeInfo = (t: AgentType) => AGENT_TYPES.find((x) => x.type === t)!;

// Only the configured endpoint is known. A local server may forward requests.
export function profileLocality(p: AgentProfile): 'local' | 'cloud' {
  if (p.type === 'ollama' || p.type === 'hermes-api') {
    const host = validServer(p.url)?.hostname ?? '';
    if (host === 'localhost' || host === '[::1]' || /^127(?:\.\d+){3}$/.test(host)) return 'local';
  }
  return 'cloud';
}

export function destination(p: AgentProfile) {
  if (p.type === 'claude' || p.type === 'hermes-cli') return 'CLI may use remote services';
  return profileLocality(p) === 'local' ? 'Local server' : 'Remote or unverified server';
}

export function newProfile(type: AgentType, name?: string): AgentProfile {
  const defaults: Record<AgentType, Partial<AgentProfile>> = {
    claude: { binary: 'claude' },
    ollama: { url: 'http://127.0.0.1:11434', model: 'llama3.1' },
    'hermes-cli': { binary: 'hermes' },
    'hermes-api': { url: 'https://inference-api.nousresearch.com/v1', model: 'Hermes-4-70B' },
  };
  return {
    id: crypto.randomUUID(), name: name ?? typeInfo(type).label, type, enabled: true,
    binary: '', configDir: '', url: '', model: '', apiKey: '', ...defaults[type],
  };
}

/** Normalized stream every provider emits; the chat UI only understands this. */
export type ChatEvent =
  | { type: 'session'; sessionId: string; model?: string }
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; id: string; output: string; isError: boolean }
  | { type: 'status'; text: string }
  | { type: 'error'; message: string }
  | { type: 'done'; costUsd?: number };

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AgentContext {
  cwd: string | null;
  /** full history (for stateless HTTP providers) */
  history: ChatTurn[];
  systemPrompt: string;
}

export interface AgentProvider {
  readonly id: string;
  readonly label: string;
  send(message: string, ctx: AgentContext, onEvent: (e: ChatEvent) => void): Promise<void>;
  stop(): void;
  /** drop the session (new conversation) */
  reset(): void;
}
