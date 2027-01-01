<template>
  <q-list bordered separator class="rounded-borders">
    <q-item v-for="t in available" :key="t.type" clickable @click="toggle(t.type,!s.enabledTypes.includes(t.type))">
      <q-item-section side top>
        <q-checkbox @click.stop :aria-label="t.label" :model-value="s.enabledTypes.includes(t.type)" @update:model-value="toggle(t.type, $event)" />
      </q-item-section>
      <q-item-section avatar>
        <q-avatar size="32px" :color="t.color" text-color="white" :icon="t.icon" font-size="18px" />
      </q-item-section>
      <q-item-section>
        <q-item-label>{{ t.label }}</q-item-label>
        <q-item-label caption>{{ $t(t.description) }}</q-item-label>
      </q-item-section>
    </q-item>
  </q-list>
</template>

<script setup lang="ts">
import {browserMode} from '@/boot/host';
import { requiresDesktop,AGENT_TYPES, type AgentType } from '@/services/agents/types';
import { useSettingsStore } from '@/stores/settings';

const available=AGENT_TYPES.filter(t=>!browserMode||!requiresDesktop(t.type));
const s = useSettingsStore().s;
function toggle(t: AgentType, on: boolean) {
  s.enabledTypes = on ? [...new Set([...s.enabledTypes, t])] : s.enabledTypes.filter((x) => x !== t);
}
</script>
