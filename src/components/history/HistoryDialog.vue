<template>
  <q-dialog :model-value="modelValue" :maximized="$q.screen.lt.sm" @update:model-value="emit('update:modelValue', $event)" @show="load">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '1100px', maxWidth: '95vw', height: '80vh' }">
      <q-card-section class="row no-wrap items-center q-py-sm">
        <q-icon name="history" size="sm" class="q-mr-sm" />
        <div class="text-h6 ellipsis" :title="doc?.name">History — {{ doc?.name }}</div>
        <q-space />
        <q-btn flat round dense icon="close" :aria-label="$t('Close history')" v-close-popup />
      </q-card-section>
      <q-separator />
      <q-splitter :horizontal="$q.screen.lt.sm" v-model="split" class="col" :limits="[20, 50]">
        <template #before>
          <q-list dense separator>
            <q-item v-if="!browserMode && !gitLoaded" clickable :disable="loadingGit" @click="loadGit">
              <q-item-section avatar><q-icon name="history" /></q-item-section>
              <q-item-section>{{ loadingGit ? 'Reading Git…' : 'Load Git history' }}</q-item-section>
            </q-item>
            <q-item v-if="gitMessage"><q-item-section class="text-caption" role="status">{{ gitMessage }}</q-item-section></q-item>
            <q-item v-for="v in rows" :key="v.id" clickable :active="v.id === selected" active-class="mm-active" @click="select(v.id)">
              <q-item-section avatar style="min-width: 32px">
                <q-icon :name="v.icon" size="18px" :class="v.accent ? 'mm-accent-text' : 'mm-text-3'" />
              </q-item-section>
              <q-item-section style="min-width: 0">
                <q-item-label>{{ v.name }}</q-item-label>
                <q-item-label caption style="overflow-wrap: anywhere">{{ v.label }}</q-item-label>
              </q-item-section>
            </q-item>
            <q-item v-if="!rows.length"><q-item-section class="mm-text-3">No history yet</q-item-section></q-item>
          </q-list>
        </template>
        <template #after>
          <div class="column no-wrap fit">
            <q-toolbar class="q-gutter-x-sm wrap q-py-xs" style="min-height: 40px">
              <q-btn-toggle v-model="view" dense no-caps unelevated size="sm"
                :options="[{ label: 'Changes', value: 'diff' }, { label: 'Full text', value: 'full' }]" />
              <q-space />
              <q-btn v-if="typeof selected === 'string'" flat dense no-caps class="mm-accent-text" icon="content_copy"
                :label="$t('Open as draft')" :disable="selectedContent === null" @click="copyRevision" />
              <q-btn v-else flat dense no-caps class="mm-accent-text" icon="restore" :label="$t('Restore selected')"
                :disable="selectedContent === null" @click="confirming = true" />
            </q-toolbar>
            <q-separator />
            <q-banner v-if="confirming" class="q-mx-sm">
              Restore {{ rows.find(r => r.id === selected)?.name }} to the editor? The current draft will be kept in local history.
              <template #action>
                <q-btn flat :label="$t('Cancel')" @click="confirming = false" />
                <q-btn color="primary" :label="$t('Restore draft')" :loading="restoring" @click="restore" />
              </template>
            </q-banner>
            <q-select v-if="view === 'diff'" dense class="q-mx-md" :label="$t('Compare selected version with')"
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
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, watch } from 'vue';
import { date, Notify } from 'quasar';
import { browserMode, host } from '@/boot/host';
import type { GitRevision } from 'src-shared/host-api';
import DiffView from './DiffView.vue';
import { listVersions, reconstruct } from '@/services/history';
import type { VersionRecord, VersionSource } from '@/services/db';
import { useDocumentsStore } from '@/stores/documents';

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const docs = useDocumentsStore();
const doc = computed(() => docs.active);
const versions = ref<VersionRecord[]>([]);
type RevisionId = number | string;
const selected = ref<RevisionId | null>(null);
const git = ref<GitRevision[]>([]);
const gitMessage = ref('');
const loadingGit = ref(false);
const gitLoaded = ref(false);
const confirming = ref(false);
const restoring = ref(false);
let session = 0;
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

