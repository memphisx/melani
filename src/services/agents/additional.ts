import { codexStatus } from './codex-auth';
import { ProcessSession } from './process-session';
import type { AgentContext, AgentProfile, AgentProvider, ChatEvent } from './types';
type Emit = (event: ChatEvent) => void;

export class CodexProvider implements AgentProvider {
  constructor(private profile: () => AgentProfile) {}
  get id() {
    return this.profile().id;
  }
  get label() {
    return this.profile().name;
  }
  private generation = 0;
  private session?: ProcessSession | undefined;
  async send(text: string, ctx: AgentContext, emit: Emit) {
    const p = {...this.profile()};
    const generation = ++this.generation;
    if (p.chatGPTOnly) {
      const status = await codexStatus(p, ctx.cwd);
      if (generation !== this.generation) return;
      if (!status.ok) return emit({type:'error', message:status.message});
    }
    await new Promise<void>((resolve, reject) => {
      const proc = (this.session = new ProcessSession(
        (line) => {
          if (proc === this.session) emit({ type: 'text', text: line + '\n' });
        },
        () => {},
        (code) => {
          if (proc === this.session) {
            this.session = undefined;
            emit(
              code === 0
                ? { type: 'done' }
                : { type: 'error', message: 'Codex failed. Check sign-in, project trust and plan limits.' },
            );
          }
          resolve();
        },
      ));
      const prompt = [
        'Act as a writing adviser. Reply with text only. Do not execute commands or change files.',
        ...ctx.history.map((m) => m.role + ': ' + m.text),
        text,
      ].join('\n\n');
      proc
        .start(
          p.binary || 'codex',
          ['exec', '--ephemeral', '--sandbox', 'read-only', '--skip-git-repo-check', '--color', 'never', '-'],
          ctx.cwd ? { cwd: ctx.cwd } : undefined,
        )
        .then(() => {
          if (this.session !== proc) {
            proc.kill();
            return;
          }
          return proc.write(prompt, true);
        })
        .catch((e) => {
          proc.kill();
          reject(e);
        });
    });
  }
  stop() {
    this.generation++;
    this.session?.kill();
    this.session = undefined;
  }
  reset() {
    this.stop();
  }
}

export const localModels = ['onnx-community/Qwen2.5-0.5B-Instruct', 'onnx-community/Qwen2.5-1.5B-Instruct'];
export function suggestedModel(ram: number) {
  return localModels[ram >= 8 ? 1 : 0]!;
}
export function deviceJob(
  model: string,
  input?: string | Float32Array,
  signal?: AbortSignal,
  progress?: (s: string) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const worker = new Worker(new URL('./inference.worker.ts', import.meta.url), { type: 'module' });
    const close = () => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => {
      close();
      reject(new Error('Stopped'));
    };
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort);
    worker.onerror = () => {
      close();
      reject(Error('On-device inference failed. Check available memory.'));
    };
    worker.onmessage = ({ data }) => {
      if (data.status) {
        progress?.(data.status);
        return;
      }
      close();
      if (data.missing) {
        try {localStorage.removeItem('mm.ready.'+model);} catch { /* Storage unavailable */ }
      }
      if (data.error) reject(Error(data.error));
      else resolve(data.text);
    };
    worker.postMessage({ model, input });
  });
}
export class DeviceProvider implements AgentProvider {
  constructor(private profile: () => AgentProfile) {}
  get id() {
    return this.profile().id;
  }
  get label() {
    return this.profile().name;
  }
  private controller?: AbortController;
  async send(text: string, ctx: AgentContext, emit: Emit) {
    const model = this.profile().model;
    if (!localModels.includes(model) || !localStorage.getItem('mm.ready.' + model))
      throw Error('Download the model in Settings → Assistants first.');
    const c = (this.controller = new AbortController());
    const prompt = [...ctx.history.slice(-4).map((t) => t.role + ': ' + t.text), text].join('\n').slice(-8000);
    const answer = await deviceJob(model, prompt, c.signal);
    emit({ type: 'text', text: answer });
    emit({ type: 'done' });
  }
  stop() {
    this.controller?.abort();
  }
  reset() {
    this.stop();
  }
}
