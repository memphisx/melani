import { propose } from './agents/assistance';
import type { McpToolDef } from 'src-shared/host-api';
import { host } from '@/boot/host';
import { useDocumentsStore } from '@/stores/documents';
import { useAnnotationsStore } from '@/stores/annotations';
import { useWorkspaceStore } from '@/stores/workspace';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import { locatePlainText } from './anchor';

/**
 * Editor tools exposed to agents. Used both by the MCP server (Claude Code, Hermes CLI)
 * and directly as function-calling tools (Ollama, OpenAI-compatible APIs).
 * Implementations live here in the UI layer, so they move with the frontend.
 */
const docId = { type: 'string', description: 'Document id (absolute path). Defaults to the active document.' };

export const TOOL_DEFS: McpToolDef[] = [
  {
    name: 'list_documents',
    description: 'List documents open in the editor, with which one is active and whether it has unsaved changes.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_document',
    description: 'Get the full markdown of an open document (the live editor buffer, including unsaved changes).',
    inputSchema: { type: 'object', properties: { id: docId } },
  },
  {
    name: 'get_selection',
    description: 'Get the text the user currently has selected in the editor.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'list_annotations',
    description: 'List notes the user attached to passages of a document, with the annotated text.',
    inputSchema: {
      type: 'object',
      properties: { id: docId, status: { type: 'string', enum: ['open', 'resolved', 'all'], default: 'open' } },
    },
  },
  {
    name: 'get_annotation',
    description: 'Get one annotation: the annotated text, the note, its offsets and surrounding context.',
    inputSchema: { type: 'object', properties: { annotationId: { type: 'string' } }, required: ['annotationId'] },
  },
  {
    name: 'apply_edit',
    description:
      'Replace text in a document. Either pass annotationId to replace exactly the annotated passage, ' +
      'or pass `find` (must match exactly once) to replace that text. The user can review/undo it.',
    inputSchema: {
      type: 'object',
      properties: {
        id: docId,
        annotationId: { type: 'string' },
        find: { type: 'string' },
        replace: { type: 'string' },
      },
      required: ['replace'],
    },
  },
  {
    name: 'replace_document',
    description: 'Replace the entire markdown of a document. Use only for large rewrites.',
    inputSchema: { type: 'object', properties: { id: docId, content: { type: 'string' } }, required: ['content'] },
  },
  {
    name: 'resolve_annotation',
    description: 'Mark an annotation as handled.',
    inputSchema: { type: 'object', properties: { annotationId: { type: 'string' } }, required: ['annotationId'] },
  },
  {
    name: 'list_project_files',
    description: 'List markdown files in the open project folder.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'open_document',
    description: 'Open a markdown file of the project in the editor so it can be read and edited.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
];

type Args = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function targetDoc(args: Args) {
  const docs = useDocumentsStore();
  const id = str(args.id);
  const found = id ? docs.get(id) : docs.active;
  const d = found && visible(found) ? found : undefined;
  if (!d) throw new Error(id ? `Document ${id} is not open. Use open_document first.` : 'No active document.');
  return d;
}

async function findAnnotation(annotationId: string) {
  const docs = useDocumentsStore();
  const annos = useAnnotationsStore();
  for (const d of docs.docs.filter(visible)) {
    const before = d.content;
    const a = (await annos.listForPath(d.id, before)).find((x) => x.id === annotationId);
    if (a && (d.content !== before || !visible(d))) throw new Error('Document changed while locating the annotation.');
    if (a) return { doc: d, a };
  }
  throw new Error(`Annotation ${annotationId} not found in any open document.`);
}

function insideProject(p: string) {
  const root = useWorkspaceStore().root;
  return !!root && (p === root || p.startsWith(root + '/') || p.startsWith(root + '\\'));
}

/**
 * Every tool call is attributed to an assistant. It is refused unless that assistant is
 * active and connected to the current project, and it can only reach that project's files.
 */
function authorize(agentId: string) {
  const settings = useSettingsStore();
  const ws = useWorkspaceStore();
  const agent = settings.activeAgents.find((a) => a.id === agentId);
  if (!agent) throw new Error('This assistant is disabled or no longer configured in Melani.');
  if (!settings.binding(ws.root)?.allowed.includes(agentId)) {
    throw new Error(`“${agent.name}” is not connected to the current project, so it cannot access its documents.`);
  }
}

/** Documents visible to assistants: the project's files, or loose files when no project is open. */
function visible(d: { id: string; path: string | null }) {
  const root = useWorkspaceStore().root;
  return root ? !!d.path && insideProject(d.path) : true;
}

const reviewTools = new Set(['list_documents','get_document','get_selection','list_annotations','get_annotation','list_project_files']);
function permitted(name: string) {
  return !useSettingsStore().s.readOnlyTools || reviewTools.has(name);
}
function checkTool(name:string, agentId:string) {
  authorize(agentId);
  if (!permitted(name)) throw new Error('Melani editor tools are read-only. Suggest changes in chat.');
}

const generations = new Map<string,number>();
export function cancelToolCalls(agentId:string) {
  generations.set(agentId,(generations.get(agentId) ?? 0)+1);
  revokeMcpCredential(agentId);
}
export async function runTool(name: string, args: Args, agentId: string, signal?:AbortSignal): Promise<unknown> {
  checkTool(name, agentId);
  const generation = generations.get(agentId);
  const root = useWorkspaceStore().root;
  function check() {
    signal?.throwIfAborted();
    if (generation !== generations.get(agentId) || useWorkspaceStore().root !== root) throw new Error('Request cancelled.');
    checkTool(name,agentId);
  }
  check();
  return runAuthorized(name, args, agentId, check);
}

async function runAuthorized(name: string, args: Args, agentId: string, check:()=>void): Promise<unknown> {
  const docs = useDocumentsStore();
  const annos = useAnnotationsStore();
  switch (name) {
    case 'list_documents':
      return docs.docs.filter(visible).map((d) => ({
        id: d.id, name: d.name, path: d.path, active: d.id === docs.activeId, unsaved: docs.isDirty(d),
      }));

    case 'get_document': {
      const d = targetDoc(args);
      return d.content;
    }

    case 'get_selection':
      return docs.active && visible(docs.active) ? (useUiStore().activeEditor?.getSelection()?.text ?? '') : '';

    case 'list_annotations': {
      const d = targetDoc(args);
      const status = str(args.status) ?? 'open';
      const list = await annos.listForPath(d.id, d.content);
      return list
        .filter((a) => status === 'all' || a.status === status)
        .map((a) => ({ id: a.id, text: a.exact, note: a.note, status: a.status, found: !!a.range }));
    }

    case 'get_annotation': {
      const { doc, a } = await findAnnotation(String(args.annotationId));
      const r = a.range;
      return {
        id: a.id, documentId: doc.id, text: a.exact, note: a.note, status: a.status,
        start: r?.start ?? null, end: r?.end ?? null,
        before: r ? doc.content.slice(Math.max(0, r.start - 300), r.start) : null,
        after: r ? doc.content.slice(r.end, r.end + 300) : null,
        warning: r ? undefined : 'Annotated text no longer exists in the document',
      };
    }

    case 'apply_edit': {
      const replace = String(args.replace ?? '');
      let d, range;
      if (str(args.annotationId)) {
        const found = await findAnnotation(String(args.annotationId));
        d = found.doc;
        range = found.a.range;
        if (!range) throw new Error('Annotated text no longer exists; use find instead.');
      } else {
        d = targetDoc(args);
        const find = str(args.find);
        if (!find) throw new Error('Pass either annotationId or find.');
        const first = d.content.indexOf(find);
        if (first < 0) {
          range = locatePlainText(d.content, find);
          if (!range) throw new Error('`find` text not found in the document.');
        } else {
          if (d.content.indexOf(find, first + 1) >= 0) throw new Error('`find` matches more than once; include more context.');
          range = { start: first, end: first + find.length };
        }
      }
      const next = d.content.slice(0, range.start) + replace + d.content.slice(range.end);
      check();
      if (useSettingsStore().s.previewEdits) return propose({agent:agentId,root:useWorkspaceStore().root,
        doc:d.id,name:d.name,before:d.content,start:range.start,end:range.end,replacement:replace});
      await docs.replaceContent(d.id, next, 'agent', 'Assistant edit',check);
      return `Edited ${d.name} (${range.end - range.start} chars → ${replace.length} chars). Unsaved; the user will review.`;
    }

    case 'replace_document': {
      const d = targetDoc(args);
      check();
      if (useSettingsStore().s.previewEdits) return propose({agent:agentId,root:useWorkspaceStore().root,
        doc:d.id,name:d.name,before:d.content,start:0,end:d.content.length,replacement:String(args.content ?? '')});
      await docs.replaceContent(d.id, String(args.content ?? ''), 'agent', 'Assistant rewrite',check);
      return `Replaced ${d.name}.`;
    }

    case 'resolve_annotation': {
      if (useSettingsStore().s.previewEdits) throw Error('The reviewer resolves notes in preview mode.');
      const { a } = await findAnnotation(String(args.annotationId));
      check();
      await annos.patch(a.id, { status: 'resolved' });
      return 'Resolved.';
    }

    case 'list_project_files': {
      const ws = useWorkspaceStore();
      if (!ws.root) return 'No project folder is open.';
      return { root: ws.root, files: await ws.listFiles() };
    }

    case 'open_document': {
      const ws = useWorkspaceStore();
      const p = String(args.path);
      const root = ws.root;
      const existing = docs.get(p);
      if (existing ? !visible(existing) : !root || !(await ws.listFiles(root)).includes(p)) {
        throw new Error('Choose a document from list_project_files or list_documents.');
      }
      if (ws.root !== root) throw new Error('Project changed.');
      check();
      const d = await docs.open(p);
      return { id: d.id, name: d.name };
    }

    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

/** Starts the MCP server (once) and answers tool calls relayed by the host. */
let server: Promise<{ url: string }> | null = null;
export function ensureMcpServer() {
  if (!server) {
    host.on('mcp:call', (c) => {
      runTool(c.tool, c.args, c.agentId).then(
        (result) => host.call('mcp:result', { callId: c.callId, ok: true, result }),
        (e: unknown) => host.call('mcp:result', { callId: c.callId, ok: false, error: (e as Error).message }),
      );
    });
    server = host.call('mcp:start', { tools: TOOL_DEFS });
  }
  return server;
}

/** A fresh MCP credential for one assistant (rotates: its previous token stops working). */
export async function mcpCredential(agentId: string) {
  await ensureMcpServer();
  return host.call('mcp:issueToken', { agentId });
}

export function revokeMcpCredential(agentId: string) {
  if (server) void host.call('mcp:revokeToken', { agentId });
}

/** Same tools in OpenAI/Ollama function-calling format. */
export const openAiTools = () =>
  TOOL_DEFS.filter(t => permitted(t.name)).map((t) => ({ type: 'function' as const, function: { name: t.name, description: t.description, parameters: t.inputSchema } }));

