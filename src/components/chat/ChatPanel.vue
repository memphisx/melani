<template>
  <div class="column no-wrap fit">
    <q-tabs v-model="tab" dense align="justify" class="mm-chat-tabs">
      <q-tab name="chat" icon="chat" :label="$t('Chat')" />
      <q-tab name="notes" icon="sticky_note_2" :label="`Notes`">
        <q-badge v-if="annos.open.length" color="primary" floating rounded>{{ annos.open.length }}</q-badge>
      </q-tab>
    </q-tabs>
    <q-separator />

    <q-tab-panels v-model="tab" class="col" keep-alive>
      <q-tab-panel name="chat" class="column no-wrap q-pa-none">
        <q-toolbar class="q-px-sm q-gutter-x-xs" style="min-height: 40px">
          <q-btn-dropdown flat dense no-caps align="left" class="col" :disable="chat.busy" content-class="mm-agent-menu">
            <template #label>
              <div class="row items-center no-wrap ellipsis">
                <template v-if="chat.current">
                  <q-avatar size="22px" :color="chat.meta(chat.current.id).color" text-color="white"
                    :icon="chat.meta(chat.current.id).icon" font-size="14px" class="q-mr-sm" />
                  <span class="ellipsis">{{ chat.current.name }}</span>
                </template>
                <span v-else class="mm-text-2">Choose an assistant…</span>
              </div>
            </template>
            <q-list dense style="min-width: 280px">
              <q-item-label v-if="chat.connected.length" header>Connected to this project</q-item-label>
              <AgentMenuItem v-for="a in chat.connected" :key="a.id" :agent="a" :active="a.id === chat.agentId" @click="chat.selectAgent(a.id)" />
              <template v-if="others.length">
                <q-item-label header>Other assistants <q-icon name="lock_open" size="14px" /></q-item-label>
                <AgentMenuItem v-for="a in others" :key="a.id" :agent="a" @click="chat.selectAgent(a.id)" />
              </template>
              <q-separator />
              <q-item v-close-popup clickable @click="ui.settingsOpen = true">
                <q-item-section avatar style="min-width: 32px"><q-icon name="settings" size="18px" /></q-item-section>
                <q-item-section>Manage assistants…</q-item-section>
              </q-item>
            </q-list>
          </q-btn-dropdown>
          <q-btn flat dense round icon="add_comment" :disable="chat.busy" @click="chat.newChat()">
            <q-tooltip>New conversation</q-tooltip>
          </q-btn>
        </q-toolbar>
        <AssistantOptions />
        <q-separator />

        <q-scroll-area ref="scroll" class="col">
          <div class="q-pa-sm">
            <div v-if="!settings.activeAgents.length" class="text-center mm-text-2 q-pa-lg">
              <q-icon name="hub" size="40px" />
              <div class="text-subtitle1 q-mt-sm">No assistants configured</div>
              <q-btn color="primary" class="q-mt-md" :label="$t('Add an assistant')" @click="ui.settingsOpen = true" />
            </div>
            <div v-else-if="!chat.messages.length" class="text-center mm-text-2 q-pa-lg">
              <q-icon name="auto_awesome" size="40px" color="primary" />
              <div class="text-subtitle1 q-mt-sm">How can I help with your document?</div>
              <div class="text-caption q-mt-xs">
                Select text and use <b>Note for assistant</b> to leave instructions, then choose <b>Preview note request</b>.
              </div>
              <div class="column q-gutter-xs q-mt-md">
                <q-btn v-for="s in settings.s.suggestions" :key="s" dense flat no-caps :label="s" @click="chat.preview(s)" />
                <q-btn v-if="!editing" dense flat no-caps icon="edit" :label="$t('Edit suggestions')" @click="editSuggestions" />
                <template v-else>
                  <q-input v-model="promptList" autogrow dense :label="$t('One suggestion per line')" maxlength="6000" />
                  <div class="row justify-end">
                    <q-btn flat no-caps dense :label="$t('Defaults')" @click="promptList = defaultSuggestions.join('\n')" />
                    <q-btn flat no-caps dense :label="$t('Cancel')" @click="editing = false" />
                    <q-btn flat no-caps dense class="mm-accent-text" :label="$t('Save suggestions')" @click="saveSuggestions" />
                  </div>
                </template>
              </div>
            </div>

            <template v-for="m in chat.messages" :key="m.id">
              <q-chat-message v-if="m.role === 'user'" sent bg-color="primary" text-color="white" class="mm-msg">
                <div class="mm-msg__text">{{ textOf(m) }}</div>
              </q-chat-message>
              <div v-else class="q-mb-md">
                <div class="row items-center q-gutter-x-xs text-caption mm-text-2 q-mb-xs">
                  <q-avatar size="18px" :color="chat.meta(m.agentId).color" text-color="white" :icon="chat.meta(m.agentId).icon" font-size="11px" />
                  <span>{{ m.agentName }}</span>
                </div>
                <q-btn v-for="item in m.sources" :key="item.name" flat dense no-caps icon="description" :label="item.name" @click="openSource(item.path)" />
                <template v-for="(b, i) in m.blocks" :key="i">
                  <div v-if="b.kind === 'text'" class="mm-msg__text q-mb-xs">{{ b.text }}</div>
                  <q-expansion-item
                    v-else dense switch-toggle-side expand-icon-class="mm-text-3"
                    :icon="toolIcon(b)" :label="toolLabel(b.name)" header-class="text-caption mm-tool"
                    class="q-mb-xs rounded-borders mm-tool-box"
                  >
                    <pre class="mm-mono q-ma-none q-pa-sm text-caption">{{ fmtJson(b.input) }}</pre>
                    <q-separator v-if="b.output" />
                    <pre v-if="b.output" class="mm-mono q-ma-none q-pa-sm text-caption" :class="{ 'text-negative': b.isError }">{{ clip(b.output) }}</pre>
                  </q-expansion-item>
                </template>
                <q-spinner-dots v-if="chat.busy && m === chat.messages[chat.messages.length - 1]" color="primary" size="24px" />
                <q-banner v-if="m.error" dense rounded class="mm-error text-caption q-mt-xs">{{ m.error }}</q-banner>
              </div>
            </template>
          </div>
        </q-scroll-area>

        <q-separator />
        <div class="q-pa-sm">
          <div v-if="chat.current" class="text-caption mm-text-2 ellipsis">{{ destination(chat.current) }}{{ chat.current.model ? ' · ' + chat.current.model : '' }}</div>
          <div v-if="chat.current" class="text-caption">{{ $t(billing(chat.current.type)) }}</div>
          <div v-if="chat.current&&!requiresDesktop(chat.current.type)&&chat.current.type!=='device'" class="text-caption mm-text-2">
            This month · {{usage(chat.current).estimated?'≈':''}}{{usage(chat.current).input}} in / {{usage(chat.current).output}} out
            {{chat.current.inputRate||chat.current.outputRate?'· ≈ $'+usage(chat.current).usd.toFixed(4):'· rates unset'}}
          </div>
          <q-toggle dense v-model="settings.s.readOnlyTools" :label="$t('Read-only editor tools')" :disable="chat.busy" class="q-my-sm" />
          <div v-if="settings.s.readOnlyTools" class="text-caption mm-text-2">Applies to all Melani assistants. External CLI permissions are separate.</div>
          <q-btn v-if="docs.canUndoAssistant" flat dense no-caps icon="undo" :label="$t('Undo last assistant edit')" :disable="chat.busy" @click="docs.undoAssistant" />
          <NoteContext :message="draft" @send="notes => send(draft, notes)" />
          <q-input
            v-model="draft" outlined dense autogrow type="textarea" :placeholder="$t('Ask the assistant…  (Enter to send)')"
            input-style="max-height: 160px" :disable="chat.busy"
            @keydown.enter.exact.prevent="send(draft)"
          >
            <template #after>
              <q-btn v-if="chat.busy" round dense flat color="negative" icon="stop_circle" :aria-label="$t('Stop assistant')" @click="chat.stop()" />
              <q-btn v-else round dense flat color="primary" icon="send" :aria-label="$t('Send message')" :disable="!draft.trim()" @click="send(draft)" />
            </template>
          </q-input>
        </div>
      </q-tab-panel>

      <q-tab-panel name="notes" class="q-pa-none">
        <AnnotationsPanel />
      </q-tab-panel>
    </q-tab-panels>
  </div>
