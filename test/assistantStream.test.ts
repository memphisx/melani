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

it('uses native Claude Messages and returns a streamed tool result before continuing',async()=>{
  const {AnthropicProvider}=await import('../src/services/agents/http-agents');
  const {runTool}=await import('../src/services/mcp-tools');
  vi.mocked(runTool).mockResolvedValue('draft');
  const response=(events:unknown[])=>new Response([...events,{type:'message_stop'}].map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''));
  const request=vi.fn().mockResolvedValueOnce(response([
    {type:'content_block_start',index:0,content_block:{type:'tool_use',name:'read',id:'one'}},
    {type:'content_block_delta',index:0,delta:{partial_json:'{"id":'}},
    {type:'content_block_delta',index:0,delta:{partial_json:'1}'}},
    {type:'content_block_stop',index:0}
  ])).mockResolvedValueOnce(response([{type:'content_block_delta',index:0,delta:{text:'Hello'}}]));
  vi.stubGlobal('fetch',request);
  const p={...newProfile('anthropic'),model:'example',apiKey:'fixture',url:'https://ignored.invalid'};
  const events:ChatEvent[]=[];
  await new AnthropicProvider(()=>p).send('Review',{cwd:null,history:[],systemPrompt:'test'},e=>events.push(e));
  expect(request.mock.calls[0]![0]).toBe('https://api.anthropic.com/v1/messages');
  expect(request.mock.calls[0]![1].headers['x-api-key']).toBe('fixture');
  expect(JSON.parse(request.mock.calls[1]![1].body).messages.slice(-2)).toEqual([
    {role:'assistant',content:[{type:'tool_use',id:'one',name:'read',input:{id:1}}]},
    {role:'user',content:[{type:'tool_result',tool_use_id:'one',content:'draft'}]}
  ]);
  expect(events.slice(-2)).toEqual([{type:'text',text:'Hello'},{type:'done'}]);
});
it('does not send a direct API request without a session key',async()=>{
  const request=vi.fn();
  vi.stubGlobal('fetch',request);
  const p={...newProfile('openai'),model:'example'};
  const events:ChatEvent[]=[];
  const provider=new HermesApiProvider(()=>p);
  await provider.send('Hello',{cwd:null,history:[],systemPrompt:''},e=>events.push(e));
  expect(request).not.toHaveBeenCalled();
  expect(events[0]).toMatchObject({type:'error'});
  p.apiKey='test';
  request.mockResolvedValue(new Response('data: [DONE]\n'));
  await provider.send('Hello',{cwd:null,history:[],systemPrompt:''},e=>events.push(e));
  expect(request.mock.calls[0]![0]).toBe('https://api.openai.com/v1/chat/completions');
  expect(request.mock.calls[0]![1].headers.Authorization).toBe('Bearer test');
});

it('keeps Claude via OpenRouter on the router and excludes unrelated models', async () => {
  const { discoverModels } = await import('../src/services/agents/discovery');
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({data:[{id:'anthropic/claude-test'},{id:'example/other'}]}))
    .mockResolvedValueOnce(new Response('data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n'));
  vi.stubGlobal('fetch', request);
  const profile = {...newProfile('openrouter'), claudeOnly:true, apiKey:'fixture', url:'https://ignored.invalid', model:'example/other'};
  expect((await discoverModels(profile)).models).toEqual(['anthropic/claude-test']);
  const provider = new HermesApiProvider(() => profile);
  const events: ChatEvent[] = [];
  const send = () => provider.send('Hi', {cwd:null,history:[],systemPrompt:''}, e => events.push(e));
  await send();
  expect(request).toHaveBeenCalledTimes(1);
  expect(events[0]?.type).toBe('error');
  profile.model = 'anthropic/claude-test';
  await send();
  expect(request.mock.calls.map(c => c[0])).toEqual(['https://openrouter.ai/api/v1/models','https://openrouter.ai/api/v1/chat/completions']);
  for (const [,options] of request.mock.calls) {
    expect(options.headers.Authorization).toBe('Bearer fixture');
    expect(options.headers['x-api-key']).toBeUndefined();
  }
  expect(events).toContainEqual({type:'text',text:'Hello'});
});
