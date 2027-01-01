<template>
  <div class="col column no-wrap q-pa-md replace-panel">
    <template v-if="batch">
      <div class="text-subtitle1" role="status">{{ batch.items.length }} {{ batch.notes ? (batch.items.length === 1 ? 'quick note updated' : 'quick notes updated') : (batch.items.length === 1 ? 'document edited' : 'documents edited') }}</div>
      <p class="text-caption mm-text-2" v-if="!batch.notes">
        Open a document to review its edits. Bulk save skips new drafts and documents that already had unsaved edits.
        Undo restores text in open tabs. Save again to update files already written.
      </p>
      <p v-else class="text-caption mm-text-2">Changes saved to quick notes on this device.</p>
      <q-list class="col scroll" separator>
        <q-item v-for="item in batch.items" :key="item.id" clickable :disable="working || !lookup.has(item.id)"
          @click="emit('open', lookup.get(item.id)!)">
          <q-item-section style="min-width:0">
            <q-item-label class="ellipsis">{{ lookup.get(item.id)?.name ?? item.id }}</q-item-label>
            <q-item-label v-if="!batch.notes && lookup.has(item.id)" caption class="ellipsis">{{ location(lookup.get(item.id)!) }}</q-item-label>
          </q-item-section>
          <q-item-section side>{{ status(item) }}</q-item-section>
        </q-item>
      </q-list>
      <div class="row items-center q-gutter-sm q-pt-sm">
        <q-btn flat no-caps :label="$t('Finish review')" :disable="working" @click="finish">
          <q-tooltip>Keep edits and clear the group undo</q-tooltip>
        </q-btn>
        <q-space />
        <q-btn flat no-caps icon="undo" :label="$t('Undo replacements')" :disable="working || !canUndo" @click="undo" />
        <q-btn v-if="saveable" no-caps color="primary" :label="'Save eligible files (' + saveable + ')'" :loading="working" @click="save" />
      </div>
    </template>
    <template v-else>
      <form class="row q-col-gutter-sm items-center" @submit.prevent="preview">
        <div class="col-12 col-sm-6">
          <q-input v-model="find" outlined dense :label="$t('Find in Markdown')" :maxlength="500" />
        </div>
        <div class="col-12 col-sm-6">
          <q-input v-model="replacement" outlined dense :label="$t('Replace with')" :maxlength="2000" />
        </div>
        <div class="col-12 col-sm-4">
          <q-select v-model="scope" outlined dense :label="$t('Search in')" :options="scopes" />
        </div>
        <div class="col-12 col-sm row items-center options">
          <q-checkbox v-model="caseSensitive" dense :label="$t('Match case')" />
          <q-checkbox v-model="proseOnly" dense :label="$t('Prose only')" />
          <q-checkbox v-model="regex" dense :label="$t('Regular expression')" />
        </div>
        <div class="col-12 col-sm-auto row justify-end">
          <q-btn v-if="searching" flat no-caps :label="$t('Stop')" @click="clear" />
          <q-btn v-else no-caps type="submit" :label="$t('Preview changes')" :disable="busy || !find || working" />
        </div>
      </form>
      <div class="text-caption mm-text-2 q-py-sm">
        {{ scope === 'Quick notes' ? 'Selected notes save immediately.' : 'Changes open as unsaved edits.' }} Embedded image data is skipped.
        {{ regex ? 'Use $1 or $& for captured text.' : '' }} Leave replacement empty to delete matches.
      </div>
      <q-linear-progress v-if="searching" indeterminate />
      <div v-if="groups && !groups.length" role="status" class="q-my-md">No changes found.</div>
      <template v-else-if="groups">
        <q-separator />
        <div class="row items-center q-py-xs">
          <q-checkbox :model-value="selection(all)" :label="$t('Select all')" @update:model-value="toggle(all)" />
          <q-space />
          <span aria-live="polite">{{ selected.size }} of {{ all.length }} selected · {{ groups.length }} {{ scope === 'Quick notes' ? 'note' : 'document' }}{{ groups.length === 1 ? '' : 's' }}</span>
        </div>
        <div class="col scroll">
          <section v-for="group in visible" :key="group.id" class="q-mb-md">
            <q-checkbox :model-value="selection(group.changes)" :label="group.page.name" @update:model-value="toggle(group.changes)" />
            <div class="text-caption mm-text-2 ellipsis q-pl-sm" :title="location(group.page)">{{ location(group.page) }}</div>
            <q-list dense>
              <q-item v-for="change in group.shown" :key="change.start" class="q-px-sm">
                <q-item-section side>
                  <q-checkbox :model-value="selected.has(change)" :aria-label="group.page.name + ' line ' + change.line"
                    @update:model-value="toggle([change])" />
                </q-item-section>
                <q-item-section class="mm-mono preview">
                  <div @click="toggle([change])" class="cursor-pointer"><span class="mm-text-2">{{ change.line }} · </span>{{ prefix(group.page.content, change) }}<del>{{ short(group.page.content.slice(change.start, change.end)) }}</del><ins>{{ short(change.replacement) }}</ins>{{ suffix(group.page.content, change) }}</div>
                  <details v-if="change.end - change.start > 150 || change.replacement.length > 150">
                    <summary class="cursor-pointer">Full change</summary>
                    <del>{{ group.page.content.slice(change.start, change.end) }}</del>
                    <ins>{{ change.replacement }}</ins>
                  </details>
                </q-item-section>
              </q-item>
            </q-list>
          </section>
          <q-btn v-if="limit < all.length" flat no-caps :label="$t('Show more changes')" @click="limit += 100" />
        </div>
        <q-separator />
        <div class="row justify-end q-pt-sm">
          <q-btn color="primary" no-caps :loading="working" :disable="!selected.size"
            :label="scope === 'Quick notes' ? 'Update selected notes' : 'Apply to drafts'" @click="apply" />
        </div>
      </template>
    </template>
    <div v-if="error" role="alert" class="mm-error q-pa-sm q-mt-sm">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { browserMode } from '@/boot/host';
