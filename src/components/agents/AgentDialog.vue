<template>
  <q-dialog :model-value="!!draft" persistent @update:model-value="(v) => !v && close()">
    <q-card v-if="draft" style="width: 560px; max-width: 95vw">
      <q-card-section class="row items-center q-pb-none">
        <q-avatar size="28px" :color="info.color" text-color="white" :icon="info.icon" class="q-mr-sm" font-size="16px" />
        <div class="text-h6">{{ isNew ? 'Add' : 'Edit' }} {{ info.label }}</div>
      </q-card-section>
      <q-card-section>
        <AgentForm v-model="draft" />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn :label="$t('Cancel')" @click="close" />
        <q-btn color="primary" :label="$t('Save')" :disable="!draft.name.trim() || (direct(draft.type) && (!draft.apiKey.trim() || !draft.model.trim()))" @click="save" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AgentForm from './AgentForm.vue';
import type { AgentProfile } from '@/services/agents/types';
import { direct, typeInfo } from '@/services/agents/types';
import { useSettingsStore } from '@/stores/settings';
import { useChatStore } from '@/stores/chat';

/** The profile to edit (a copy is edited); null closes the dialog. */
const target = defineModel<AgentProfile | null>({ required: true });
const settings = useSettingsStore();
const chat = useChatStore();
const draft = ref<AgentProfile | null>(null);
const isNew = computed(() => !settings.agent(target.value?.id));
const info = computed(() => typeInfo(draft.value?.type ?? 'claude'));

watch(target, (t) => (draft.value = t ? { ...t } : null), { immediate: true });

function close() {
  target.value = null;
}
function save() {
  if (!draft.value) return;
  draft.value.name = draft.value.name.trim();
  draft.value.configDir ??= '';
  settings.upsertAgent(draft.value);
  chat.invalidate(draft.value.id);
  close();
}
</script>
