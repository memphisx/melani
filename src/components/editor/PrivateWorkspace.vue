<template>
  <EditorPopup v-model="open" target=".mm-winbar__actions" :label="$t('Encrypted workspace')" maximized persistent>
    <q-card class="mm-private-editor column no-wrap q-pa-sm" @keydown="activity" @pointerdown="activity" @input="activity" style="width: 780px; max-width: 100%; max-height: 90vh">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Encrypted workspace') }}</q-toolbar-title>
        <q-btn flat dense round icon="lock" :aria-label="$t('Lock workspace')" :disable="busy" @click="close" />
      </q-toolbar>
      <div class="scroll q-pa-sm">
        <div class="text-caption">
          Enable local encrypted history for autosave and five-minute idle locking. Keep an exported copy. There is no password recovery.
        </div>
        <template v-if="page">
          <div class="row items-center">
            <q-select
              class="col"
              dense
              :label="$t('Document')"
              :model-value="index"
              emit-value
              map-options
              :options="pages.map((p, i) => ({ label: i + 1 + ' · ' + p.name, value: i }))"
              @update:model-value="(i) => (index = i)"
            />
            <q-btn flat dense round icon="add" :aria-label="$t('Add private document')" @click="add()" />
          </div>
          <q-input dense :label="$t('Filename')" v-model="page.name" maxlength="200" />
          <div class="row items-center">
            <q-toggle dense :label="$t('Rich editing')" v-model="rich" />
            <template v-if="rich">
              <q-btn v-for="tool in tools" :key="tool.id" flat round dense :icon="tool.icon" :aria-label="'Private '+tool.id" @mousedown.prevent @click="editor?.exec(tool.id)" />
            </template>
          </div>
          <q-expansion-item dense :label="$t('Find in private workspace')" icon="search">
            <q-input dense :label="$t('Find text')" v-model="needle" autocomplete="off" />
            <q-input dense :label="$t('Replace with')" v-model="substitute" autocomplete="off" />
            <q-list dense v-if="needle">
              <q-item v-for="hit in hits" :key="hit.i" clickable @click="index=hit.i">
                <q-item-section>{{hit.name}}</q-item-section><q-item-section side>{{hit.count}}</q-item-section>
              </q-item>
            </q-list>
            <q-btn flat dense no-caps :label="$t('Replace in this document')" :disable="!needle||!page.content.includes(needle)" @click="replaceCurrent" />
          </q-expansion-item>
          <div v-if="rich" style="height:38vh">
            <WysiwygEditor isolated :key="index" ref="editor" :font-size="15" :external-rev="changes" v-model="page.content" />
          </div>
          <q-input v-else
            type="textarea"
            rows="12"
            :label="$t('Private Markdown')"
            v-model="page.content"
            spellcheck="false"
            autocomplete="off"
          />
        </template>
        <q-input
          dense
          type="password"
          autocomplete="new-password"
          v-model="password"
          :label="$t('Workspace password')"
          :disable="busy || !!group"
        />
        <template v-if="!page">
          <div v-if="history.length">
            <q-select dense :label="$t('Local encrypted revision')" :options="history" v-model="revision" option-value="id" map-options emit-value />
            <q-btn flat dense no-caps :label="$t('Unlock revision')" :disable="!password || !revision || busy" @click="recover" />
          </div>
          <input hidden type="file" ref="picker" accept=".melani" @change="load" />
          <q-btn
            dense
            flat
            no-caps
            :label="$t('Unlock file')"
            icon="folder_open"
            @click="picker?.click()"
            :disable="busy || !password"
          />
          <q-btn dense flat no-caps :label="$t('New workspace')" @click="add()" />
          <q-btn v-if="docs.active" dense flat no-caps :label="$t('Copy active document')" @click="add(docs.active)" />
        </template>
        <template v-else>
          <q-input v-if="!group" dense type="password" autocomplete="new-password" v-model="confirm"  :label="$t('Confirm password')" />
          <q-btn v-if="!group" dense flat no-caps :label="$t('Enable encrypted history')" :disable="busy" @click="enable" />
          <q-btn v-else dense flat no-caps :label="$t('Delete local history')" :disable="busy" @click="erase" />
          <q-btn dense flat no-caps class="mm-accent-text" :label="$t('Save encrypted copy')"  @click="save" :loading="busy" />
        </template>
        <div role="status">{{ status }}</div>
        <div v-if="closing">
          Lock and discard all in-memory changes? Check your downloaded file first.
          <q-btn dense flat no-caps :label="$t('Keep editing')" @click="closing = false" />
          <q-btn dense flat no-caps :label="$t('Discard and lock')" @click="lock" />
        </div>
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import {Dialog} from 'quasar';
import {saveRevision,openRevision,removePrivateHistory,revisionLabels} from '@/services/privateHistory';
import WysiwygEditor from './WysiwygEditor.vue';
import EditorPopup from './EditorPopup.vue';
import { useDocumentsStore } from '@/stores/documents';
import { download } from '@/services/browser';
import { seal, unseal, type PrivatePage } from '@/services/privateWorkspace';
const open = defineModel<boolean>({ required: true });
const docs = useDocumentsStore();
const pages = ref<PrivatePage[]>([]),
  index = ref(0),
  page = computed(() => pages.value[index.value]);
const password = ref(''),
  confirm = ref(''),
  status = ref(''),
  busy = ref(false),
  closing = ref(false),
  picker = ref<HTMLInputElement>();
