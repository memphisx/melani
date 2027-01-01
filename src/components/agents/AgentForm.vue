<template>
  <div class="q-gutter-sm">
    <div class="text-caption" role="note">{{ $t(typeInfo(p.type).description) }}</div>
    <template v-if="p.type==='claude'||p.type==='codex'">
      <div v-if="p.type==='claude'" class="text-caption">{{ $t('Install Claude Code once, then sign in through your browser with your Claude account. Check your plan before sending.') }}</div>
      <div v-if="p.type==='codex'" class="text-caption">{{ $t('Install Codex once. Sign in through your browser or test an existing sign-in. Codex uses the account shared with other Codex sessions.') }}</div>
      <div v-if="override" class="text-negative" role="alert">{{ $t('An Anthropic API key is set on this computer. Claude Code may bill the API instead of your plan.') }}</div>
      <div class="row q-gutter-xs">
        <q-btn v-if="p.type==='claude'" dense flat no-caps icon="open_in_new" :label="$t('Installation guide')" @click="host.call('claude:setup')" />
        <q-btn v-if="p.type==='codex'" dense flat no-caps icon="open_in_new" :label="$t('Installation guide')" @click="host.call('codex:setup')" />
        <q-btn v-if="!login" dense flat no-caps icon="login" :label="p.type==='codex'?$t('Sign in with ChatGPT'):$t('Sign in through Claude Code')" @click="signIn" />
        <q-btn v-else dense flat no-caps :label="$t('Cancel')" @click="cancelLogin" />
      </div>
      <div class="text-caption" role="status">{{ $t(loginStatus) }}</div>
    </template>
    <div v-if="p.type==='openrouter'" class="text-caption" role="note">{{ $t('Use an OpenRouter key. OpenRouter routes your text to a provider and bills separately from Claude subscriptions.') }}</div>
    <div v-if="p.type==='openrouter' && p.claudeOnly" class="text-caption">anthropic/claude-…</div>
    <q-btn v-if="p.type==='openai'||p.type==='anthropic'||p.type==='openrouter'" dense flat no-caps icon="open_in_new" :label="$t('Get an API key')" @click="getKey" />
    <DeviceModel v-if="p.type==='device'" v-model="p"/>
    <q-input v-model="p.name" dense outlined :label="$t('Name')" hint="e.g. “Claude — Work” or “Ollama — Home server”"
      :rules="[(v) => !!v?.trim() || 'Give this assistant a name']" />

    <q-expansion-item v-if="requiresDesktop(p.type)" dense :label="$t('Advanced settings')">
      <q-input v-model="p.binary" dense outlined :label="$t('Command or path')">
        <template #append><q-btn dense :label="$t('Detect')" @click="detect" /></template>
      </q-input>
    <q-input v-if="p.type === 'claude'" v-model="p.configDir" dense outlined clearable
      :label="$t('Claude config directory (CLAUDE_CONFIG_DIR)')"
      hint="Use a separate directory per subscription, e.g. ~/.claude-work. Empty = default (~/.claude).">
      <template #append><q-btn flat dense round icon="folder_open" @click="pickDir" /></template>
    </q-input>

    </q-expansion-item>
    <template v-if="!requiresDesktop(p.type)&&p.type!=='device'">
      <q-input v-if="!direct(p.type)" v-model.trim="p.url" dense outlined :label="p.type === 'ollama' ? 'Server URL' : 'API base URL'" />
      <q-input v-if="p.type !== 'ollama'" v-model.trim="p.apiKey" dense outlined type="password" autocomplete="off" :label="$t('API key')"
        :hint="$t('Session only unless remembered. Test connection to list models.')" />
      <q-expansion-item dense :label="$t('Cost estimates and monthly warning')">
        <div class="text-caption">{{ $t('Enter the current USD rates per million tokens. Estimates exclude other fees and activity outside this profile. Warnings are not spending caps.') }}</div>
        <q-input dense v-model.number="p.inputRate" type="number" min="0" :label="$t('Input USD per million')"/>
        <q-input dense v-model.number="p.outputRate" type="number" min="0" :label="$t('Output USD per million')"/>
        <q-input dense v-model.number="p.budget" type="number" min="0" :label="$t('Monthly warning in USD')"/>
        <div v-if="p.budget&&!p.inputRate&&!p.outputRate" class="text-warning">{{ $t('Set rates to activate warnings.') }}</div>
      </q-expansion-item>
      <q-select v-model="p.model" dense outlined :label="$t('Model')" :hint="modelHint" :options="models" use-input
        new-value-mode="add-unique" fill-input hide-selected input-debounce="0" @new-value="(v, done) => done(v)" />
    </template>

    <div v-if="p.type!=='device'" class="row items-center q-gutter-sm q-pt-xs">
      <q-btn :disable="!!login" icon="network_check" :label="$t('Test connection')" :loading="testing" @click="test" />
      <q-chip v-if="locality" dense square :icon="locality === 'local' ? 'computer' : 'public'"
        :color="locality === 'local' ? 'positive' : 'warning'" text-color="black">
        {{ destination(p) }}
      </q-chip>
    </div>
    <q-banner v-if="result" dense rounded :class="result.ok ? 'bg-positive text-white' : 'bg-negative text-white'" class="text-caption">
      <template #avatar><q-icon :name="result.ok ? 'check_circle' : 'error'" /></template>
      {{ p.type==='codex' ? $t(result.message) : result.message }}
    </q-banner>
  </div>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { keyPages } from '../../../src-shared/key-pages';
