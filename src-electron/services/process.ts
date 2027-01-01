import { spawn, type ChildProcess } from 'node:child_process';
import { promises as fsp, constants } from 'node:fs';
import path from 'node:path';
import type { ProcessExit, ProcessOutput, SpawnOptions } from '../../src-shared/host-api';

/** Generic child-process service. Agent-specific logic lives in the renderer. */
export function createProcessService(
  emitOut: (o: ProcessOutput) => void,
  emitExit: (e: ProcessExit) => void,
) {
  const procs = new Map<string, ChildProcess>();
  let seq = 0;

  return {
    spawn: ({ cmd, args, opts }: { cmd: string; args: string[]; opts?: SpawnOptions }) => {
      const pid = `p${++seq}`;
      const child = spawn(cmd, args, {
        cwd: opts?.cwd,
        env: { ...process.env, ...(opts?.env ?? {}) },
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      procs.set(pid, child);
      child.stdout?.setEncoding('utf8').on('data', (data: string) => emitOut({ pid, stream: 'stdout', data }));
      child.stderr?.setEncoding('utf8').on('data', (data: string) => emitOut({ pid, stream: 'stderr', data }));
      child.on('error', (err) => {
        procs.delete(pid);
        emitExit({ pid, code: null, error: err.message });
      });
      // Status commands may print their last line just before exiting.
      child.on('close', (code) => {
        if (!procs.has(pid)) return;
        procs.delete(pid);
        emitExit({ pid, code });
      });
      return pid;
    },
    stdin: ({ pid, data, end }: { pid: string; data: string; end?: boolean }) => {
      const c = procs.get(pid);
      if (!c?.stdin) throw new Error(`No process ${pid}`);
      c.stdin.write(data);
      if (end) c.stdin.end();
    },
    kill: ({ pid }: { pid: string }) => {
      procs.get(pid)?.kill();
    },
    which: async ({ cmd }: { cmd: string }) => {
      if (path.isAbsolute(cmd)) return (await exists(cmd)) ? cmd : null;
      const dirs = (process.env.PATH ?? '').split(path.delimiter).concat(extraPaths());
      const exts = process.platform === 'win32' ? ['.exe', '.cmd', ''] : [''];
      for (const d of dirs) for (const e of exts) {
        const full = path.join(d, cmd + e);
        if (await exists(full)) return full;
      }
      return null;
    },
    killAll: () => procs.forEach((c) => c.kill()),
  };
}

async function exists(p: string) {
  try {
    await fsp.access(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** GUI apps on macOS don't inherit the shell PATH; add common install locations. */
function extraPaths() {
  const home = process.env.HOME ?? '';
  return [
    path.join(home, '.local/bin'),
    path.join(home, '.claude/local'),
    path.join(home, '.npm-global/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ];
}
