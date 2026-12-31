<template>
  <q-expansion-item dense :label="$t('Publication sections')" header-class="q-px-none">
    <div class="text-caption">
      Start a new page at a heading. HTML print and Word support layout changes. Blank running text inherits the
      document setting.
    </div>
    <q-select dense v-model="start" emit-value map-options :label="$t('Start at heading')" :options="headings" />
    <template v-if="start !== null">
      <q-toggle dense v-model="layout.landscape" :label="$t('Landscape')" />
      <q-select dense v-model="layout.columns" :label="$t('Columns')" :options="[1, 2, 3]" />
      <q-input dense maxlength="100" :label="$t('Section header')" v-model="layout.header" />
      <q-input dense maxlength="100" :label="$t('Section footer')" v-model="layout.footer" />
      <q-btn flat dense no-caps :label="$t('Apply section')" @click="apply(true)" />
      <q-btn flat dense no-caps v-if="existing" :label="$t('Remove section')" @click="apply(false)" />
    </template>
    <div v-else-if="!headings.length" class="text-caption">Add a heading first.</div>
    <div v-pre class="text-caption q-my-sm">
      For automatic numbering on export, write {{figure:map}} or {{table:sales}} in a caption. Refer to it with
      {{ref:map}} or {{ref:sales}}. Mark {{index:term}} to list its headings in the index.
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { sections } from '@/services/outline';
import { defaultSection, sectionAt, setSection } from '@/services/sections';
import { useDocumentsStore } from '@/stores/documents';
const docs = useDocumentsStore(),
  source = computed(() => docs.active?.content ?? '');
const headings = computed(() =>
  sections(source.value)
    .filter((s) => !s.nested)
    .map((s) => ({ label: s.label, value: s.start })),
);
const start = ref<number | null>(null),
  layout = ref(defaultSection());
const existing = computed(() => (start.value === null ? undefined : sectionAt(source.value, start.value)));
watch([source, () => docs.activeId], () => (start.value = null));
watch(start, () => (layout.value = existing.value?.value ?? defaultSection()));
function apply(save: boolean) {
  if (start.value === null || !docs.active) return;
  docs.update(docs.active.id, setSection(source.value, start.value, save ? layout.value : undefined));
  docs.active.externalRev++;
}
</script>
