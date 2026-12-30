import type { AgentProfile } from './types';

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

export async function discoverModels(p: AgentProfile, signal?: AbortSignal): Promise<TestResult> {
  const ollama = p.type === 'ollama';
  const url = validServer(p.url);
  if (!url) return { ok: false, message: 'Enter an HTTP or HTTPS server address without credentials, query or fragment.' };
  const timeout = AbortSignal.timeout(10_000);
  url.pathname = url.pathname.replace(/\/+$/, '') + (ollama ? '/api/tags' : '/models');
  try {
    const response = await fetch(url.href, {
      headers: !ollama && p.apiKey ? { Authorization: `Bearer ${p.apiKey}` } : {},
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
    const models = [...new Set<string>(rows.map(row => row[field]))].sort();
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
