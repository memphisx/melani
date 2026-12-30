<template>
  <q-item v-close-popup clickable :active="active" active-class="text-primary" @click="emit('click')">
    <q-item-section avatar style="min-width: 32px">
      <q-avatar size="22px" :color="info.color" text-color="white" :icon="info.icon" font-size="13px" />
    </q-item-section>
    <q-item-section>
      <q-item-label>{{ agent.name }}</q-item-label>
      <q-item-label caption>{{ info.label }}{{ agent.model ? ' · ' + agent.model : '' }}</q-item-label>
    </q-item-section>
    <q-item-section side>
      <q-icon :name="profileLocality(agent) === 'local' ? 'computer' : 'public'" size="16px"
        :color="profileLocality(agent) === 'local' ? 'positive' : 'warning'" />
    </q-item-section>
  </q-item>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { profileLocality, typeInfo, type AgentProfile } from '@/services/agents/types';

const props = defineProps<{ agent: AgentProfile; active?: boolean }>();
const emit = defineEmits<{ click: [] }>();
const info = computed(() => typeInfo(props.agent.type));
</script>
