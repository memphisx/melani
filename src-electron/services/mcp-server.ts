import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { McpCredential, McpServerInfo, McpToolCall, McpToolDef, McpToolResult } from '../../src-shared/host-api';

/**
 * Thin MCP transport: exposes tools whose definitions AND implementations live
 * in the renderer. Main only relays calls (mcp:call) and results (mcp:result).
 * Every assistant gets its own bearer token; calls are tagged with the assistant
 * they came from so the UI can enforce per-project access.
 */
export function createMcpService(emitCall: (c: McpToolCall) => void) {
  let httpServer: http.Server | null = null;
  let info: McpServerInfo | null = null;
  let tools: McpToolDef[] = [];
  /** token -> agentId */
  const tokens = new Map<string, string>();
  const pending = new Map<string, (r: McpToolResult) => void>();

  function buildServer(agentId: string) {
    const server = new Server({ name: 'markdown-master', version: '0.1.0' }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, () => ({ tools }));
    server.setRequestHandler(CallToolRequestSchema, async (req) => {
      const callId = randomUUID();
      const result = await new Promise<McpToolResult>((resolve) => {
        pending.set(callId, resolve);
        emitCall({ callId, agentId, tool: req.params.name, args: req.params.arguments ?? {} });
        setTimeout(() => {
          if (pending.delete(callId)) resolve({ callId, ok: false, error: 'Editor did not respond in time' });
        }, 120_000);
      });
      const text = result.ok
        ? typeof result.result === 'string' ? result.result : JSON.stringify(result.result, null, 2)
        : (result.error ?? 'Unknown error');
      return { content: [{ type: 'text' as const, text }], isError: !result.ok };
    });
    return server;
  }

  return {
    async start({ tools: defs }: { tools: McpToolDef[] }): Promise<McpServerInfo> {
      tools = defs;
      if (info) return info;
      httpServer = http.createServer((req, res) => {
        const auth = req.headers.authorization ?? '';
        const agentId = auth.startsWith('Bearer ') ? tokens.get(auth.slice(7)) : undefined;
        if (!agentId) {
          res.writeHead(401).end();
          return;
        }
        if (!req.url?.startsWith('/mcp')) {
          res.writeHead(404).end();
          return;
        }
        // Stateless: fresh server+transport per request.
        const server = buildServer(agentId);
        const transport = new StreamableHTTPServerTransport({} as ConstructorParameters<typeof StreamableHTTPServerTransport>[0]);
        res.on('close', () => {
          void transport.close();
          void server.close();
        });
        void server.connect(transport).then(() => transport.handleRequest(req, res));
      });
      await new Promise<void>((r) => httpServer!.listen(0, '127.0.0.1', r));
      const { port } = httpServer.address() as AddressInfo;
      info = { url: `http://127.0.0.1:${port}/mcp` };
      return info;
    },
    /** New token for an assistant; any previous token of that assistant stops working. */
    issueToken({ agentId }: { agentId: string }): McpCredential {
      if (!info) throw new Error('MCP server not started');
      for (const [t, a] of tokens) if (a === agentId) tokens.delete(t);
      const token = randomBytes(32).toString('hex');
      tokens.set(token, agentId);
      return { url: info.url, token };
    },
    revokeToken({ agentId }: { agentId: string }) {
      for (const [t, a] of tokens) if (a === agentId) tokens.delete(t);
    },
    result(r: McpToolResult) {
      pending.get(r.callId)?.(r);
      pending.delete(r.callId);
    },
    async stop() {
      await new Promise<void>((r) => (httpServer ? httpServer.close(() => r()) : r()));
      httpServer = null;
      info = null;
      tokens.clear();
    },
  };
}
