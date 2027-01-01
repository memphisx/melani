<template>
  <EditorPopup v-model="open" :label="$t('Extensions')" target=".mm-winbar__actions" maximized @hide="reset">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : {width:'460px',maxWidth:'95vw',maxHeight:'80vh'}">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Extensions') }}</q-toolbar-title>
        <q-btn flat round dense icon="close" :aria-label="$t('Close extensions')" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="scroll q-pa-md">
        <AutomationRules />
        <div class="text-caption mm-text-2">Commands can import, export, propose edits and display reports or workspace views. Inspect the templates below before installing. Only install packs from sources you trust.</div>
        <q-file v-model="file" accept=".json" clearable dense :label="$t('Import command pack')" />
        <div v-if="error" class="text-negative text-caption" role="alert">{{ error }}</div>
        <div v-if="pending" class="q-my-md">
          <div class="text-subtitle1">{{ pending.name }}</div>
          <div v-for="cmd in pending.commands" :key="cmd.id">
            <strong>{{ cmd.label }}</strong> · {{cmd.output??'draft'}}
            <div v-if="cmd.steps?.length" class="text-caption">{{cmd.steps.join(' → ')}}</div>
            <pre style="white-space:pre-wrap;overflow-wrap:anywhere">{{ cmd.template }}</pre>
          </div>
          <div v-if="required(pending).length" class="text-caption">Grant access for this plugin. Each command receives only its expanded template.</div>
          <q-checkbox v-for="name in required(pending)" :key="name" v-model="grants" :val="name" :label="permissionLabel(name)" />
          <q-btn :disable="required(pending).some(k=>!grants.includes(k))" dense flat no-caps class="mm-accent-text" :label="$t('Install commands')"  @click="install" />
        </div>
        <q-list separator class="q-mt-md">
          <q-item v-for="item in packs" :key="item.pack.id" class="q-px-none">
            <q-item-section>
              <q-item-label>{{ item.pack.name }}</q-item-label>
              <q-checkbox v-for="name in required(item.pack)" :key="name" dense :model-value="item.grants?.includes(name)??false"
                :label="permissionLabel(name)" @update:model-value="v=>grant(item,name,v)" />
              <q-item-label caption>{{ item.pack.commands.map(c => c.label).join(' · ') }}</q-item-label>
            </q-item-section>
            <q-item-section side>
              <q-toggle dense :aria-label="'Enable '+item.pack.name" :model-value="item.enabled"
                @update:model-value="enabled => update(packs.map(p => p === item ? {...p,enabled} : p))" />
            </q-item-section>
            <q-item-section side>
              <q-btn flat round dense icon="delete_outline" :aria-label="'Remove '+item.pack.name" @click="remove(item)" />
            </q-item-section>
          </q-item>
        </q-list>
        <q-btn flat dense no-caps :label="$t('Download example')" icon="download" @click="download('writing.json', JSON.stringify(example,null,2))" />
        <q-btn flat dense no-caps :label="$t('Download plugin example')" icon="download" @click="download('plugin.json',JSON.stringify(plugin,null,2))" />
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue';
import { LocalStorage } from 'quasar';
import EditorPopup from '@/components/editor/EditorPopup.vue';
import { download } from '@/services/browser';
import { grantsFor,parsePack, packKey, type InstalledPack, type CommandPack } from '@/services/extensions';
import plugin from '@/assets/plugin.json';
const grants=ref<string[]>([]);
const required=(p:CommandPack)=>[...new Set(p.commands.flatMap(grantsFor))];
import AutomationRules from './AutomationRules.vue';
const permissionLabel=(name:string)=>name==='replace'?'Propose replacement':name==='file'?'Read a chosen file':name==='export'?'Prepare download':name==='workspace'?'Read workspace pages':name==='execute'?'Run WebAssembly':name==='append'?'Propose additions':'Read '+name;
function grant(item:InstalledPack,name:string,value:boolean){
  const set=new Set(item.grants);
  if(value)set.add(name);else set.delete(name);
  update(packs.value.map(p=>p===item?{...item,grants:[...set]}:p));
}
import example from '@/assets/writing.json';
const open = defineModel<boolean>({required:true});
const packs = defineModel<InstalledPack[]>('packs',{required:true});
const emit = defineEmits<{removed:[pack:CommandPack]}>();
const file = ref<File|null>(null), pending = shallowRef<CommandPack>(), error = ref('');
function reset() { file.value = null; pending.value = undefined; error.value = ''; }
watch(file,async input => {
  grants.value=[];
  pending.value = undefined; error.value = '';
  if (!input) return;
  try {
    if (input.size > 65536) throw new Error('Choose a JSON file up to 64 KiB.');
    const data = parsePack(await input.text());
    if (input === file.value) pending.value = data;
  } catch(e) { if (input === file.value) error.value = String(e); }
});
function update(next:InstalledPack[]) {
  try {
    LocalStorage.set(packKey,next);
    packs.value = next;
    error.value = '';
    return true;
  } catch { error.value = 'Unable to store command packs.'; return false; }
}
function install() {
  if (!pending.value) return;
  if (packs.value.some(p => p.pack.id === pending.value!.id)) { error.value = 'Remove the existing pack with this ID first.'; return; }
  if (update([...packs.value,{pack:pending.value,enabled:true,grants:[...grants.value]}])) reset();
}
function remove(item:InstalledPack) {
  if (update(packs.value.filter(p => p !== item))) emit('removed',item.pack);
}
</script>
