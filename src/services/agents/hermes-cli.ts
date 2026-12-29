import type { AgentContext, AgentProvider, ChatEvent } from './types';
import { ProcessSession } from './process-session';
import type { AgentProfile } from './types';
import { mcpCredential, revokeMcpCredential } from '../mcp-tools';

/**
 * Hermes Agent (Nous Research) CLI. Runs one non-interactive query per turn and
 * streams stdout as text. The MCP server URL/token are exported as env vars so a
 * Hermes `mcp_servers` config entry can point at the editor.
 */
export class HermesCliProvider implements AgentProvider {
  constructor(private profile: () => AgentProfile) {}
  get id() { return this.profile().id; }
  get label() { return this.profile().name; }
  private proc: ProcessSession | null = null;

  async send(message: string, ctx: AgentContext, onEvent: (e: ChatEvent) => void) {
    const s = this.profile();
    const mcp = await mcpCredential(s.id);
    const transcript = ctx.history.map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`).join('\n\n');
    const prompt = `${ctx.systemPrompt}\n\n${transcript ? transcript + '\n\n' : ''}User: ${message}`;
    let stderr = '';
    await new Promise<void>((resolve) => {
      this.proc = new ProcessSession(
        (line) => onEvent({ type: 'text', text: line + '\n' }),
        (t) => (stderr += t),
        (code, error) => {
          if (error || code) onEvent({ type: 'error', message: error ?? `Hermes exited with code ${code}. ${stderr.slice(-600)}` });
          onEvent({ type: 'done' });
          this.proc = null;
          resolve();
        },
      );
      this.proc
        .start(s.binary || 'hermes', ['chat', '-q', prompt], {
          ...(ctx.cwd ? { cwd: ctx.cwd } : {}),
          env: { MARKDOWN_MASTER_MCP_URL: mcp.url, MARKDOWN_MASTER_MCP_TOKEN: mcp.token },
        })
        .catch((e: unknown) => {
          onEvent({ type: 'error', message: (e as Error).message });
          resolve();
        });
    });
  }

  stop() {
    this.proc?.kill();
  }
  reset() {
    revokeMcpCredential(this.profile().id);
    this.stop();
  }
}
