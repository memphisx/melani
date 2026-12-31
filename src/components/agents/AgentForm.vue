<template>
  <div class="q-gutter-sm">
    <q-input v-model="p.name" dense outlined :label="$t('Name')" hint="e.g. “Claude — Work” or “Ollama — Home server”"
      :rules="[(v) => !!v?.trim() || 'Give this assistant a name']" />

    <template v-if="p.type === 'claude' || p.type === 'hermes-cli'">
      <q-input v-model="p.binary" dense outlined :label="$t('Command or path')">
        <template #append><q-btn dense :label="$t('Detect')" @click="detect" /></template>
      </q-input>
    </template>

    <q-input v-if="p.type === 'claude'" v-model="p.configDir" dense outlined clearable
      :label="$t('Claude config directory (CLAUDE_CONFIG_DIR)')"
      hint="Use a separate directory per subscription, e.g. ~/.claude-work. Empty = default (~/.claude).">
      <template #append><q-btn flat dense round icon="folder_open" @click="pickDir" /></template>
    </q-input>

    <template v-if="p.type === 'ollama' || p.type === 'hermes-api'">
      <q-input v-model.trim="p.url" dense outlined :label="p.type === 'ollama' ? 'Server URL' : 'API base URL'" />
      <q-input v-if="p.type === 'hermes-api'" v-model="p.apiKey" dense outlined type="password" autocomplete="off" :label="$t('API key')"
        hint="Kept in memory until you close or reload the app" />
      <q-select v-model="p.model" dense outlined :label="$t('Model')" :hint="modelHint" :options="models" use-input
        new-value-mode="add-unique" fill-input hide-selected input-debounce="0" @new-value="(v, done) => done(v)" />
    </template>

    <div class="row items-center q-gutter-sm q-pt-xs">
      <q-btn icon="network_check" :label="$t('Test connection')" :loading="testing" @click="test" />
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
import { computed } from 'vue';
import type { AgentProfile } from '@/services/agents/types';
import { destination, profileLocality } from '@/services/agents/types';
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
