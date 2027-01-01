<template>
  <q-dialog :model-value="!!draft" persistent @update:model-value="(v) => !v && close()">
    <q-card v-if="draft" style="width: 560px; max-width: 95vw">
      <q-card-section class="row items-center q-pb-none">
        <q-avatar size="28px" :color="info.color" text-color="white" :icon="info.icon" class="q-mr-sm" font-size="16px" />
        <div class="text-h6">{{ isNew ? 'Add' : 'Edit' }} {{ info.label }}</div>
      </q-card-section>
      <q-card-section>
        <q-select v-if="isNew && target?.type==='anthropic'" dense outlined emit-value map-options
          :label="$t('Claude provider')" :model-value="draft.type" :options="routes"
          :disable="saving || !!draft.apiKey || !!draft.model" @update:model-value="selectRoute" />
        <q-select v-if="isNew && target?.type==='openai' && !browserMode" dense outlined emit-value map-options
          :label="$t('OpenAI connection')" :model-value="draft.type"
          :options="[{label:'OpenAI API',value:'openai'},{label:$t('Sign in with ChatGPT'),value:'codex'}]"
          :disable="saving || !!draft.apiKey || !!draft.model" @update:model-value="selectRoute" />
        <AgentForm :key="draft.id" v-model="draft" />
        <q-toggle v-if="direct(draft.type)&&canProtect" dense v-model="remember" label="Remember key using device key storage" />
        <div v-if="problem" class="text-negative" role="alert">{{problem}}</div>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn :label="$t('Cancel')" @click="close" />
        <q-btn color="primary" :label="$t('Save')" :disable="saving || !acceptsModel(draft, draft.model) || !draft.name.trim() || (direct(draft.type) && (!draft.apiKey.trim() || !draft.model.trim()))" @click="save" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { browserMode } from '@/boot/host';
import AgentForm from './AgentForm.vue';
import type { AgentProfile } from '@/services/agents/types';
import { acceptsModel, direct, newProfile, typeInfo } from '@/services/agents/types';
import { useSettingsStore } from '@/stores/settings';
import { useChatStore } from '@/stores/chat';

/** The profile to edit (a copy is edited); null closes the dialog. */
const target = defineModel<AgentProfile | null>({ required: true });
const settings = useSettingsStore();
const chat = useChatStore();
import {canProtect,seal,unlock} from '@/services/agents/vault';
const saving=ref(false),remember=ref(false),problem=ref('');
const draft = ref<AgentProfile | null>(null);
const isNew = computed(() => !settings.agent(target.value?.id));
const info = computed(() => typeInfo(draft.value?.type ?? 'claude'));

watch(target, (t) => {
  draft.value=t?{...t}:null;
  remember.value=!!t?.sealedKey;
  problem.value='';
  if(draft.value?.sealedKey)void unlock(draft.value).catch(()=>{if(target.value===t)problem.value='Could not unlock the saved key. Enter it again.'});
}, { immediate: true });

const routes = [
  {label:'Anthropic', value:'anthropic'},
  {label:'Claude via OpenRouter', value:'openrouter'},
];
function selectRoute(type: 'anthropic' | 'openrouter' | 'openai' | 'codex') {
  if (!target.value || draft.value?.type === type) return;
  draft.value = type === target.value.type ? {...target.value}
    : type === 'codex' ? {...newProfile('codex', 'ChatGPT via Codex'), chatGPTOnly:true}
    : {...newProfile('openrouter', 'Claude via OpenRouter'), claudeOnly: true};
  remember.value = false;
  problem.value = '';
}
function close() {
  target.value = null;
}
async function save() {
  if (!draft.value) return;
  draft.value.name = draft.value.name.trim();
  draft.value.configDir ??= '';
  const current=draft.value;
  try{
    saving.value=true;
    if(remember.value)current.sealedKey=await seal(current);
    else delete current.sealedKey;
  }catch{problem.value='Cannot save with device key storage. Try a session key.';return}
  finally{saving.value=false}
  if(current!==draft.value)return;
  if (isNew.value && !settings.s.enabledTypes.includes(current.type)) settings.s.enabledTypes.push(current.type);
  settings.upsertAgent(current);
  chat.invalidate(draft.value.id);
  close();
}
</script>
