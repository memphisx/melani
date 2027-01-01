<template>
  <q-expansion-item
    v-if="chat.current"
    dense
    :label="'Context and edits' + (pending.length ? ' · ' + pending.length + ' pending' : '')"
    class="scroll"
    style="max-height: 45%"
  >
    <div class="q-px-sm q-pb-sm">
      <WritingReview/>
      <q-input
        dense
        autogrow
        maxlength="2000"
        v-model="settings.s.roles[chat.current.id]"
        :label="$t('Role for this assistant')"
        :placeholder="$t('Copy editor for technical prose')"
      />
      <q-expansion-item dense :label="$t('Reusable personas')">
        <q-input dense :label="$t('Persona name')" v-model="persona" maxlength="64" />
        <q-btn dense flat no-caps :label="$t('Save current role')" :disable="!persona.trim()||!settings.s.roles[chat.current.id]?.trim()" @click="savePersona" />
        <q-item dense v-for="(entry,i) in settings.s.personas" :key="entry.name">
          <q-item-section><q-btn flat dense no-caps :label="entry.name" @click="settings.s.roles[chat.current.id]=entry.role" /></q-item-section>
          <q-item-section side><q-btn dense round flat icon="delete" :aria-label="'Remove '+entry.name" @click="settings.s.personas.splice(i,1)" /></q-item-section>
        </q-item>
      </q-expansion-item>
      <q-input
        dense
        autogrow
        maxlength="4000"
        v-model="settings.s.instructions[scope]"
        :label="$t('Instructions for this project')"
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
        :label="$t('Check model capabilities')"
        @click="inspect"
      />
      <div role="status" class="text-caption">{{ info }}</div>
      <q-linear-progress v-if="maximum" :value="Math.min(1,estimate/maximum)" :aria-label="$t('Estimated context usage')" />
      <LocalModels :profile="chat.current" />
      <q-expansion-item v-if="ws.root" dense :label="$t('Project consistency')">
        <div class="text-caption">{{ $t('Leave blank to compare sentence length and repeated words.') }}</div>
        <q-input dense maxlength="500" v-model="terms" :label="$t('Terms to compare, separated by commas')" placeholder="e-mail, email, Email" />
        <q-btn flat dense no-caps :label="$t('Compare usage')" @click="checkTerms" :disable="!!request" />
        <q-item v-for="entry in uses" :key="entry.path" dense clickable @click="docs.open(entry.path)">
          <q-item-section>{{entry.path.slice(scope.length+1)}}<q-item-label caption>{{entry.summary}}<template v-if="entry.average!==undefined">{{entry.average}} {{ $t('words per sentence') }} {{entry.repeats}}</template></q-item-label></q-item-section>
        </q-item>
      </q-expansion-item>
      <q-toggle
        dense
        :label="$t('Preview assistant edits')"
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
          :label="$t('Accept edit')"
          class="mm-accent-text"
          @click="apply(p)"
          :disable="saving || settings.s.readOnlyTools"
        />
        <q-btn flat dense no-caps :label="$t('Reject edit')" @click="remove(p)" :disable="saving" />
      </div>
      <div role="alert">{{ error }}</div>
      <q-expansion-item dense :label="$t('Semantic search')">
        <q-toggle v-if="ws.root" v-model="project" dense :label="$t('Search entire project')" />
        <div v-if="project && ws.root" class="text-caption">Sends the query and indexed Markdown files, including open edits, to local Ollama on 127.0.0.1:11434. Stores paths and vectors on this device. Index exclusions apply.</div>
        <div v-else class="text-caption">
          Search sends the active draft and query to Ollama on 127.0.0.1:11434. Insert a passage to review before
          sending.
        </div>
        <q-toggle v-if="project && ws.root" dense v-model="background" :label="$t('Refresh changed documents in the background this session')" />
        <q-input dense :label="$t('Embedding model')" v-model="model" />
        <q-input dense :label="project ? 'Search project by meaning' : 'Search draft by meaning'" v-model="query" />
        <q-btn dense flat no-caps :label="request ? 'Stop search' : project ? 'Search project' : 'Search draft'" @click="request ? reset() : search()" />
        <q-btn v-if="project" dense flat no-caps :label="$t('Clear project index')" :disable="!!request" @click="forget" />
        <div role="status" class="text-caption">{{progress}}</div>
        <div v-if="project && hits.length">
          <div class="text-caption">Review the excerpts below. Only selected passages and relative paths go to {{chat.current.name}} when you ask.</div>
          <q-btn dense flat no-caps :label="$t('Ask with selected sources')" :disable="!selected.length||chat.busy" @click="ask" />
          <q-btn dense flat no-caps :label="$t('Research draft')" :disable="!selected.length" @click="research" />
        </div>
        <div v-for="(hit, i) in hits" :key="i">
          <q-checkbox v-if="hit.path" dense v-model="selected" :val="i" :label="hit.path.slice(scope.length+1)" />
          <div class="change">{{ hit.text }}</div>
          <q-btn dense flat no-caps :label="$t('Insert passage')" @click="chat.preview(hit.path ? hit.path.slice(scope.length+1)+'\n'+hit.text : hit.text)"  />
        </div>
      </q-expansion-item>
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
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
import WritingReview from './WritingReview.vue';
import LocalModels from './LocalModels.vue';
import {writingStats} from '@/services/writing';
import {variants} from '@/services/agents/research';
import {host} from '@/boot/host';
import {projectSearch,forgetProject} from '@/services/agents/projectSearch';
const persona=ref(''),terms=ref(''),background=ref(false),selected=ref<number[]>([]);
const uses=ref<{path:string;summary:string;average?:number;repeats?:string}[]>([]);
const maximum=computed(()=>Number(info.value.match(/(\d+) tokens maximum/)?.[1]??0));
function savePersona(){
  const role=settings.s.roles[chat.current!.id],name=persona.value.trim();
  if(!role||!name)return;
  if(settings.s.personas.some(p=>p.name===name)){error.value=translateNotice('Choose a unique name.');return;}
  settings.s.personas.push({name,role});persona.value='';
}
const project=ref(false),progress=ref('');
watch([scope,()=>chat.agentId],()=>{project.value=false;terms.value='';uses.value=[];});
watch(project,()=>background.value=false);
watch(terms,()=>uses.value=[]);
watch([background,scope,model,()=>ws.treeRev,()=>ws.contentRev,()=>background.value&&docs.docs.map(d=>d.content),()=>settings.s.indexExclusions],(_,__,cleanup)=>{
  if(!background.value||!ws.root||!model.value.trim())return;
  const c=new AbortController(),root=ws.root;
  const timer=window.setTimeout(async()=>{
    if(request.value)return;
    try{
      const paths=await ws.listFiles();
      await projectSearch(root,paths,readProject,'',model.value,c.signal,s=>{if(!c.signal.aborted)progress.value=s;},true);
    }catch(e){if(!c.signal.aborted)error.value=String(e);}
  },2500);
  cleanup(()=>{clearTimeout(timer);c.abort();});
},{deep:true});
async function readProject(path:string){return docs.get(path)?.content??await host.call('fs:readFile',{path});}
async function checkTerms(){
  reset();uses.value=[];
  const c=request.value=new AbortController(),input=terms.value;
  try{
    for(const path of await ws.listFiles()){
      if(c.signal.aborted||input!==terms.value)return;
      const text=await readProject(path);
      if(c.signal.aborted||input!==terms.value)return;
      if(!input.trim()){
        const {average,frequent}=writingStats(text).insights();
        uses.value.push({path,summary:'',average,repeats:frequent.map(([word,n])=>' · '+word+' × '+n).join('')});
        continue;
      }
      const found=variants(text,input);
      if(found.length)uses.value.push({path,summary:found.map(t=>t.term+' × '+t.count).join(' · ')});
    }
  }catch(e){if(!c.signal.aborted)error.value=String(e);}
  finally{if(request.value===c)request.value=undefined;}
}
function citations(){
  return selected.value.map((i,n)=>{
    const hit=hits.value[i]!;
    return {name:'['+(n+1)+'] '+hit.path!.slice(scope.value.length+1),path:hit.path!,content:hit.text};
  });
}
function ask(){
  const items=citations();
  void chat.send(query.value+'\nCite supporting passages using their [number] identifiers.',items,items.map(({name,path})=>({name,path})));
}
function research(){
  const items=citations();
  const content='# '+query.value+'\n\n'+items.map(item=>'## '+item.name+'\n\n> '+item.content.replaceAll('\n','\n> ')).join('\n\n');
  docs.newUntitled();docs.update(docs.activeId!,content);
}
async function forget(){
  background.value=false;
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
  hits.value = [];selected.value=[];progress.value='';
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
