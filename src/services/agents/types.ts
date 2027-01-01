import { validServer } from './discovery';

export type AgentType = 'claude' | 'ollama' | 'hermes-cli' | 'hermes-api' | 'anthropic' | 'openai' | 'codex' | 'device' | 'lmstudio' | 'gemini' | 'mistral' | 'groq' | 'deepseek' | 'openrouter';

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
  chatGPTOnly?: boolean;
  claudeOnly?: boolean;
  sealedKey?:string;
  inputRate?:number;
  outputRate?:number;
  budget?:number;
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

export const extraCloud = {
 gemini:['Google Gemini','https://generativelanguage.googleapis.com/v1beta/openai'],
 mistral:['Mistral','https://api.mistral.ai/v1'],
 groq:['Groq','https://api.groq.com/openai/v1'],
 deepseek:['DeepSeek','https://api.deepseek.com'],
 openrouter:['OpenRouter','https://openrouter.ai/api/v1']
} as const;
export function requiresDesktop(t:AgentType){return t==='claude'||t==='codex'||t==='hermes-cli'}
export const AGENT_TYPES: AgentTypeInfo[] = [
  {
    type: 'claude', label: 'Claude Code', icon: 'auto_awesome', color: 'deep-orange-5', locality: 'cloud',
    description: 'Sign in through installed Claude Code with an eligible Claude plan. Limits apply. Paid extra usage or an existing API key can cause additional charges.',
  },
  {
    type: 'anthropic', label: 'Claude API', icon: 'cloud', color: 'deep-orange-5', locality: 'cloud',
    description: 'No installation. Anthropic bills API use separately from Claude subscriptions. Eligible API credits may apply. Usage beyond credits costs extra.',
  },
  {
    type: 'openai', label: 'OpenAI API', icon: 'cloud', color: 'indigo-6', locality: 'cloud',
    description: 'No installation. OpenAI bills API use separately from ChatGPT subscriptions. API calls consume credits or incur charges.',
  },
  {
    type: 'ollama', label: 'Ollama', icon: 'memory', color: 'grey-7', locality: 'local',
    description: 'Local models run on your hardware. Cloud models or remote servers may send data off device and charge for usage.',
  },
  {
    type: 'hermes-cli', label: 'Hermes Agent (CLI)', icon: 'terminal', color: 'indigo-6', locality: 'cloud',
    description: "Requires Hermes CLI. Its configured model provider may charge for requests.",
  },
  {
    type: 'hermes-api', label: 'Hermes / OpenAI-compatible API', icon: 'cloud', color: 'indigo-4', locality: 'cloud',
    description: 'Use your own server or API provider. Check its prices and data policy. A local server can forward requests to a paid service.',
  },
  ...Object.entries(extraCloud).map(([type,[name]])=>({type:type as AgentType,label:name+' API',icon:'cloud',color:'indigo-5',locality:'cloud' as const,description:'API usage may cost extra. Check provider credits, prices and data retention before sending.'})),
  {type:'lmstudio',label:'LM Studio',icon:'memory',color:'grey-7',locality:'local',description:'Start the LM Studio server. Remote servers may forward requests and charge for usage.'},
  {type:'device',label:'On this device',icon:'offline_bolt',color:'teal',locality:'local',description:'Download a writing model once. Runs on this device without a separate app or API charges.'},
  {type:'codex',label:'Codex CLI',icon:'terminal',color:'teal',locality:'cloud',description:'Requires installed Codex. ChatGPT plan limits or separate API charges apply. Read-only sessions can inspect files in the working directory.'},
];
export const directUrls = {gemini:extraCloud.gemini[1],mistral:extraCloud.mistral[1],groq:extraCloud.groq[1],deepseek:extraCloud.deepseek[1],openrouter:extraCloud.openrouter[1],anthropic:'https://api.anthropic.com/v1',openai:'https://api.openai.com/v1'};
export function direct(type: AgentType): type is keyof typeof directUrls {
  return Object.hasOwn(directUrls,type);
}
export function acceptsModel(profile: AgentProfile, model: string) {
  return profile.type !== 'openrouter' || !profile.claudeOnly || /^anthropic\/claude-[^\s/]+$/.test(model);
}
export function billing(type:AgentType) {
  switch(type){
    case 'device':return 'On this device · no API charge';
    case 'codex':return 'Codex · check sign-in and usage limits';
    case 'openrouter': return 'OpenRouter · separately billed';
    case 'anthropic': return 'Claude API · separately billed';
    case 'openai': return 'OpenAI API · separately billed';
    case 'claude': return 'Claude Code · check plan and extra usage';
    default: return 'Provider charges may apply';
  }
}
export const typeInfo = (t: AgentType) => AGENT_TYPES.find((x) => x.type === t)!;

// Only the configured endpoint is known. A local server may forward requests.
export function profileLocality(p: AgentProfile): 'local' | 'cloud' {
  if(p.type==='device')return 'local';
  if (p.type==='lmstudio'||p.type === 'ollama' || p.type === 'hermes-api') {
    const host = validServer(p.url)?.hostname ?? '';
    if (host === 'localhost' || host === '[::1]' || /^127(?:\.\d+){3}$/.test(host)) return 'local';
  }
  return 'cloud';
}

export function destination(p: AgentProfile) {
  if(p.type==='device')return 'On this device';
  if (p.type === 'codex' && p.chatGPTOnly) return 'ChatGPT · Codex';
  if (requiresDesktop(p.type)) return 'CLI may use remote services';
  return profileLocality(p) === 'local' ? 'Local server' : 'Remote or unverified server';
}

export function newProfile(type: AgentType, name?: string): AgentProfile {
  const defaults: Record<AgentType, Partial<AgentProfile>> = {
    gemini:{url:directUrls.gemini},mistral:{url:directUrls.mistral},groq:{url:directUrls.groq},deepseek:{url:directUrls.deepseek},openrouter:{url:directUrls.openrouter},
    device:{model:'onnx-community/Qwen2.5-0.5B-Instruct'},codex:{binary:'codex'},lmstudio:{url:'http://127.0.0.1:1234/v1'},
    anthropic:{url:directUrls.anthropic},
    openai:{url:directUrls.openai},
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
  reviewOnly?:boolean;
  image?:string;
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
