<template>
  <div class="text-caption">
    {{ advice }}. Downloads model files from Hugging Face (hundreds of MB or more). Prompts stay on this device. The
    model only sees the conversation and passages you share.
  </div>
  <q-select dense outlined v-model="profile.model" :label="$t('Writing model')" :options="localModels" :disable="busy" />
  <q-btn flat dense no-caps icon="download" :label="$t('Download model')" @click="download" :disable="busy" />
  <q-btn v-if="busy" dense flat label="Stop" @click="controller?.abort()" />
  <div role="status" class="text-caption">{{ status }}</div>
</template>
<script setup lang="ts">
import { ref, onBeforeUnmount, watch } from 'vue';
import { deviceJob, suggestedModel, localModels } from '@/services/agents/additional';
import type { AgentProfile } from '@/services/agents/types';
const profile = defineModel<AgentProfile>({ required: true });
const ram = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0;
const advice = (ram ? 'Reported memory ' + ram + ' GB' : 'Memory unknown') + ' · suggested ' + suggestedModel(ram);
const busy = ref(false),
  status = ref('');
watch(()=>profile.value.model,model=>{
  status.value=localStorage.getItem('mm.ready.'+model)?'Ready':'';
},{immediate:true});
let controller: AbortController | undefined;
async function download() {
  const model = profile.value.model;
  if (!localModels.includes(model)) return;
  busy.value = true;
  controller = new AbortController();
  try {
    await deviceJob(model, undefined, controller.signal, (value) => (status.value = value));
    localStorage.setItem('mm.ready.' + model, '1');
    status.value = 'Ready';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
onBeforeUnmount(() => controller?.abort());
</script>
