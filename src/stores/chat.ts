import {Notify} from 'quasar';
import { instructions, proposals } from '@/services/agents/assistance';
import { LOOSE_FILES } from './settings';
import { defineStore } from 'pinia';
import { computed, reactive, ref, watch } from 'vue';
import type { AgentProvider, ChatEvent } from '@/services/agents/types';
import { typeInfo } from '@/services/agents/types';
import { createProvider } from '@/services/agents/registry';
import { askConnect, confirmSwitch } from '@/services/agents/guard';
import { withNoteContext, type NoteExcerpt } from '@/services/related';
import { cancelToolCalls } from '@/services/mcp-tools';
import { SYSTEM_PROMPT, REVIEW_PROMPT } from '@/services/agents/prompts';
import { useWorkspaceStore } from './workspace';
import { useDocumentsStore } from './documents';
import { useSettingsStore } from './settings';

export type Block =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; id: string; name: string; input: unknown; output?: string; isError?: boolean };

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  agentId: string;
  agentName: string;
  blocks: Block[];
  sources?:{name:string;path:string}[];
  error?: string;
  ts: number;
}

export const useChatStore = defineStore('chat', () => {
  const settings = useSettingsStore();
  const ws = useWorkspaceStore();
  const agentId = ref<string | null>(null);
  const messages = ref<ChatMessage[]>([]);
  const busy = ref(false);
  let running: {id:string;reply:ChatMessage} | undefined;
  const draft = ref('');
  function preview(prompt:string) {
    draft.value = [draft.value.trim(),prompt].filter(Boolean).join('\n\n');
  }
  watch(() => settings.s.readOnlyTools, () => invalidate());
  watch(() => ws.root, () => { draft.value = ''; proposals.value=[]; });
  const instances = new Map<string, AgentProvider>();

  const project = computed(() => ws.root);
  const binding = computed(() => settings.binding(project.value));
  const current = computed(() => settings.activeAgents.find((a) => a.id === agentId.value) ?? null);
  /** agents this project is connected to (and that are currently active) */
  const connected = computed(() =>
    settings.activeAgents.filter((a) => binding.value?.allowed.includes(a.id)),
  );

  // Follow the project's default agent when the project changes or settings change.
  watch(
    [project, binding, () => settings.activeAgents.map((a) => a.id).join()],
    ([proj, b], old) => {
      if (old && proj !== old[0]) newChat();
      const ok = b && settings.activeAgents.some((a) => a.id === b.defaultId) ? b.defaultId : null;
      if (!agentId.value || !connected.value.some((a) => a.id === agentId.value)) agentId.value = ok;
    },
    { immediate: true },
  );

  function provider(id: string): AgentProvider {
    let p = instances.get(id);
    if (!p) {
      p = createProvider(() => settings.agent(id)!);
      instances.set(id, p);
    }
    return p;
  }

  /** Select an agent, enforcing the project connection rules. Returns false if the user declined. */
  async function selectAgent(id: string): Promise<boolean> {
    const target = settings.agent(id);
    if (!target) return false;
    const b = binding.value;
    if (!b) {
      settings.setBinding(project.value, { allowed: [id], defaultId: id });
    } else if (!b.allowed.includes(id)) {
      const choice = await confirmSwitch(project.value, connected.value, target);
      if (!choice) return false;
      settings.setBinding(project.value, {
        allowed: choice === 'replace' ? [id] : [...b.allowed, id],
        defaultId: id,
      });
    } else {
      b.defaultId = id;
    }
    if (agentId.value !== id) newChat();
    agentId.value = id;
    return true;
  }

  /** Make sure the current project is connected to an agent before any content is shared. */
  async function ensureAgent(): Promise<string | null> {
    if (!settings.s.aiEnabled || !settings.activeAgents.length) return null;
    if (agentId.value && binding.value?.allowed.includes(agentId.value)) return agentId.value;
    const id = await askConnect(project.value, settings.activeAgents);
    return id && (await selectAgent(id)) ? id : null;
  }

  function contextNote(): string {
    const d = useDocumentsStore().active;
    return d ? `\n\nThe active document is "${d.name}" (id: ${d.id}).` : '';
  }

  async function send(text: string, notes: NoteExcerpt[] = [], sources:{name:string;path:string}[]=[]) {
    if (busy.value || !text.trim()) return;
    const recipient = agentId.value;
    const document = useDocumentsStore().activeId;
    const id = await ensureAgent();
    if (!id || busy.value) return;
    if (notes.length && (id !== recipient || agentId.value !== id || useDocumentsStore().activeId !== document)) return;
    const profile = settings.agent(id)!;
    if(profile.sealedKey&&!profile.apiKey){
      try{await (await import('@/services/agents/vault')).unlock(profile)}
      catch{Notify.create('Cannot unlock key. Edit this assistant in Settings.');return}
      if(busy.value||settings.agent(id)!==profile||id!==agentId.value||document!==useDocumentsStore().activeId)return;
    }
    const guidance = instructions(settings.s.roles?.[id] ?? '',settings.s.instructions?.[project.value ?? LOOSE_FILES] ?? '');
    if (guidance) text = guidance+'\n\n'+text;
    const p = provider(id);
    const history = messages.value
      .filter((m) => m.agentId === id && !m.error)
      .map((m) => ({ role: m.role, text: m.blocks.flatMap((b) => (b.kind === 'text' ? [b.text] : [])).join('') }));

    const base = { agentId: id, agentName: profile.name, ts: Date.now() };
    messages.value.push({ id: crypto.randomUUID(), role: 'user', blocks: [{ kind: 'text', text }], ...base });
    const reply = reactive<ChatMessage>({ id: crypto.randomUUID(), role: 'assistant', blocks: [], ...(sources.length?{sources}:{}), ...base });
    messages.value.push(reply);
    const turn = running = {id,reply};
    busy.value = true;

    const onEvent = (e: ChatEvent) => {
      if (running !== turn) return;
      switch (e.type) {
        case 'text': {
          const last = reply.blocks[reply.blocks.length - 1];
          if (last?.kind === 'text') last.text += e.text;
          else reply.blocks.push({ kind: 'text', text: e.text });
          break;
        }
        case 'tool_use':
          reply.blocks.push({ kind: 'tool', id: e.id, name: e.name, input: e.input });
          break;
        case 'tool_result': {
          const b = reply.blocks.find((x) => x.kind === 'tool' && x.id === e.id);
          if (b && b.kind === 'tool') Object.assign(b, { output: e.output, isError: e.isError });
          break;
        }
        case 'error':
          reply.error = e.message;
          break;
        default:
          break;
      }
    };

    try {
      // Keep attachments out of replayed conversation history.
      await p.send(withNoteContext(text, notes), { cwd: project.value, history, systemPrompt: (settings.s.readOnlyTools ? REVIEW_PROMPT : SYSTEM_PROMPT) + contextNote() }, onEvent);
    } catch (e) {
      if (running === turn) reply.error = (e as Error).message;
    } finally {
      if (running === turn) { busy.value = false; running = undefined; }
    }
  }

  function stop() {
    if (!running) return;
    const {id,reply} = running;
    running = undefined;
    busy.value = false;
    reply.error = 'Stopped. Review any edits already applied.';
    cancelToolCalls(id);
    invalidate(id);
  }

  function newChat() {
    stop();
    for (const p of instances.values()) p.reset();
    messages.value = [];
  }

  /** Drop cached adapters (after an agent's settings changed). */
  function invalidate(id?: string) {
    for (const [k, p] of instances) {
      if (!id || k === id) {
        p.reset();
        instances.delete(k);
      }
    }
  }

  const meta = (id: string) => {
    const a = settings.agent(id);
    return a ? typeInfo(a.type) : { icon: 'smart_toy', color: 'grey' };
  };

  return { draft, preview, agentId, current, connected, binding, messages, busy, selectAgent, ensureAgent, send, stop, newChat, invalidate, meta };
});