import DeviceModel from "./DeviceModel.vue";
import { onMounted,computed,ref,shallowRef,onBeforeUnmount,watch } from 'vue';
import type { AgentProfile } from '@/services/agents/types';
import {ProcessSession} from '@/services/agents/process-session';
import { requiresDesktop,typeInfo,direct,destination, profileLocality } from '@/services/agents/types';
import { useConnection } from '@/services/agents/connection';
import { testAgent } from '@/services/agents/registry';
import { browserMode,host } from '@/boot/host';

const p = defineModel<AgentProfile>({ required: true });
const { testing, result, models, unlisted, test, reset } = useConnection(p, testAgent);
onMounted(()=>{
 const {type,url,apiKey}=p.value;
 if(!apiKey&&((type==='lmstudio'&&url==='http://127.0.0.1:1234/v1')||(type==='ollama'&&url==='http://127.0.0.1:11434')))void test();
});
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
    if (p.value.type === 'codex') {
      loginStatus.value = code === 0 ? '' : 'Codex sign-in failed. Check your installation.';
      if (code === 0) void test();
      return;
    }
    loginStatus.value=code===0?'Signed in through Claude Code. Check your billing account before sending.':'Sign-in failed. Check your Claude Code installation and try again.';
  });
  login.value=session;
  loginStatus.value='Finish signing in through your browser.';
  timer=setTimeout(() => {
    cancelLogin();
    loginStatus.value='Sign-in timed out. Try again.';
  },180000);
  try{
    const dir=p.value.configDir?.trim();
    await session.start(p.value.binary||p.value.type,p.value.type==='codex'?['login']:['auth','login'],dir?{env:{CLAUDE_CONFIG_DIR:dir}}:undefined);
    if(login.value!==session)session.kill();
  }catch{
    if(login.value===session){cancelLogin();loginStatus.value=p.value.type==='codex'?'Codex sign-in failed. Check your installation.':'Sign-in failed. Check your Claude Code installation and try again.';}
  }
}
function getKey(){
  const type=p.value.type;
  if (type !== 'openai' && type !== 'anthropic' && type !== 'openrouter') return;
  if (browserMode) window.open(keyPages[type], '_blank', 'noopener,noreferrer');
  else void host.call('assistant:keyPage',{type});
}
async function detect() {
  const found = await host.call('process:which', { cmd: p.value.type==='hermes-cli'?'hermes':p.value.type });
  reset();
  if (found) p.value.binary = found;
  result.value = found ? { ok: true, message: `Found ${found}` } : { ok: false, message: translateNotice('Not found on PATH') };
}

async function pickDir() {
  const d = await host.call('dialog:openFolder');
  if (d) p.value.configDir = d;
}
</script>
