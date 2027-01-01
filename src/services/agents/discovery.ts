import { acceptsModel, direct, directUrls, type AgentProfile } from './types';

export interface TestResult {
  ok: boolean;
  message: string;
  models?: string[];
}

export function validServer(value: string): URL | null {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      !url.search && !url.hash ? url : null;
  } catch {
    return null;
  }
}

export function apiHeaders(p:AgentProfile): Record<string,string>{
  if(p.type==='ollama')return {};
  if(p.type==='anthropic')return {'x-api-key':p.apiKey.trim(),'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'};
  return p.apiKey?{Authorization:'Bearer '+p.apiKey.trim()}:{};
}
export async function discoverModels(p: AgentProfile, signal?: AbortSignal): Promise<TestResult> {
  const ollama = p.type === 'ollama';
  if(direct(p.type)&&!p.apiKey.trim())return {ok:false,message:'Enter your API key first.'};
  const url = validServer(direct(p.type)?directUrls[p.type]:p.url);
  if (!url) return { ok: false, message: 'Enter an HTTP or HTTPS server address without credentials, query or fragment.' };
  const timeout = AbortSignal.timeout(10_000);
  url.pathname = url.pathname.replace(/\/+$/, '') + (ollama ? '/api/tags' : '/models');
  try {
    const response = await fetch(url.href, {
      headers: apiHeaders(p), redirect:'error', credentials:'omit',
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    if (!response.ok) {
      const hint = response.status === 401 || response.status === 403
        ? (ollama ? 'Check server access permissions.' : 'Check your API key and model access.')
        : ollama ? 'Check the Ollama server address.' : 'Check the API base URL or enter a model manually.';
      return { ok: false, message: `HTTP ${response.status}. ${hint}` };
    }
    const body = await response.json();
    const rows: unknown = ollama ? body?.models : body?.data;
    const field = ollama ? 'name' : 'id';
    if (!Array.isArray(rows) || rows.some(row => typeof row?.[field] !== 'string' || !row[field].trim())) {
      throw new SyntaxError();
    }
    const models = [...new Set<string>(rows.map(row => row[field]).filter(id => acceptsModel(p, id)))].sort();
    const message = models.length
      ? `Connected. ${models.length} model${models.length === 1 ? '' : 's'} available.`
      : ollama ? 'Connected. Install a model in Ollama, then test again.'
        : 'Connected. No models listed. Enter a model ID manually.';
    return { ok: true, message, models };
  } catch (error) {
    if (timeout.aborted) return { ok: false, message: 'Connection timed out. Check the server address and try again.' };
    if (error instanceof SyntaxError) return { ok: false, message: 'Unexpected model list. Check the provider and base URL.' };
    return { ok: false, message: ollama ? 'Cannot reach Ollama. Start the server and check its address.'
      : 'Cannot reach the API. Check the base URL and network connection.' };
  }
}
