<template>
  <div class="q-gutter-sm">
    <div class="text-caption" role="note">{{ $t(typeInfo(p.type).description) }}</div>
    <template v-if="p.type==='claude'">
      <div class="text-caption">{{ $t('Install Claude Code once, then sign in through your browser with your Claude account. Check your plan before sending.') }}</div>
      <div v-if="override" class="text-negative" role="alert">{{ $t('An Anthropic API key is set on this computer. Claude Code may bill the API instead of your plan.') }}</div>
      <div class="row q-gutter-xs">
        <q-btn dense flat no-caps icon="open_in_new" :label="$t('Installation guide')" @click="host.call('claude:setup')" />
        <q-btn v-if="!login" dense flat no-caps icon="login" :label="$t('Sign in through Claude Code')" @click="signIn" />
        <q-btn v-else dense flat no-caps :label="$t('Cancel')" @click="cancelLogin" />
      </div>
      <div class="text-caption" role="status">{{ $t(loginStatus) }}</div>
    </template>
    <q-btn v-if="direct(p.type)" dense flat no-caps icon="open_in_new" :label="$t('Get an API key')" @click="getKey" />
    <q-input v-model="p.name" dense outlined :label="$t('Name')" hint="e.g. “Claude — Work” or “Ollama — Home server”"
      :rules="[(v) => !!v?.trim() || 'Give this assistant a name']" />

    <q-expansion-item v-if="p.type === 'claude' || p.type === 'hermes-cli'" dense :label="$t('Advanced settings')">
      <q-input v-model="p.binary" dense outlined :label="$t('Command or path')">
        <template #append><q-btn dense :label="$t('Detect')" @click="detect" /></template>
      </q-input>
    <q-input v-if="p.type === 'claude'" v-model="p.configDir" dense outlined clearable
      :label="$t('Claude config directory (CLAUDE_CONFIG_DIR)')"
      hint="Use a separate directory per subscription, e.g. ~/.claude-work. Empty = default (~/.claude).">
      <template #append><q-btn flat dense round icon="folder_open" @click="pickDir" /></template>
    </q-input>

    </q-expansion-item>
    <template v-if="p.type === 'ollama' || p.type === 'hermes-api' || direct(p.type)">
      <q-input v-if="!direct(p.type)" v-model.trim="p.url" dense outlined :label="p.type === 'ollama' ? 'Server URL' : 'API base URL'" />
      <q-input v-if="p.type !== 'ollama'" v-model.trim="p.apiKey" dense outlined type="password" autocomplete="off" :label="$t('API key')"
        :hint="$t('Session only. Test connection to list models, then choose one.')" />
      <q-select v-model="p.model" dense outlined :label="$t('Model')" :hint="modelHint" :options="models" use-input
        new-value-mode="add-unique" fill-input hide-selected input-debounce="0" @new-value="(v, done) => done(v)" />
    </template>

    <div class="row items-center q-gutter-sm q-pt-xs">
      <q-btn :disable="!!login" icon="network_check" :label="$t('Test connection')" :loading="testing" @click="test" />
      <q-chip v-if="locality" dense square :icon="locality === 'local' ? 'computer' : 'public'"
        :color="locality === 'local' ? 'positive' : 'warning'" text-color="black">
        {{ destination(p) }}
      </q-chip>
    </div>
    <q-banner v-if="result" dense rounded :class="result.ok ? 'bg-positive text-white' : 'bg-negative text-white'" class="text-caption">
      <template #avatar><q-icon :name="result.ok ? 'check_circle' : 'error'" /></template>
      {{ result.message }}
    </q-banner>
  </div>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed,ref,shallowRef,onBeforeUnmount,watch } from 'vue';
import type { AgentProfile } from '@/services/agents/types';
import {ProcessSession} from '@/services/agents/process-session';
import { typeInfo,direct,destination, profileLocality } from '@/services/agents/types';
import { useConnection } from '@/services/agents/connection';
import { testAgent } from '@/services/agents/registry';
import { host } from '@/boot/host';

const p = defineModel<AgentProfile>({ required: true });
const { testing, result, models, unlisted, test, reset } = useConnection(p, testAgent);
const locality = computed(() => profileLocality(p.value));
const modelHint = computed(() => {
  if (unlisted.value) return p.value.model
    ? 'This model was not listed. Choose an available model or verify the ID.'
    : 'Select a model from the list or enter its ID.';
  if (!result.value) return 'Test the connection to list models. No document content is sent.';
  return '';
});

const override=ref(false),loginStatus=ref(''),login=shallowRef<ProcessSession>();
if(p.value.type==='claude')void host.call('claude:keyOverride').then(value=>override.value=value);
let timer:ReturnType<typeof setTimeout>|undefined;
function cancelLogin(){
  clearTimeout(timer);
  login.value?.kill();
  login.value=undefined;
  loginStatus.value='';
}
watch(()=>[p.value.binary,p.value.configDir],cancelLogin);
onBeforeUnmount(cancelLogin);
async function signIn(){
  reset();
  const session=new ProcessSession(()=>{},()=>{},code=>{
    if(login.value!==session)return;
    clearTimeout(timer);
    login.value=undefined;
    loginStatus.value=code===0?'Signed in through Claude Code. Check your billing account before sending.':'Sign-in failed. Check your Claude Code installation and try again.';
  });
  login.value=session;
  loginStatus.value='Finish signing in through your browser.';
  timer=setTimeout(cancelLogin,180000);
  try{
    const dir=p.value.configDir?.trim();
    await session.start(p.value.binary||'claude',['auth','login'],dir?{env:{CLAUDE_CONFIG_DIR:dir}}:undefined);
    if(login.value!==session)session.kill();
  }catch{
    if(login.value===session){cancelLogin();loginStatus.value='Sign-in failed. Check your Claude Code installation and try again.';}
  }
}
function getKey(){
  const type=p.value.type;
  if(direct(type))void host.call('assistant:keyPage',{type});
}
async function detect() {
  const found = await host.call('process:which', { cmd: p.value.type === 'claude' ? 'claude' : 'hermes' });
  reset();
  if (found) p.value.binary = found;
  result.value = found ? { ok: true, message: `Found ${found}` } : { ok: false, message: translateNotice('Not found on PATH') };
}

async function pickDir() {
  const d = await host.call('dialog:openFolder');
  if (d) p.value.configDir = d;
}
</script>