</template>

<script setup lang="ts">
import {usage} from '@/services/agents/meter';
import {requiresDesktop} from '@/services/agents/types';
import AssistantOptions from "./AssistantOptions.vue";
import { billing,destination } from '@/services/agents/types';
import { storeToRefs } from 'pinia';
import NoteContext from './NoteContext.vue';
import type { NoteExcerpt } from '@/services/related';
import { computed, nextTick, ref, watch } from 'vue';
import type { QScrollArea } from 'quasar';
import { useChatStore, type Block, type ChatMessage } from '@/stores/chat';
import { defaultSuggestions, useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import AgentMenuItem from '@/components/agents/AgentMenuItem.vue';
import { useAnnotationsStore } from '@/stores/annotations';
import AnnotationsPanel from '@/components/annotations/AnnotationsPanel.vue';

import { useDocumentsStore } from '@/stores/documents';
import {useWorkspaceStore} from '@/stores/workspace';
import { Notify } from 'quasar';
const workspace=useWorkspaceStore();
async function openSource(path:string){
  try{
    if(!workspace.root||!(await workspace.listFiles()).includes(path))throw Error('Source unavailable in this project.');
    await docs.open(path);
  }catch(e){Notify.create({message:String(e),type:'warning'});}
}
const docs = useDocumentsStore();
const chat = useChatStore();
const settings = useSettingsStore();
const ui = useUiStore();
const others = computed(() => settings.activeAgents.filter((a) => !chat.connected.some((c) => c.id === a.id)));
const annos = useAnnotationsStore();
const tab = ref<'chat' | 'notes'>('chat');
const { draft } = storeToRefs(chat);
watch(draft, value => { if (value) tab.value = 'chat'; });
const scroll = ref<QScrollArea>();

const editing = ref(false);
const promptList = ref('');
function editSuggestions() {
  promptList.value = settings.s.suggestions.join('\n');
  editing.value = true;
}
function saveSuggestions() {
  settings.s.suggestions = [...new Set(promptList.value.split('\n').map(s => s.trim()).filter(Boolean))];
  editing.value = false;
}

function send(text: string, notes: NoteExcerpt[] = []) {
  if (!text.trim()) return;
  draft.value = '';
  tab.value = 'chat';
  void chat.send(text, notes);
}

const textOf = (m: ChatMessage) => m.blocks.map((b) => (b.kind === 'text' ? b.text : '')).join('');
const toolLabel = (n: string) => n.replace(/^mcp__[^_]+(?:-[^_]+)*__/, '').replace(/_/g, ' ');
const toolIcon = (b: Extract<Block, { kind: 'tool' }>) =>
  b.output === undefined ? 'hourglass_empty' : b.isError ? 'error_outline' : 'check_circle_outline';
const fmtJson = (v: unknown) => JSON.stringify(v, null, 2);
const clip = (s: string) => (s.length > 2000 ? s.slice(0, 2000) + '\n…' : s);

watch(
  () => [chat.messages.length, JSON.stringify(chat.messages[chat.messages.length - 1]?.blocks ?? []).length],
  async () => {
    await nextTick();
    const el = scroll.value?.getScrollTarget();
    if (el) scroll.value?.setScrollPosition('vertical', el.scrollHeight, 150);
  },
);
</script>

<style lang="scss">
.mm-msg__text { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.mm-tool-box { background: rgba($primary, 0.05); }
.mm-tool { min-height: 30px; }
</style>