const rows = computed(() => [
  ...versions.value.map(v => ({
    id: v.id!, name: '#' + v.id + ' · ' + fmt(v.ts), ts: v.ts, icon: sourceIcon[v.source],
    accent: v.source === 'agent', label: (v.label ?? sourceLabel[v.source]) + ' · ' + v.size + ' chars',
  })),
  ...git.value.map(v => ({
    id: v.commit, name: 'Git ' + v.commit.slice(0, 8) + ' · ' + fmt(v.ts), ts: v.ts,
    icon: 'history', accent: false, label: v.subject,
  })),
].sort((a, b) => b.ts - a.ts));

const target = ref<RevisionId>(0);
const comparison = ref<string | null>(null);
const after = computed(() => target.value ? comparison.value : doc.value?.content ?? '');
const options = computed(() => [
  { label: 'Current draft', value: 0 },
  ...rows.value.map(v => ({ label: v.name, value: v.id })),
]);

async function loadGit() {
  if (!doc.value?.path || loadingGit.value) return;
  const current = session;
  loadingGit.value = true;
  gitMessage.value = '';
  try {
    const revisions = await host.call('git:history', { path: doc.value.path });
    if (current !== session) return;
    git.value = revisions;
    gitLoaded.value = true;
    if (!revisions.length) gitMessage.value = 'No commits for this path on the current branch.';
    else if (revisions.length === 100) gitMessage.value = 'Showing the latest 100 commits for this path.';
    if (selected.value === null && revisions[0]) await select(revisions[0].commit);
  } catch (error) {
    if (current === session) gitMessage.value = String(error);
  } finally { if (current === session) loadingGit.value = false; }
}

async function read(id: RevisionId) {
  try {
    if (typeof id === 'number') return await reconstruct(id);
    return await host.call('git:revision', { path: doc.value!.path!, commit: id });
  } catch (error) {
    Notify.create({ type: 'negative', message: String(error) });
    return null;
  }
}
async function compare(id: RevisionId) {
  const current = session;
  target.value = id;
  comparison.value = null;
  if (!id) return;
  const text = await read(id);
  if (current === session && target.value === id) comparison.value = text;
}
watch(() => props.modelValue, open => { if (!open) session++; });
watch(() => doc.value?.id, () => { if (props.modelValue) emit('update:modelValue', false); });
async function load() {
  const current = ++session;
  selected.value = selectedContent.value = null;
  target.value = 0;
  confirming.value = gitLoaded.value = loadingGit.value = false;
  gitMessage.value = '';
  git.value = [];
  versions.value = [];
  const list = doc.value?.path ? await listVersions(doc.value.path) : [];
  if (session !== current) return;
  versions.value = list;
  if (list[0]) await select(list[0].id!);
}
async function select(id: RevisionId) {
  const current = session;
  confirming.value = false;
  selected.value = id;
  selectedContent.value = null;
  const text = await read(id);
  if (session === current && selected.value === id) selectedContent.value = text;
}
function copyRevision() {
  if (!doc.value || typeof selected.value !== 'string' || selectedContent.value === null) return;
  const name = doc.value.name.replace(/\.[^.]+$/, '') + ' ' + selected.value.slice(0, 8) + '.md';
  emit('update:modelValue', false);
  docs.newUntitled();
  docs.active!.name = name;
  docs.update(docs.active!.id, selectedContent.value);
}
async function restore() {
  if (restoring.value || !doc.value || selectedContent.value === null || typeof selected.value !== 'number') return;
  restoring.value = true;
  try {
    await docs.replaceContent(doc.value.id, selectedContent.value, 'restore', 'Restored from #' + selected.value);
    Notify.create({ type: 'positive', message: translateNotice('Version restored — save to write it to disk.') });
    emit('update:modelValue', false);
  } catch (error) { Notify.create({ type: 'negative', message: String(error) }); }
  finally { restoring.value = false; }
}
</script>
