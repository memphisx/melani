import type { AgentContext, AgentProvider, ChatEvent } from './types';
import {Dialog} from 'quasar';
import {host} from '@/boot/host';
import {tr} from '../locale';
import { ProcessSession } from './process-session';
import { mcpCredential, revokeMcpCredential } from '../mcp-tools';
import type { AgentProfile } from './types';

const MCP_NAME = 'markdown-master';

/**
 * Claude Code via the local CLI in stream-json mode (no API key needed).
 * One long-lived process per conversation; each user turn is a JSON line on stdin.
 */
export class ClaudeCodeProvider implements AgentProvider {
  constructor(private profile: () => AgentProfile) {}
  get id() { return this.profile().id; }
  get label() { return this.profile().name; }
  private proc: ProcessSession | null = null;
  private sessionId: string | null = null;
  private emit: (e: ChatEvent) => void = () => undefined;
  private turnDone: (() => void) | null = null;
  private streamedText = false;
  private generation=0;
  private confirmedOverride=false;
  private stderr = '';

  async send(message: string, ctx: AgentContext, onEvent: (e: ChatEvent) => void) {
    const generation=this.generation;
    this.emit = onEvent;
    if(!this.proc?.running&&!this.confirmedOverride&&await host.call('claude:keyOverride')){
      if(generation!==this.generation)return;
      const approved=await new Promise<boolean>(resolve=>{
        Dialog.create({title:tr('Check Claude billing'),
          message:tr('An Anthropic API key is set on this computer. Claude Code may bill the API instead of your plan.'),
          ok:tr('Continue'),cancel:tr('Cancel')}).onOk(()=>resolve(true)).onDismiss(()=>resolve(false));
      });
      if(generation!==this.generation)return;
      if(!approved){onEvent({type:'error',message:tr('Cancelled before sending.')});return;}
      this.confirmedOverride=true;
    }
    if(generation!==this.generation)return;
    if (!this.proc?.running) await this.spawn(ctx);
    this.streamedText = false;
    const done = new Promise<void>((r) => (this.turnDone = r));
    await this.proc!.write(
      JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: message }] } }) + '\n',
    );
    await done;
  }

  private async spawn(ctx: AgentContext) {
    const s = this.profile();
    const mcp = await mcpCredential(s.id);
    const mcpConfig = {
      mcpServers: {
        [MCP_NAME]: { type: 'http', url: mcp.url, headers: { Authorization: `Bearer ${mcp.token}` } },
      },
    };
    const args = [
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--include-partial-messages',
      '--verbose',
      '--mcp-config', JSON.stringify(mcpConfig),
      '--allowedTools', `mcp__${MCP_NAME}`,
      // edits must go through the editor (history + review), not straight to disk
      '--disallowedTools', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit',
      '--append-system-prompt', ctx.systemPrompt,
    ];
    if (this.sessionId) args.push('--resume', this.sessionId);

    const env: Record<string, string> = {};
    if (s.configDir.trim()) env.CLAUDE_CONFIG_DIR = s.configDir.trim();

    this.stderr = '';
    this.proc = new ProcessSession(
      (line) => this.onLine(line),
      (t) => (this.stderr += t),
      (code, error) => {
        if (this.turnDone) {
          const msg = error ?? (code ? `Claude exited with code ${code}. ${this.stderr.slice(-600)}` : null);
          if (msg) this.emit({ type: 'error', message: msg });
          this.finishTurn();
        }
        this.proc = null;
      },
    );
    await this.proc.start(s.binary || 'claude', args, { ...(ctx.cwd ? { cwd: ctx.cwd } : {}), env });
  }

  private onLine(line: string) {
    let m: ClaudeMsg;
    try {
      m = JSON.parse(line) as ClaudeMsg;
    } catch {
      return;
    }
    switch (m.type) {
      case 'system':
        if (m.subtype === 'init' && m.session_id) {
          this.sessionId = m.session_id;
          this.emit({ type: 'session', sessionId: m.session_id, ...(m.model ? { model: m.model } : {}) });
        }
        break;
      case 'stream_event': {
        const ev = m.event;
        if (ev?.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
          this.streamedText = true;
          this.emit({ type: 'text', text: ev.delta.text });
        }
        break;
      }
      case 'assistant':
        for (const c of m.message?.content ?? []) {
          if (c.type === 'text' && !this.streamedText && c.text) this.emit({ type: 'text', text: c.text });
          if (c.type === 'tool_use') this.emit({ type: 'tool_use', id: c.id!, name: c.name!, input: c.input });
        }
        this.streamedText = false;
        break;
      case 'user':
        for (const c of m.message?.content ?? []) {
          if (c.type === 'tool_result') {
            const output = Array.isArray(c.content)
              ? c.content.map((x) => (x as { text?: string }).text ?? '').join('\n')
              : String(c.content ?? '');
            this.emit({ type: 'tool_result', id: c.tool_use_id!, output, isError: !!c.is_error });
          }
        }
        break;
      case 'result':
        if (m.is_error && m.result) this.emit({ type: 'error', message: String(m.result) });
        this.emit({ type: 'done', ...(m.total_cost_usd !== undefined ? { costUsd: m.total_cost_usd } : {}) });
        this.finishTurn();
        break;
    }
  }

  private finishTurn() {
    this.turnDone?.();
    this.turnDone = null;
  }

  stop() {
    this.generation++;
    // Killing ends the turn; the session resumes from sessionId on the next message.
    this.proc?.kill();
  }

  reset() {
    this.generation++;
    this.confirmedOverride=false;
    revokeMcpCredential(this.profile().id);
    this.proc?.kill();
    this.proc = null;
    this.sessionId = null;
  }
}

interface ClaudeContent {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}
interface ClaudeMsg {
  type: string;
  subtype?: string;
  session_id?: string;
  model?: string;
  message?: { content?: ClaudeContent[] };
  event?: { type: string; delta?: { type: string; text?: string } };
  is_error?: boolean;
  result?: unknown;
  total_cost_usd?: number;
}
