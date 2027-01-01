import { ProcessSession } from './process-session';
import type { AgentProfile } from './types';

// Never surface or persist the CLI's raw output, which may include account details.
export function codexStatus(profile: AgentProfile, cwd?: string | null) {
  return new Promise<{ok:boolean; message:string}>(resolve => {
    let output = '';
    let done = false;
    const capture = (part: string) => { output = (output + part).slice(-4096); };
    const finish = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (code !== 0) return resolve({ok:false,message:'Check your Codex installation and sign in with ChatGPT.'});
      if (/logged in (with|using) (an? )?api key/i.test(output)) {
        return resolve({ok:!profile.chatGPTOnly,message:'Codex is using an API key. API charges apply. Sign in with ChatGPT to use your plan.'});
      }
      if (/logged in (with|using) chatgpt/i.test(output)) {
        return resolve({ok:true,message:'Signed in with ChatGPT through Codex. Plan limits apply.'});
      }
      resolve({ok:false,message:'Could not verify the Codex sign-in method. Check your account before sending.'});
    };
    const session = new ProcessSession(capture, capture, finish);
    const timer = setTimeout(() => { session.kill(); finish(null); }, 15000);
    void session.start(profile.binary || 'codex', ['login','status'], cwd ? {cwd} : undefined)
      .then(() => { if (done && session.running) session.kill(); })
      .catch(() => finish(null));
  });
}
