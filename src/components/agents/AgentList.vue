<template>
  <div class="q-gutter-md">
    <div v-if="!s.enabledTypes.length" class="mm-text-2 text-body2">Select at least one assistant type first.</div>
    <div v-for="t in types" :key="t.type">
      <div class="row items-center q-mb-xs">
        <q-avatar size="22px" :color="t.color" text-color="white" :icon="t.icon" font-size="13px" class="q-mr-sm" />
        <div class="text-subtitle2 col">{{ t.label }}</div>
        <q-btn dense icon="add" :label="$t('Add')" @click="editing = newProfile(t.type, suggestName(t.type))" />
      </div>
      <q-list bordered separator class="rounded-borders">
        <q-item v-for="a in byType(t.type)" :key="a.id">
          <q-item-section side>
            <q-toggle :model-value="a.enabled" dense @update:model-value="(v) => setEnabled(a, v)" />
          </q-item-section>
          <q-item-section>
            <q-item-label>{{ a.name }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ summary(a) }}</q-item-label>
          </q-item-section>
          <q-item-section side>
            <div class="row no-wrap items-center">
              <q-icon :name="profileLocality(a) === 'local' ? 'computer' : 'public'" size="18px" class="q-mr-sm"
                :color="profileLocality(a) === 'local' ? 'positive' : 'warning'">
                <q-tooltip>{{ destination(a) }}</q-tooltip>
              </q-icon>
              <q-btn flat dense round size="sm" icon="edit" @click="editing = a" />
              <q-btn flat dense round size="sm" icon="delete_outline" @click="remove(a)" />
            </div>
          </q-item-section>
        </q-item>
        <q-item v-if="!byType(t.type).length">
          <q-item-section class="mm-text-2 text-caption">No {{ t.label }} assistants yet. Add one, or several (for example a personal and a work account).</q-item-section>
        </q-item>
      </q-list>
    </div>
    <AgentDialog v-model="editing" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import AgentDialog from './AgentDialog.vue';
import { destination, AGENT_TYPES, newProfile, profileLocality, type AgentProfile, type AgentType } from '@/services/agents/types';
import { useSettingsStore } from '@/stores/settings';
import { useChatStore } from '@/stores/chat';

const $q = useQuasar();
const settings = useSettingsStore();
const chat = useChatStore();
const s = settings.s;
const editing = ref<AgentProfile | null>(null);
const types = computed(() => AGENT_TYPES.filter((t) => s.enabledTypes.includes(t.type)));
const byType = (t: AgentType) => s.agents.filter((a) => a.type === t);

function suggestName(t: AgentType) {
  const n = byType(t).length;
  const base = AGENT_TYPES.find((x) => x.type === t)!.label.split(' /')[0]!;
  return n ? `${base} ${n + 1}` : base;
}

function summary(a: AgentProfile) {
  switch (a.type) {
    case 'codex': return a.chatGPTOnly ? 'ChatGPT · Codex' : a.binary || 'codex';
    case 'claude': return `${a.binary || 'claude'} · ${a.configDir ? 'config: ' + a.configDir : 'default config'}`;
    case 'hermes-cli': return a.binary || 'hermes';
    default: return `${a.url} · ${a.model || 'no model'}`;
  }
}

function setEnabled(a: AgentProfile, v: boolean) {
  settings.upsertAgent({ ...a, enabled: v });
  chat.invalidate(a.id);
}

function remove(a: AgentProfile) {
  const projects = Object.values(s.projectAgents).filter((b) => b.allowed.includes(a.id)).length;
  $q.dialog({
    title: `Remove “${a.name}”?`,
    message: projects ? `It is connected to ${projects} project(s); they will be disconnected from it.` : 'This only removes it from Melani.',
    cancel: true,
    ok: { label: 'Remove', color: 'negative' },
  }).onOk(() => {
    chat.invalidate(a.id);
    settings.removeAgent(a.id);
  });
}
</script>
