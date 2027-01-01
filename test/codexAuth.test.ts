import { expect, it, vi } from 'vitest';
import { CodexProvider } from '@/services/agents/additional';
import { newProfile } from '@/services/agents/types';

const fixture = vi.hoisted(() => ({ status:'', start:vi.fn(), write:vi.fn() }));
vi.mock('@/services/agents/process-session', () => ({
  ProcessSession: class {
    constructor(private line:(s:string)=>void, private stderr:(s:string)=>void, private end:(code:number)=>void) {}
    async start(cmd:string, args:string[], opts:unknown) {
      fixture.start(cmd,args,opts);
      if (args[0] === 'login') {
        this.stderr(fixture.status);
        this.end(0);
      }
    }
    write(text:string) { fixture.write(text); this.end(0); }
    kill() {}
  },
}));

it('rechecks the active account before each ChatGPT request in the project directory', async () => {
  const profile = {...newProfile('codex'), chatGPTOnly:true};
  const provider = new CodexProvider(() => profile);
  const emit = vi.fn();
  const send = () => provider.send('My draft',{cwd:'/project',history:[],systemPrompt:''},emit);
  fixture.status = 'Logged in using ChatGPT';
  await send();
  expect(fixture.start).toHaveBeenCalledWith('codex',['login','status'],{cwd:'/project'});
  expect(fixture.write).toHaveBeenCalledOnce();
  for (const status of ['Logged in using an API key: fixture-only','Unknown account']) {
    fixture.status = status;
    await send();
    expect(emit).toHaveBeenLastCalledWith(expect.objectContaining({type:'error'}));
    expect(fixture.write).toHaveBeenCalledOnce();
  }
  expect(JSON.stringify(emit.mock.calls)).not.toContain('fixture-only');
});
