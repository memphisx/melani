<template>
  <q-expansion-item :label="$t('Local backups and preferences')" @before-show="refresh">
    <div class="q-pa-md">
      <p class="text-caption">
        While Melani is running, keep up to seven unencrypted ZIP copies on this device. Includes open drafts{{
          browserMode ? ' and a detailed library backup' : ''
        }}. Local ZIPs exclude private workspaces and unopened desktop files. Download copies before clearing app data.
      </p>
      <template v-if="!browserMode">
        <div v-if="ws.root" class="text-caption">External project copies include all regular files under {{ws.root}}, including hidden files, unpublished material and assets. Stored unencrypted until you remove them.</div>
        <div v-if="ws.root" class="text-caption" style="overflow-wrap:anywhere">{{s.backupFolders[ws.root] || 'No external destination'}}</div>
        <q-btn flat dense no-caps :label="$t('Choose project backup folder')" :disable="!ws.root||busy" @click="chooseFolder" />
        <q-btn flat dense no-caps v-if="ws.root && s.backupFolders[ws.root]" :label="$t('Disconnect folder')" @click="delete s.backupFolders[ws.root!]" />
        <template v-if="ws.root && s.backupFolders[ws.root]">
          <q-toggle dense v-model="s.incrementalCopies" :label="$t('Clone unchanged files on supported volumes')" />
          <q-select dense emit-value map-options :label="$t('External retention for this project')" :model-value="s.backupRetention[ws.root]??0"
            :options="[0,3,7,30].map(value=>({value,label:value?'Keep '+value+' copies, trash older copies':'Keep all copies'}))"
            @update:model-value="s.backupRetention[ws.root!]=$event" />
        </template>
        <q-btn flat dense no-caps :label="$t('Restore project copy')" :disable="busy" @click="restore(false)" />
        <q-btn flat dense no-caps :label="$t('Restore selected items')" :disable="busy" @click="pickItems" />
        <template v-if="source">
          <q-select dense multiple use-chips :label="$t('Files and folders')" :options="entries" v-model="selection" />
          <q-btn dense flat no-caps :label="$t('Choose restore destination')" :disable="busy||!selection.length" @click="restore(true)" />
        </template>
        <p class="text-caption">To restore, choose a Melani backup folder, then its destination. A new directory is created.</p>
      </template>
      <q-select
        dense
        v-model="s.backupEvery"
        :label="$t('Local backup schedule')"
        map-options
        emit-value
        :options="intervals"
      />
      <q-btn dense flat no-caps :label="$t('Back up now')" :loading="busy" @click="make(true)" />
      <div v-for="row in rows" :key="row.time" class="row items-center">
        <q-btn
          dense
          flat
          no-caps
          icon="download"
          :aria-label="'Download backup ' + new Date(row.time).toLocaleString()"
          :label="new Date(row.time).toLocaleString()"
          @click="get(row.time)"
        />
        <q-btn dense round flat icon="delete" :aria-label="$t('Delete backup')" @click="remove(row.time)" />
      </div>
      <q-separator class="q-my-sm" />
      <p class="text-caption">
        Transfer appearance, writing preferences and document styles. Import replaces these settings. Accounts, project
        permissions and other settings stay unchanged.
      </p>
      <q-btn
        flat
        dense
        no-caps
        :label="$t('Export preferences')"
        @click="download('preferences.json', JSON.stringify(preferences(s), null, 2))"
      />
      <q-btn flat dense no-caps :label="$t('Import preferences')" @click="picker?.click()" />
      <input hidden type="file" ref="picker" accept=".json" @change="load" />
      <div role="status" class="text-caption">{{ status }}</div>
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { useWorkspaceStore } from '@/stores/workspace';
import { browserMode,host } from '@/boot/host';
import { download } from '@/services/browser';
import { copies, preferences, parsePreferences } from '@/services/localCopies';
import { useCopies } from '@/composables/localCopies';
import { Dialog } from 'quasar';
const s = useSettingsStore().s;
const { busy, status, make, refresh, rows } = useCopies();
const ws=useWorkspaceStore();
async function chooseFolder(){
  const root=ws.root;
  const folder=await host.call('dialog:openFolder');
  if(folder && root && root===ws.root)s.backupFolders[root]=folder;
}
const entries=ref<string[]>([]),selection=ref<string[]>([]),source=ref('');
async function pickItems(){
  busy.value=true;source.value='';selection.value=[];
  try{
    const root=await host.call('dialog:openFolder');
    if(root){entries.value=await host.call('backup:entries',{root});source.value=root;}
  }catch(e){status.value=String(e);}finally{busy.value=false;}
}
async function restore(partial:boolean){
  busy.value=true;
  try{
    const root=partial?source.value:await host.call('dialog:openFolder');
    if(!root)return;
    const folder=await host.call('dialog:openFolder');
    if(!folder)return;
    const result=await host.call('backup:project',{root,folder,restore:true,...(partial?{selection:[...selection.value]}:{})});
    source.value='';
    status.value='Restored '+result.path+' · '+result.skipped+' links or special files skipped.';
  }catch(e){status.value=String(e);}
  finally{busy.value=false;}
}
const intervals = [
  { value: 0, label: 'Off' },
  { value: 1, label: 'Hourly' },
  { value: 24, label: 'Daily' },
  { value: 168, label: 'Weekly' },
];
const picker = ref<HTMLInputElement>();
async function get(time: number) {
  const copy = await copies.get(time);
  if (copy) download(copy.name, copy.bytes);
  else await refresh();
}
function remove(time: number) {
  Dialog.create({ message: translateNotice('Delete this local backup?'), cancel: true }).onOk(async () => {
    await copies.delete(time);
    await refresh();
  });
}
async function load() {
  const file = picker.value?.files?.[0];
  if (!file || !picker.value) return;
  picker.value.value = '';
  try {
    if (file.size > 65536) throw Error('Preferences file is too large.');
    Object.assign(s, parsePreferences(await file.text()));
    status.value = translateNotice('Preferences imported.');
  } catch (e) {
    status.value = String(e);
  }
}
</script>