import { useDocumentsStore, type Doc } from '@/stores/documents';
import type { Page } from '@/services/knowledge';
import { replaceNoteText } from '@/services/notes';
import { applyChanges, type Change, type Edit, type MatchGroup, type PreviewResponse } from '@/services/replacements';

type Item = Edit & { doc?: Doc; canSave?: boolean };
export type Batch = { items: Item[]; notes: boolean };
const batch = defineModel<Batch | undefined>('batch');
const working = defineModel<boolean>('working', { required: true });
const props = defineProps<{ pages: Page[]; rule?: { find: string; replacement: string } | undefined; busy: boolean; location: (p: Page) => string }>();
const emit = defineEmits<{ open: [page: Page]; refresh: [edits: Edit[]] }>();
const docs = useDocumentsStore();
const scopes = [(browserMode ? 'Library' : 'Project') + ' and open tabs', 'Open tabs', 'Quick notes'];
const scope = ref(scopes[0]!);
const find = ref(props.rule?.find ?? '');
const replacement = ref(props.rule?.replacement ?? '');
const proseOnly = ref(!!props.rule);
onMounted(() => { if (props.rule && !batch.value) preview(); });
const regex = ref(false);
const caseSensitive = ref(false);
const error = ref('');
const searching = ref(false);
const groups = shallowRef<MatchGroup[]>();
const selected = shallowRef(new Set<Change>());
const limit = ref(100);
const lookup = computed(() => new Map(props.pages.map(p => [p.id, p])));
const all = computed(() => groups.value?.flatMap(g => g.changes) ?? []);
const visible = computed(() => {
  let remaining = limit.value;
  return (groups.value ?? []).flatMap(group => {
    const page = lookup.value.get(group.id);
    if (!page || remaining <= 0) return [];
    const shown = group.changes.slice(0, remaining);
    remaining -= shown.length;
    return [{ ...group, page, shown }];
  });
});
const short = (text: string) => text.length > 150 ? text.slice(0, 148) + '…' : text;
const prefix = (text: string, c: Change) => text.slice(Math.max(0, c.start - 44), c.start).split(/\r?\n/).at(-1);
const suffix = (text: string, c: Change) => text.slice(c.end, c.end + 44).split(/\r?\n/)[0];
function selection(items: Change[]) {
  if (items.every(c => selected.value.has(c))) return true;
  return items.some(c => selected.value.has(c)) ? null : false;
}
function toggle(items: Change[]) {
  const next = new Set(selected.value);
  const remove = selection(items) === true;
  for (const item of items) {
    if (remove) next.delete(item);
    else next.add(item);
  }
  selected.value = next;
}

