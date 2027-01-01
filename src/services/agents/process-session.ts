import { host } from '@/boot/host';
import type { SpawnOptions } from 'src-shared/host-api';

/** A spawned CLI with line-buffered stdout, over the generic HostApi process channel. */
export class ProcessSession {
  pid: string | null = null;
  private buf = '';
  private offOut?: () => void;
  private offExit?: () => void;

  constructor(
    private onLine: (line: string) => void,
    private onStderr: (text: string) => void,
    private onExit: (code: number | null, error?: string) => void,
  ) {}

  async start(cmd: string, args: string[], opts?: SpawnOptions) {
    const resolved = (await host.call('process:which', { cmd })) ?? cmd;
    this.offOut = host.on('process:output', (o) => {
      if (o.pid !== this.pid) return;
      if (o.stream === 'stderr') return this.onStderr(o.data);
      this.buf += o.data;
      let i: number;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (line) this.onLine(line);
      }
    });
    this.offExit = host.on('process:exit', (e) => {
      if (e.pid !== this.pid) return;
      if (this.buf.trim()) this.onLine(this.buf.trim());
      this.buf = '';
      this.dispose();
      this.onExit(e.code, e.error);
    });
    try {
      this.pid = await host.call('process:spawn', { cmd: resolved, args, ...(opts ? { opts } : {}) });
    } catch(error) {
      this.dispose();
      throw error;
    }
  }

  write(data: string, end = false) {
    if (!this.pid) throw new Error('Process not running');
    return host.call('process:stdin', { pid: this.pid, data, end });
  }

  kill() {
    if (this.pid) void host.call('process:kill', { pid: this.pid });
  }

  get running() {
    return this.pid !== null;
  }

  private dispose() {
    this.offOut?.();
    this.offExit?.();
    this.pid = null;
  }
}
