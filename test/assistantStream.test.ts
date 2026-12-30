import { afterEach, expect, it, vi } from 'vitest';
import { HermesApiProvider, OllamaProvider } from '../src/services/agents/http-agents';
import { newProfile, type ChatEvent } from '../src/services/agents/types';

vi.mock('../src/services/mcp-tools', () => ({ openAiTools: () => [], runTool: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

async function stream(type: 'ollama' | 'hermes-api', body: string) {
  const profile = newProfile(type);
  const Provider = type === 'ollama' ? OllamaProvider : HermesApiProvider;
  const events: ChatEvent[] = [];
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
  await new Provider(() => profile).send('Hello', { cwd: null, history: [], systemPrompt: '' }, e => events.push(e));
  return events;
}

it('delivers the final Ollama record even without a newline', async () => {
  expect(await stream('ollama', '{"message":{"content":"Hi"}}')).toEqual([{ type: 'text', text: 'Hi' }, { type: 'done' }]);
});

it('delivers a final API delta after a keepalive', async () => {
  expect(await stream('hermes-api', ': ping\n\ndata: {"choices":[{"delta":{"content":"Hi"}}]}')).toEqual([
    { type: 'text', text: 'Hi' }, { type: 'done' },
  ]);
});

it('reports provider errors instead of silently completing the reply', async () => {
  expect(await stream('ollama', '{"error":"Model missing"}\n')).toEqual([{ type: 'error', message: 'Model missing' }]);
  expect(await stream('hermes-api', 'data: {"error":{"message":"Quota reached"}}\n\n')).toEqual([
    { type: 'error', message: 'Quota reached' },
  ]);
});

it('ignores a late response containing a tool request after cancellation',async () => {
  const { runTool } = await import('../src/services/mcp-tools');
  const profile = newProfile('ollama');
  const provider = new OllamaProvider(() => profile);
  const events: ChatEvent[] = [];
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({message:{content:'Late',tool_calls:[{function:{name:'apply_edit',arguments:{}}}]}}))));
  const pending = provider.send('Hello',{cwd:null,history:[],systemPrompt:''},e=>events.push(e));
  provider.stop();
  await pending;
  expect(runTool).not.toHaveBeenCalled();
  expect(events).toEqual([{type:'done'}]);
});