let worker: Worker | undefined;
let timeout: number | undefined;
function stop() {
  worker?.terminate();
  worker = undefined;
  window.clearTimeout(timeout);
  searching.value = false;
}
function clear() {
  stop();
  groups.value = undefined;
  selected.value = new Set();
  limit.value = 100;
  error.value = '';
}
watch([find, replacement, proseOnly, regex, caseSensitive, scope, () => props.pages], clear);
onBeforeUnmount(stop);
function finish() {
  clear();
  batch.value = undefined;
}
function preview() {
  clear();
  if (!find.value || props.busy || working.value) return;
  const documents = props.pages.filter(p => scope.value === 'Quick notes' ? p.note
    : !p.note && (scope.value !== 'Open tabs' || docs.get(p.id))).map(p => ({ id: p.id, content: p.content })).sort((a, b) => a.id.localeCompare(b.id));
  try {
    const job = new Worker(new URL('../../services/replacements.worker.ts', import.meta.url), { type: 'module' });
    worker = job;
    searching.value = true;
    job.onmessage = ({ data }: MessageEvent<PreviewResponse>) => {
      if (worker !== job) return;
      stop();
      if ('error' in data) error.value = data.error;
      else {
        groups.value = data.groups;
        selected.value = new Set(all.value);
      }
    };
    job.onerror = () => {
      if (worker !== job) return;
      stop();
      error.value = 'Unable to start the search. Reopen the workspace and try again.';
    };
    timeout = window.setTimeout(() => {
      stop();
      error.value = 'Search timed out. Narrow the search or simplify the pattern.';
    }, 8000);
    job.postMessage({ documents, options: { find: find.value, replacement: replacement.value,
      proseOnly: proseOnly.value, regex: regex.value, caseSensitive: caseSensitive.value } });
  } catch (e) { stop(); error.value = String(e); }
}

function status(item: Item) {
  if (!item.doc) return 'Saved';
  if (docs.get(item.id) !== item.doc || item.doc.content !== item.after) return 'Changed';
  if (item.doc.savedContent === item.after) return 'Saved';
  return item.canSave ? 'Unsaved' : 'Save individually';
}
const saveable = computed(() => batch.value?.items.filter(i => status(i) === 'Unsaved').length ?? 0);
const canUndo = computed(() => batch.value?.notes || batch.value?.items.every(i => status(i) !== 'Changed'));
async function apply() {
  if (!groups.value || working.value) return;
  const edits: Edit[] = [];
  for (const group of groups.value) {
    const changes = group.changes.filter(c => selected.value.has(c));
    if (!changes.length) continue;
    const before = lookup.value.get(group.id)!.content;
    const after = applyChanges(before, changes);
    if (before !== after) edits.push({ id: group.id, before, after });
  }
  if (!edits.length) return;
  working.value = true;
  error.value = '';
  try {
    if (scope.value === 'Quick notes') {
      await replaceNoteText(edits);
      batch.value = { items: edits, notes: true };
    } else {
      batch.value = { items: await docs.stageReplacements(edits), notes: false };
    }
    emit('refresh', edits);
  } catch (e) { error.value = String(e); }
  finally { working.value = false; }
}

async function undo() {
  if (!batch.value || !canUndo.value || working.value) return;
  const edits = batch.value.items.map(({ id, before, after }) => ({ id, before: after, after: before }));
  working.value = true;
  try {
    if (batch.value.notes) await replaceNoteText(edits);
    else for (const edit of edits) docs.update(edit.id, edit.after);
    batch.value = undefined;
    emit('refresh', edits);
  } catch (e) { error.value = String(e); }
  finally { working.value = false; }
}

async function save() {
  if (!batch.value || working.value) return;
  working.value = true;
  error.value = '';
  try {
    for (const item of batch.value.items) {
      if (status(item) !== 'Unsaved') continue;
      if (!await docs.save(item.id)) {
        error.value = 'Saving stopped at ' + item.id + '. Earlier saves are kept. Review the remaining drafts in their tabs.';
        break;
      }
    }
  } finally { working.value = false; }
}
</script>

<style scoped>
.replace-panel { min-height: 0; overflow-y: auto; }
.replace-panel > .col.scroll { min-height: 112px; flex-shrink: 0; }
.options { gap: 10px; }
.preview { white-space: pre-wrap; overflow-wrap: anywhere; font-size: .9em; }
del { opacity: .75; }
ins { color: var(--hd-c-accent-text); font-weight: 600; padding-inline-start: .3em; }
</style>
