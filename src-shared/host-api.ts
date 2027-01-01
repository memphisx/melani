/**
 * HostApi — the ONLY boundary between the UI and the native host.
 * The renderer never imports Electron/Node. A future KlainMainLang host only
 * needs to provide a `HostBridge` (invoke + on) that speaks the same channels.
 * All payloads must be plain JSON.
 */

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
}

export interface FileStat {
  path: string;
  isDir: boolean;
  size: number;
  mtimeMs: number;
}

export type WatchEventType = 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir';
export interface WatchEvent {
  watchId: string;
  type: WatchEventType;
  path: string;
}

export interface SpawnOptions {
  cwd?: string;
  env?: Record<string, string>;
}
export interface ProcessOutput {
  pid: string;
  stream: 'stdout' | 'stderr';
  data: string;
}
export interface ProcessExit {
  pid: string;
  code: number | null;
  error?: string;
}

export interface McpToolCall {
  callId: string;
  /** which assistant's token authenticated this call */
  agentId: string;
  tool: string;
  args: Record<string, unknown>;
}
export interface McpToolResult {
  callId: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}
export interface McpToolDef {
  name: string;
  description: string;
  /** JSON schema of the input */
  inputSchema: Record<string, unknown>;
}
export interface McpServerInfo {
  url: string;
}
export interface McpCredential {
  url: string;
  /** bearer token bound to exactly one assistant */
  token: string;
}

export interface AppPaths {
  home: string;
  userData: string;
}

export interface GitRevision { commit: string; ts: number; subject: string }

/** Channel map: request → response. Single source of truth for both sides. */
export interface HostChannels {
  'git:branches': [{path:string},{name:string;current:boolean}[]];
  'git:change': [{path:string;action:'create'|'switch'|'commit';value:string},void];
  'git:history': [{ path: string }, GitRevision[]];
  'git:revision': [{ path: string; commit: string }, string];
  'backup:entries': [{root:string},string[]];
  'backup:project': [{root:string;folder:string;restore:boolean;drafts?:Uint8Array;selection?:string[];retain?:number;incremental?:boolean}, {path:string;skipped:number;reused:number;expired:number;retentionFailed:boolean}];
  'fs:readFile': [{ path: string }, string];
  /** expected is the last read revision, null for exclusive creation, omitted for confirmed Save As. */
  'fs:writeFile': [{ path: string; content: string; expected?: string | null }, void];
  'fs:stat': [{ path: string }, FileStat | null];
  'fs:readDir': [{ path: string }, FileNode[]];
  'fs:rename': [{ from: string; to: string }, void];
  'fs:renameFiles': [{ moves: { from: string; to: string }[] }, void];
  'fs:trash': [{ path: string }, void];
  'fs:mkdir': [{ path: string }, void];
  'watch:start': [{ path: string }, string];
  'watch:stop': [{ watchId: string }, void];
  'dialog:openFile': [void, string | null];
  'dialog:openFolder': [void, string | null];
  'dialog:saveAs': [{ defaultPath?: string; filters?: { name: string; extensions: string[] }[] }, string | null];
  /** write binary content (exports) */
  /** copy a file; fails if `to` exists */
  'fs:copy': [{ from: string; to: string }, void];
  'fs:writeBytes': [{ path: string; data: Uint8Array }, void];
  /** print a standalone HTML page to PDF; `baseDir` resolves relative images */
  'export:pdf': [{ html: string; path: string; baseDir?: string }, void];
  'process:spawn': [{ cmd: string; args: string[]; opts?: SpawnOptions }, string];
  'process:stdin': [{ pid: string; data: string; end?: boolean }, void];
  'process:kill': [{ pid: string }, void];
  'assistant:protect': [{input:string;decrypt:boolean},string];
  'assistant:keyPage': [{type:keyof typeof import('./key-pages').keyPages},void];
  'codex:setup': [void, void];
  'claude:setup': [void, void];
  'claude:keyOverride': [void, boolean];
  'process:which': [{ cmd: string }, string | null];
  'mcp:start': [{ tools: McpToolDef[] }, McpServerInfo];
  'mcp:issueToken': [{ agentId: string }, McpCredential];
  'mcp:revokeToken': [{ agentId: string }, void];
  'mcp:stop': [void, void];
  'mcp:result': [McpToolResult, void];
  'app:paths': [void, AppPaths];
  'app:setTitle': [{ title: string }, void];
  /** Frameless window controls (the app toolbar is the title bar). */
  'window:minimize': [void, void];
  'window:toggleMaximize': [void, void];
  'window:close': [void, void];
  'window:isMaximized': [void, boolean];
  /** Clipboard/editing commands on the focused element (works for paste, which the page alone may not do). */
  'edit:command': [{ cmd: 'cut' | 'copy' | 'paste' | 'selectAll' }, void];
  /** 'darwin' | 'win32' | 'linux' … so the renderer can pick conventions. */
  'app:updates': [{ start: boolean }, boolean];
  'app:platform': [void, string];
}

/** Events pushed from host to UI. */
export interface HostEvents {
  'watch:event': WatchEvent;
  'process:output': ProcessOutput;
  'process:exit': ProcessExit;
  'mcp:call': McpToolCall;
  'window:maximized': boolean;
}

export type Channel = keyof HostChannels;
export type Req<C extends Channel> = HostChannels[C][0];
export type Res<C extends Channel> = HostChannels[C][1];

/** Minimal transport each host must provide. */
export interface HostBridge {
  invoke(channel: string, payload: unknown): Promise<unknown>;
  on(event: string, cb: (payload: unknown) => void): () => void;
  /** absolute path of a file dropped from the OS ('' when the host can't tell) */
  pathForFile?(file: File): string;
}

/** Local images are shown through this scheme: `mm-file://local/<encoded absolute path>`. Images only. */
export const LOCAL_FILE_SCHEME = 'mm-file';
export const localFileUrl = (absPath: string) => `${LOCAL_FILE_SCHEME}://local/${encodeURIComponent(absPath)}`;

export const BRIDGE_GLOBAL = 'mmHost';