const editor=ref<InstanceType<typeof WysiwygEditor>>();
const tools=[{id:'bold',icon:'format_bold'},{id:'italic',icon:'format_italic'},{id:'h1',icon:'title'},{id:'bulletList',icon:'format_list_bulleted'},{id:'h2',icon:'looks_two'},{id:'h3',icon:'looks_3'},{id:'paragraph',icon:'notes'},
{id:'quote',icon:'format_quote'},{id:'strike',icon:'strikethrough_s'},{id:'code',icon:'code'},
{id:'codeBlock',icon:'terminal'},{id:'taskList',icon:'checklist'},{id:'orderedList',icon:'format_list_numbered'},
{id:'hr',icon:'horizontal_rule'},{id:'table',icon:'table_chart'},{id:'undo',icon:'undo'},{id:'redo',icon:'redo'}] as const;
const needle=ref(''),substitute=ref(''),changes=ref(0);
const hits=computed(()=>needle.value?pages.value.map((entry,i)=>({name:entry.name,i,count:entry.content.split(needle.value).length-1})).filter(row=>row.count):[]);
function replaceCurrent(){
  if(!page.value||!needle.value)return;
  const content=page.value.content;
  const count=content.split(needle.value).length-1;
  if(content.length+count*(substitute.value.length-needle.value.length)>16000000){status.value='Replacement too large.';return;}
  page.value.content=content.replaceAll(needle.value,()=>substitute.value);
  changes.value++;
}
const rich=ref(false),group=ref(''),revision=ref<number>(),history=ref<Awaited<ReturnType<typeof revisionLabels>>>([]);
let idle:number|undefined, debounce:number|undefined, version=0, saved=-1;
let writing=Promise.resolve();
function activity(){
  clearTimeout(idle);
  if(group.value)idle=window.setTimeout(()=>void flush(true),300000);
}
watch(pages,()=>{
  version++;
  clearTimeout(debounce);
  if(group.value)debounce=window.setTimeout(()=>void flush(false),1200);
},{deep:true,flush:'sync'});
async function flush(andLock:boolean){
  const id=group.value;
  if(!id)return;
  clearTimeout(debounce);
  if(andLock)busy.value=true;
  writing=writing.then(async()=>{
    if(group.value!==id)return;
    while(saved!==version && id===group.value){
      const target=version;
      await saveRevision(id,pages.value,password.value);
      if(id!==group.value)return;
      saved=target;
    }
    status.value='Encrypted revision saved on this device.';
    if(andLock)lock();
  }).catch(e=>{status.value='Autosave failed. Export before locking. '+String(e);activity();});
  await writing;
  busy.value=false;
}
async function enable(){
  if(password.value.length<12 || confirm.value!==password.value){status.value='Confirm a matching password of at least 12 characters.';return;}
  group.value=crypto.randomUUID();activity();await flush(false);
}
async function recover(){
  if(!revision.value)return;
  busy.value=true;
  try {
    const data=await openRevision(revision.value,password.value);
    pages.value=data.pages;group.value=data.group;confirm.value=password.value;saved=version;
    status.value='Local history enabled.';activity();
  } catch(e){status.value=String(e);}
  finally{busy.value=false;}
}
function erase(){
  const id=group.value;
  Dialog.create({message:translateNotice('Delete all local encrypted revisions of this workspace and turn off autosave?'),cancel:true}).onOk(async()=>{
    if(group.value!==id)return;
    clearTimeout(debounce);clearTimeout(idle);group.value='';saved=-1;
    await writing;
    try{await removePrivateHistory(id);status.value='Local history removed.';}catch(e){status.value=String(e);}
  });
}
function clear() {
  clearTimeout(idle);clearTimeout(debounce);saved=-1;group.value='';revision.value=undefined;rich.value=false;
  needle.value=substitute.value='';
  password.value = confirm.value = status.value = '';
  pages.value = [];
  index.value = 0;
  closing.value = false;
}
function lock() {
  clear();
  open.value = false;
}
function close() {
  if(group.value){void flush(true);return;}
  if (page.value) closing.value = true;
  else lock();
}
function guard(event: BeforeUnloadEvent) {
  if (page.value) event.preventDefault();
}
watch(open, (active) => {
  if(active)void revisionLabels().then(rows=>history.value=rows).catch(e=>status.value=String(e));
  if (active) window.addEventListener('beforeunload', guard);
  else window.removeEventListener('beforeunload', guard);
});
onBeforeUnmount(()=>{clear();window.removeEventListener('beforeunload',guard);});
function add(source?: PrivatePage) {
  if (busy.value) return;
  pages.value.push({ name: source?.name ?? 'Untitled.md', content: source?.content ?? '' });
  index.value = pages.value.length - 1;
}
async function save() {
  if (password.value !== confirm.value) {
    status.value = 'Passwords differ.';
    return;
  }
  busy.value = true;
  try {
    const bytes = await seal(pages.value, password.value);
    download('workspace.melani', bytes);
    status.value = 'Download requested. Verify the saved copy before locking.';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function load() {
  const file = picker.value?.files?.[0];
  if (!file || !picker.value) return;
  picker.value.value = '';
  busy.value = true;
  try {
    if (file.size > 64 * 1024 * 1024) throw Error('File exceeds 64 MiB.');
    pages.value = await unseal(new Uint8Array(await file.arrayBuffer()), password.value);
    status.value = '';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
</script>
