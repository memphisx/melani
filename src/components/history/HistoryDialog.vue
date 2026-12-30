<template>
  <q-dialog :model-value="modelValue" :maximized="$q.screen.lt.sm" @update:model-value="emit('update:modelValue', $event)" @show="load">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '1100px', maxWidth: '95vw', height: '80vh' }">
      <q-card-section class="row items-center q-py-sm">
        <q-icon name="history" size="sm" class="q-mr-sm" />
        <div class="text-h6">History — {{ doc?.name }}</div>
        <q-space />
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-separator />
      <q-splitter :horizontal="$q.screen.lt.sm" v-model="split" class="col" :limits="[20, 50]">
        <template #before>
          <q-list dense separator>
            <q-item
              v-for="v in versions" :key="v.id!" clickable
              :active="v.id === selected" active-class="mm-active"
              @click="select(v.id!)"
            >
              <q-item-section avatar style="min-width: 32px">
                <q-icon :name="sourceIcon[v.source]" size="18px" :class="v.source === 'agent' ? 'mm-accent-text' : 'mm-text-3'" />
              </q-item-section>
              <q-item-section>
                <q-item-label>#{{ v.id }} · {{ fmt(v.ts) }}</q-item-label>
                <q-item-label caption>{{ v.label ?? sourceLabel[v.source] }} · {{ v.size }} chars</q-item-label>
              </q-item-section>
            </q-item>
            <q-item v-if="!versions.length"><q-item-section class="mm-text-3">No history yet</q-item-section></q-item>
          </q-list>
        </template>
        <template #after>
          <div class="column no-wrap fit">
            <q-toolbar class="q-gutter-x-sm wrap q-py-xs" style="min-height: 40px">
              <q-btn-toggle v-model="view" dense no-caps unelevated size="sm"
                :options="[{ label: 'Changes', value: 'diff' }, { label: 'Full text', value: 'full' }]" />
              <q-space />
              <q-btn flat dense no-caps class="mm-accent-text" icon="restore" label="Restore selected" :disable="selectedContent === null" @click="restore" />
            </q-toolbar>
            <q-separator />
            <q-select v-if="view === 'diff'" dense class="q-mx-md" label="Compare selected version with"
              :model-value="target" :options="options" emit-value map-options @update:model-value="compare" />
            <q-scroll-area class="col q-pa-md">
              <DiffView v-if="view === 'diff' && selectedContent !== null && after !== null" :before="selectedContent" :after="after" />
              <pre v-else-if="view === 'full'" class="mm-mono q-ma-none" style="white-space: pre-wrap">{{ selectedContent }}</pre>
            </q-scroll-area>
          </div>
        </template>
      </q-splitter>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { date, Notify } from 'quasar';
import DiffView from './DiffView.vue';
import { listVersions, reconstruct } from '@/services/history';
import type { VersionRecord, VersionSource } from '@/services/db';
import { useDocumentsStore } from '@/stores/documents';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const docs = useDocumentsStore();
const doc = computed(() => docs.active);
const versions = ref<VersionRecord[]>([]);
const selected = ref<number | null>(null);
const selectedContent = ref<string | null>(null);
const split = ref(30);
const view = ref<'diff' | 'full'>('diff');

const sourceIcon: Record<VersionSource, string> = {
  user: 'edit', agent: 'auto_awesome', external: 'sync', restore: 'restore', open: 'folder_open',
};
const sourceLabel: Record<VersionSource, string> = {
  user: 'Saved', agent: 'Assistant edit', external: 'Changed on disk', restore: 'Restored', open: 'Opened',
};
const fmt = (ts: number) => date.formatDate(ts, 'MMM D, YYYY HH:mm:ss');

const target = ref(0);
const comparison = ref<string | null>(null);
const after = computed(() => target.value ? comparison.value : doc.value?.content ?? '');
const options = computed(() => [
  { label: 'Current draft', value: 0 },
  ...versions.value.map(v => ({ label: '#' + v.id + ' · ' + fmt(v.ts), value: v.id! })),
]);
async function compare(id: number) {
  target.value = id;
  comparison.value = null;
  if (!id) return;
  const text = await reconstruct(id);
  if (target.value === id) comparison.value = text;
}
async function load() {
  selected.value = selectedContent.value = null;
  target.value = 0;
  versions.value = [];
  versions.value = doc.value?.path ? await listVersions(doc.value.path) : [];
  if (versions.value[0]) await select(versions.value[0].id!);
}

async function select(id: number) {
  selected.value = id;
  selectedContent.value = null;
  const text = await reconstruct(id);
  if (selected.value === id) selectedContent.value = text;
}

async function restore() {
  if (!doc.value || selectedContent.value === null) return;
  await docs.replaceContent(doc.value.id, selectedContent.value, 'restore', `Restored from ${fmt(versions.value.find((v) => v.id === selected.value)!.ts)}`);
  Notify.create({ type: 'positive', message: 'Version restored — save to write it to disk.' });
  emit('update:modelValue', false);
}
</script>
