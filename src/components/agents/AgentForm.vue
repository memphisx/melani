<template>
  <div class="q-gutter-sm">
    <q-input v-model="p.name" dense outlined label="Name" hint="e.g. “Claude — Work” or “Ollama — Home server”"
      :rules="[(v) => !!v?.trim() || 'Give this assistant a name']" />

    <template v-if="p.type === 'claude' || p.type === 'hermes-cli'">
      <q-input v-model="p.binary" dense outlined label="Command or path">
        <template #append><q-btn dense label="Detect" @click="detect" /></template>
      </q-input>
    </template>

    <q-input v-if="p.type === 'claude'" v-model="p.configDir" dense outlined clearable
      label="Claude config directory (CLAUDE_CONFIG_DIR)"
      hint="Use a separate directory per subscription, e.g. ~/.claude-work. Empty = default (~/.claude).">
      <template #append><q-btn flat dense round icon="folder_open" @click="pickDir" /></template>
    </q-input>

    <template v-if="p.type === 'ollama' || p.type === 'hermes-api'">
      <q-input v-model="p.url" dense outlined :label="p.type === 'ollama' ? 'Server URL' : 'API base URL'" />
      <q-input v-if="p.type === 'hermes-api'" v-model="p.apiKey" dense outlined type="password" autocomplete="off" label="API key"
        hint="Kept in memory until you close or reload the app" />
      <q-select v-model="p.model" dense outlined label="Model" :options="models" use-input
        new-value-mode="add-unique" fill-input hide-selected input-debounce="0" @new-value="(v, done) => done(v)" />
    </template>

    <div class="row items-center q-gutter-sm q-pt-xs">
      <q-btn icon="network_check" label="Test connection" :loading="testing" @click="test" />
      <q-chip v-if="locality" dense square :icon="locality === 'local' ? 'computer' : 'public'"
        :color="locality === 'local' ? 'positive' : 'warning'" text-color="black">
        {{ locality === 'local' ? 'Data stays on this machine' : 'Data leaves this machine' }}
      </q-chip>
    </div>
    <q-banner v-if="result" dense rounded :class="result.ok ? 'bg-positive text-white' : 'bg-negative text-white'" class="text-caption">
      <template #avatar><q-icon :name="result.ok ? 'check_circle' : 'error'" /></template>
      {{ result.message }}
    </q-banner>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AgentProfile } from '@/services/agents/types';
import { profileLocality } from '@/services/agents/types';
import { testAgent, type TestResult } from '@/services/agents/registry';
import { host } from '@/boot/host';

const p = defineModel<AgentProfile>({ required: true });
const testing = ref(false);
const result = ref<TestResult | null>(null);
const models = ref<string[]>([]);
const locality = computed(() => profileLocality(p.value));

async function test() {
  testing.value = true;
  result.value = await testAgent(p.value);
  if (result.value.models?.length) {
    models.value = result.value.models;
    if (!p.value.model) p.value.model = models.value[0]!;
  }
  testing.value = false;
}

async function detect() {
  const found = await host.call('process:which', { cmd: p.value.type === 'claude' ? 'claude' : 'hermes' });
  result.value = found ? { ok: true, message: `Found ${found}` } : { ok: false, message: 'Not found on PATH' };
  if (found) p.value.binary = found;
}

async function pickDir() {
  const d = await host.call('dialog:openFolder');
  if (d) p.value.configDir = d;
}
</script>
