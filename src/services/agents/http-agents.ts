import type { AgentContext, AgentProvider, ChatEvent } from './types';
import { openAiTools, runTool } from '../mcp-tools';
import type { AgentProfile } from './types';

const MAX_TOOL_ROUNDS = 12;

interface ToolCall { id: string; name: string; args: Record<string, unknown> }
type Msg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: unknown[] }
  | { role: 'tool'; content: string; tool_call_id?: string; tool_name?: string };

/** Shared tool loop: the tools run in-process (no MCP hop needed for HTTP models). */
abstract class ToolLoopProvider implements AgentProvider {
  constructor(protected profile: () => AgentProfile) {}
  get id() { return this.profile().id; }
  get label() { return this.profile().name; }
  protected abort: AbortController | null = null;

  protected abstract round(
    messages: Msg[],
    signal: AbortSignal,
    onText: (t: string) => void,
  ): Promise<{ text: string; calls: ToolCall[]; rawCalls: unknown[] }>;
  protected abstract toolMessage(call: ToolCall, output: string): Msg;

  async send(message: string, ctx: AgentContext, onEvent: (e: ChatEvent) => void) {
    const controller = this.abort = new AbortController();
    const signal = controller.signal;
    const messages: Msg[] = [
      { role: 'system', content: ctx.systemPrompt },
      ...ctx.history.map((t) => ({ role: t.role, content: t.text }) as Msg),
      { role: 'user', content: message },
    ];
    try {
      for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
        const { text, calls, rawCalls } = await this.round(messages, signal, (t) => {
          if (!signal.aborted) onEvent({ type: 'text', text: t });
        },
        );
        signal.throwIfAborted();
        messages.push({ role: 'assistant', content: text, ...(rawCalls.length ? { tool_calls: rawCalls } : {}) });
        if (!calls.length) break;
        for (const c of calls) {
          signal.throwIfAborted();
          onEvent({ type: 'tool_use', id: c.id, name: c.name, input: c.args });
          let output: string;
          let isError = false;
          try {
            const r = await runTool(c.name, c.args, this.profile().id,signal);
            output = typeof r === 'string' ? r : JSON.stringify(r);
          } catch (e) {
            output = (e as Error).message;
            isError = true;
          }
          signal.throwIfAborted();
          onEvent({ type: 'tool_result', id: c.id, output, isError });
          messages.push(this.toolMessage(c, output));
        }
      }
      onEvent({ type: 'done' });
    } catch (e) {
      if ((e as Error).name === 'AbortError') onEvent({ type: 'done' });
      else onEvent({ type: 'error', message: (e as Error).message });
    } finally {
      if (this.abort === controller) this.abort = null;
    }
  }

  stop() {
    this.abort?.abort();
  }
  reset() {
    this.stop();
  }
}

async function* ndjson(res: Response, sse = false): AsyncGenerator<unknown> {
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${await res.text().catch(() => '')}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done && !buf) break;
    // Some servers close immediately after the final JSON record.
    buf += done ? '\n' : value;
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      let line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (sse) {
        if (!line.startsWith('data:')) continue;
        line = line.slice(5).trim();
        if (line === '[DONE]') return;
      }
      if (!line) continue;
      const record = JSON.parse(line);
      if (record?.error) {
        const reason = typeof record.error === 'string' ? record.error : record.error.message;
        throw new Error(reason || 'The assistant server reported an error.');
      }
      yield record;
    }
    if (done) break;
  }
}

// ---------------- Ollama ----------------
export class OllamaProvider extends ToolLoopProvider {

  protected async round(messages: Msg[], signal: AbortSignal, onText: (t: string) => void) {
    const s = this.profile();
    const res = await fetch(`${s.url.trim().replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: s.model, messages, tools: openAiTools(), stream: true }),
    });
    let text = '';
    const rawCalls: unknown[] = [];
    const calls: ToolCall[] = [];
    for await (const chunk of ndjson(res)) {
      const c = chunk as { message?: { content?: string; tool_calls?: { function: { name: string; arguments: Record<string, unknown> } }[] }; error?: string };
      if (c.error) throw new Error(c.error);
      if (c.message?.content) {
        text += c.message.content;
        onText(c.message.content);
      }
      for (const tc of c.message?.tool_calls ?? []) {
        rawCalls.push(tc);
        calls.push({ id: crypto.randomUUID(), name: tc.function.name, args: tc.function.arguments ?? {} });
      }
    }
    return { text, calls, rawCalls };
  }

  protected toolMessage(call: ToolCall, output: string): Msg {
    return { role: 'tool', content: output, tool_name: call.name };
  }
}

// ---------------- Hermes via OpenAI-compatible API ----------------
export class HermesApiProvider extends ToolLoopProvider {

  protected async round(messages: Msg[], signal: AbortSignal, onText: (t: string) => void) {
    const s = this.profile();
    const res = await fetch(`${s.url.trim().replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(s.apiKey ? { Authorization: `Bearer ${s.apiKey}` } : {}),
      },
      body: JSON.stringify({ model: s.model, messages, tools: openAiTools(), stream: true }),
    });
    let text = '';
    const acc = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of ndjson(res, true)) {
      const delta = (chunk as { choices?: { delta?: { content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[] })
        .choices?.[0]?.delta;
      if (delta?.content) {
        text += delta.content;
        onText(delta.content);
      }
      for (const tc of delta?.tool_calls ?? []) {
        const cur = acc.get(tc.index) ?? { id: '', name: '', args: '' };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.args += tc.function.arguments;
        acc.set(tc.index, cur);
      }
    }
    const list = [...acc.values()];
    const calls = list.map((c) => ({ id: c.id || crypto.randomUUID(), name: c.name, args: safeJson(c.args) }));
    const rawCalls = list.map((c, i) => ({ id: calls[i]!.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } }));
    return { text, calls, rawCalls };
  }

  protected toolMessage(call: ToolCall, output: string): Msg {
    return { role: 'tool', content: output, tool_call_id: call.id };
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    return s ? (JSON.parse(s) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
