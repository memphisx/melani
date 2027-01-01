import { acceptsModel } from './types';
import type { AgentContext, AgentProvider, ChatEvent } from './types';
import { openAiTools, runTool } from '../mcp-tools';
import {apiHeaders} from './discovery';
import {direct, directUrls, type AgentProfile } from './types';

import {cost,tokens,usage,recordUsage} from './meter';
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
  protected exact:{input?:number;output?:number}={};
  protected image='';
  protected review=false;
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
    this.review=!!ctx.reviewOnly;
    this.image=ctx.image??'';
    const messages: Msg[] = [
      { role: 'system', content: ctx.systemPrompt },
      ...ctx.history.map((t) => ({ role: t.role, content: t.text }) as Msg),
      { role: 'user', content: message },
    ];
    try {
      const p=this.profile();
      if (!acceptsModel(p, p.model)) throw Error('Choose an anthropic/claude- model from OpenRouter.');
      if(direct(p.type)&&(!p.apiKey.trim()||!p.model.trim()))throw Error('Open Settings → Assistants to enter your session API key and choose a model.');
      for (let i = 0; i < MAX_TOOL_ROUNDS; i++) {
        const estimate=tokens(JSON.stringify(messages))+ (this.image?1500:0);
        if(p.budget && usage(p).usd+cost(p,estimate,512)>=p.budget){
          if(!window.confirm('This request may exceed your monthly warning of $'+p.budget+'. Costs are estimates. Continue?'))throw Error('Stopped at your spending warning.');
        }
        this.exact={};
        const { text, calls, rawCalls } = await this.round(messages, signal, (t) => {
          if (!signal.aborted) onEvent({ type: 'text', text: t });
        },
        );
        signal.throwIfAborted();
        recordUsage(p,this.exact.input??estimate,this.exact.output??tokens(text+JSON.stringify(rawCalls)),this.exact.input==null||this.exact.output==null);
        if(this.review&&calls.length)throw Error('Tool calls are disabled for writing reviews.');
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
      body: JSON.stringify({ model:s.model, messages:this.image?messages.map((m,i)=>i===messages.length-1?{...m,images:[this.image.split(',')[1]]}:m):messages,tools:this.review?undefined:openAiTools(),stream:true }),
    });
    let text = '';
    const rawCalls: unknown[] = [];
    const calls: ToolCall[] = [];
    for await (const chunk of ndjson(res)) {
      const counts=chunk as {prompt_eval_count?:number;eval_count?:number};
      if(counts.prompt_eval_count!=null&&counts.eval_count!=null)this.exact={input:counts.prompt_eval_count,output:counts.eval_count};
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
    const base=direct(s.type)?directUrls[s.type]:s.url.trim().replace(/\/+$/, '');
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...apiHeaders(s),
      },redirect:'error',credentials:'omit',
      body: JSON.stringify({model:s.model,messages:this.image?messages.map((m,i)=>i===messages.length-1?{role:'user',content:[{type:'text',text:m.content},{type:'image_url',image_url:{url:this.image}}]}:m):messages, tools:this.review?undefined:openAiTools(),stream:true,...(direct(s.type)?{stream_options:{include_usage:true}}:{})}),
    });
    let text = '';
    const acc = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of ndjson(res, true)) {
      const counts=(chunk as {usage?:{prompt_tokens:number;completion_tokens:number}}).usage;
      if(counts)this.exact={input:counts.prompt_tokens,output:counts.completion_tokens};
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

// Anthropic requires one user turn containing all tool results from the preceding response.
export class AnthropicProvider extends ToolLoopProvider {
  protected toolMessage(call:ToolCall,output:string):Msg{
    return {role:'tool',tool_call_id:call.id,content:output};
  }
  protected async round(messages:Msg[],signal:AbortSignal,onText:(text:string)=>void){
    const p=this.profile();
    const turns:{role:string;content:unknown[]}[]=[];
    for(const m of messages){
      if(m.role==='system')continue;
      if(m.role==='tool'){
        if(turns.at(-1)?.role!=='user')turns.push({role:'user',content:[]});
        turns.at(-1)!.content.push({type:'tool_result',tool_use_id:m.tool_call_id,content:m.content});
      }else{
        const content:unknown[]=m.content?[{type:'text',text:m.content}]:[];
        if(m.role==='assistant')content.push(...(m.tool_calls??[]));
        if(content.length)turns.push({role:m.role,content});
      }
    }
    if(this.image)turns.at(-1)!.content.push({type:'image',source:{type:'base64',media_type:this.image.slice(5,this.image.indexOf(';')),data:this.image.split(',')[1]}});
    const tools=this.review?undefined:openAiTools().map(({function:f})=>({name:f.name,description:f.description,input_schema:f.parameters}));
    const res=await fetch(directUrls.anthropic+'/messages',{
      method:'POST',signal,redirect:'error',credentials:'omit',
      headers:{'Content-Type':'application/json',...apiHeaders(p)},
      body:JSON.stringify({model:p.model,system:messages[0]?.content||undefined,messages:turns,tools,stream:true,max_tokens:4096})
    });
    const calls:ToolCall[]=[];
    const pending=new Map<number,{id:string;name:string;json:string}>();
    let text='',finished=false;
    for await(const record of ndjson(res,true)){
      const event=record as {type:string;index:number;content_block?:{type:string;name:string;id:string};delta?:{text?:string;partial_json?:string;stop_reason?:string}};
      const counts=record as {message?:{usage?:{input_tokens:number}};usage?:{output_tokens:number}};
      if(counts.message?.usage)this.exact.input=counts.message.usage.input_tokens;
      if(counts.usage)this.exact.output=counts.usage.output_tokens;
      const block=event.content_block;
      if(event.type==='content_block_start'&&block?.type==='tool_use')pending.set(event.index,{id:block.id,name:block.name,json:''});
      const call=pending.get(event.index);
      if(event.type==='content_block_delta'){
        if(event.delta?.text){text+=event.delta.text;onText(event.delta.text);}
        if(call)call.json+=event.delta?.partial_json??'';
      }
      if(event.type==='content_block_stop'&&call){
        calls.push({id:call.id,name:call.name,args:JSON.parse(call.json||'{}')});
        pending.delete(event.index);
      }
      if(event.delta?.stop_reason==='max_tokens')throw Error('Claude reached the response limit. Try a shorter passage.');
      if(event.type==='message_stop')finished=true;
    }
    if(!finished||pending.size)throw Error('Incomplete Claude response. No pending edits were applied.');
    return {text,calls,rawCalls:calls.map(c=>({type:'tool_use',name:c.name,id:c.id,input:c.args}))};
  }
}
