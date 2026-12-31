<template>
  <q-expansion-item v-if="localModelServer(profile)" dense :label="$t('Local Ollama models')">
    <q-btn flat dense no-caps :label="$t('List installed models')" @click="list" :disable="!!controller" />
    <q-input dense :label="$t('Model to download')" v-model="name" maxlength="140" :disable="!!controller">
      <template #append><q-btn flat dense round icon="download" :aria-label="$t('Download model')" :disable="!name.trim()||!!controller" @click="pending={action:'pull',name:name.trim()}"/></template>
    </q-input>
    <q-item v-for="model in models" :key="model" dense>
      <q-item-section><q-btn dense no-caps flat :label="model" :disable="!!controller||chat.busy||profile.model===model" @click="select(model)" /></q-item-section>
      <q-item-section side><q-btn flat dense round icon="delete" :aria-label="'Remove '+model" :disable="!!controller||profile.model===model" @click="pending={action:'delete',name:model}" /></q-item-section>
    </q-item>
    <div v-if="pending" class="text-caption">
      {{pending.action==='pull'?'Download from the Ollama registry (may use several GB)':'Delete the local model for all Ollama users'}} · {{pending.name}}?
      <q-btn dense flat no-caps :label="$t('Confirm')" @click="apply" /><q-btn flat dense no-caps :label="$t('Cancel')" @click="pending=undefined" />
    </div>
    <q-btn v-if="controller" flat dense no-caps :label="$t('Stop waiting')" @click="controller.abort()" />
    <div class="text-caption" role="status">{{status}}</div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import {ref,shallowRef,watch,onBeforeUnmount} from 'vue';
import {localModelServer,manageModel} from '@/services/agents/research';
import {discoverModels} from '@/services/agents/discovery';
import type {AgentProfile} from '@/services/agents/types';
import {useSettingsStore} from '@/stores/settings';
import {useChatStore} from '@/stores/chat';
const props=defineProps<{profile:AgentProfile}>();
const chat=useChatStore(),settings=useSettingsStore();
const models=ref<string[]>([]),name=ref(''),status=ref('');
const pending=ref<{action:'pull'|'delete';name:string}>(),controller=shallowRef<AbortController>();
function clear(){controller.value?.abort();models.value=[];pending.value=undefined;status.value=name.value='';}
watch(()=>[props.profile.id,props.profile.url],clear);
onBeforeUnmount(clear);
function select(model:string){settings.upsertAgent({...props.profile,model});chat.newChat();}
async function list(){
 const server=props.profile.url;
 const data=await discoverModels(props.profile);
 if(server!==props.profile.url)return;
 models.value=data.models??[];status.value=data.message;
}
async function apply(){
 if(!pending.value||controller.value)return;
 const {action,name}=pending.value;pending.value=undefined;
 const c=controller.value=new AbortController();
 status.value='Waiting for Ollama…';
 try{await manageModel(props.profile,action,name,c.signal);if(!c.signal.aborted)await list();}
 catch(e){status.value=c.signal.aborted?'Request stopped. Refresh the list to check the server.':String(e);}
 finally{controller.value=undefined;}
}
</script>
