<template>
  <q-expansion-item
    v-if="chat.current"
    dense
    :label="'Context and edits' + (pending.length ? ' · ' + pending.length + ' pending' : '')"
    class="scroll"
    style="max-height: 45%"
  >
    <div class="q-px-sm q-pb-sm">
      <q-input
        dense
        autogrow
        maxlength="2000"
        v-model="settings.s.roles[chat.current.id]"
        label="Role for this assistant"
        placeholder="Copy editor for technical prose"
      />
      <q-input
        dense
        autogrow
        maxlength="4000"
        v-model="settings.s.instructions[scope]"
        label="Instructions for this project"
      />
      <div class="text-caption">
        Included with each message. {{ estimate }} estimated tokens of conversation text, excluding tools and
        attachments.
      </div>
      <q-btn
        v-if="chat.current.type === 'ollama'"
        flat
        dense
        no-caps
        label="Check model capabilities"
        @click="inspect"
      />
      <div role="status" class="text-caption">{{ info }}</div>
      <q-toggle
        dense
        label="Preview assistant edits"
        v-model="settings.s.previewEdits"
        :disable="chat.busy || settings.s.readOnlyTools"
      />
      <div class="text-caption">
        Applies to Melani editor tools for all assistants. External CLI actions are independent.
      </div>
      <div v-for="p of pending" :key="p.id" class="q-my-sm">
        <strong>{{ p.name }}</strong>
        <div class="change">
          <del>{{ p.before.slice(p.start, p.end) }}</del>
        </div>
        <div class="change">
          <ins>{{ p.replacement }}</ins>
        </div>
        <q-btn
          flat
          dense
          no-caps
          label="Accept edit"
          class="mm-accent-text"
          @click="apply(p)"
          :disable="saving || settings.s.readOnlyTools"
        />
        <q-btn flat dense no-caps label="Reject edit" @click="remove(p)" :disable="saving" />
      </div>
      <div role="alert">{{ error }}</div>
      <q-expansion-item dense label="Semantic search">
        <q-toggle v-if="ws.root" v-model="project" dense :label="$t('Search entire project')" />
        <div v-if="project && ws.root" class="text-caption">Sends the query and indexed Markdown files, including open edits, to local Ollama on 127.0.0.1:11434. Stores paths and vectors on this device. Index exclusions apply.</div>
        <div v-else class="text-caption">
          Search sends the active draft and query to Ollama on 127.0.0.1:11434. Insert a passage to review before
          sending.
        </div>
        <q-input dense label="Embedding model" v-model="model" />
        <q-input dense :label="project ? 'Search project by meaning' : 'Search draft by meaning'" v-model="query" />
        <q-btn dense flat no-caps :label="request ? 'Stop search' : project ? 'Search project' : 'Search draft'" @click="request ? reset() : search()" />
        <q-btn v-if="project" dense flat no-caps :label="$t('Clear project index')" :disable="!!request" @click="forget" />
        <div role="status" class="text-caption">{{progress}}</div>
        <div v-for="(hit, i) in hits" :key="i">
          <div v-if="hit.path" class="text-caption ellipsis" :title="hit.path">{{hit.path}}</div>
          <div class="change">{{ hit.text }}</div>
          <q-btn dense flat no-caps label="Insert passage" @click="chat.preview(hit.path ? hit.path.slice(scope.length+1)+'\n'+hit.text : hit.text)"  />
        </div>
      </q-expansion-item>
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { ref, shallowRef, computed, watch, onBeforeUnmount } from 'vue';
import {
  afterApproval,
  accepted,
  proposals,
  capabilities,
  retrieve,
  type Proposal,
} from '@/services/agents/assistance';
import { useSettingsStore, LOOSE_FILES } from '@/stores/settings';
import { useChatStore } from '@/stores/chat';
import { useWorkspaceStore } from '@/stores/workspace';
import { useDocumentsStore } from '@/stores/documents';
const settings = useSettingsStore(),
  chat = useChatStore(),
  ws = useWorkspaceStore(),
  docs = useDocumentsStore();
const scope = computed(() => ws.root ?? LOOSE_FILES);
const info = ref(''),
  error = ref(''),
  model = ref('nomic-embed-text'),
  query = ref(''),
  saving = ref(false);
import {host} from '@/boot/host';
import {projectSearch,forgetProject} from '@/services/agents/projectSearch';
const project=ref(false),progress=ref('');
watch(scope,()=>project.value=false);
async function forget(){
  reset();
  if(ws.root)try{await forgetProject(ws.root);progress.value='Project index cleared.';}catch(e){error.value=String(e);}
}
const hits = ref<{ text: string; path?:string }[]>([]),
  request = shallowRef<AbortController>();
const pending = computed(() => proposals.value.filter((p) => p.agent === chat.agentId && p.root === ws.root));
const estimate = computed(() =>
  Math.ceil(
    (chat.draft.length +
      (settings.s.roles[chat.agentId ?? '']?.length ?? 0) +
      (settings.s.instructions[scope.value]?.length ?? 0) +
      chat.messages
        .filter((m) => m.agentId === chat.agentId)
        .reduce((n, m) => n + m.blocks.reduce((a, b) => a + (b.kind === 'text' ? b.text.length : 0), 0), 0)) /
      4,
  ),
);
function reset() {
  request.value?.abort();
  request.value = undefined;
  hits.value = [];progress.value='';
  error.value = '';
}
watch([() => docs.active?.content, () => docs.activeId, () => chat.agentId, scope, query, model,project,()=>settings.s.indexExclusions], reset);
watch(
  () => [chat.current?.model, chat.current?.url, chat.agentId],
  () => (info.value = ''),
);
onBeforeUnmount(reset);
async function inspect() {
  const p = chat.current;
  if (!p) return;
  try {
    const result = await capabilities(p);
    if (chat.current === p) info.value = result;
  } catch {
    info.value = 'Could not read model information.';
  }
}
function remove(p: Proposal) {
  proposals.value = proposals.value.filter((item) => item.id !== p.id);
}
async function apply(p: Proposal) {
  saving.value = true;
  try {
    const check = () => {
      if (!pending.value.includes(p) || settings.s.readOnlyTools || !chat.connected.some((a) => a.id === p.agent))
        throw Error('Assistant access changed.');
    };
    check();
    const d = docs.get(p.doc);
    if (!d) throw Error('Open the original document first.');
    const next = accepted(p, d.content);
    await docs.replaceContent(p.doc, next, 'agent', 'Approved suggestion', check);
    proposals.value = afterApproval(proposals.value, p, next);
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}
async function search() {
  reset();
  const c = (request.value = new AbortController());
  try {
    const root=ws.root;
    if(project.value && root){
      const paths=await ws.listFiles();
      const results=await projectSearch(root,paths,async path=>docs.get(path)?.content ?? await host.call('fs:readFile',{path}),query.value,model.value,c.signal,s=>{if(!c.signal.aborted)progress.value=s;});
      if(!c.signal.aborted)hits.value=results;
      return;
    }
    const rows = await retrieve(
      docs.active?.content ?? '',
      query.value,
      model.value,
      AbortSignal.any([c.signal, AbortSignal.timeout(30000)]),
    );
    if (!c.signal.aborted) hits.value = rows;
  } catch (e) {
    if (!c.signal.aborted) error.value = String(e);
  } finally {
    if (request.value === c) request.value = undefined;
  }
}
</script>
<style scoped>
.change {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  max-height: 9rem;
  overflow: auto;
}
</style>
