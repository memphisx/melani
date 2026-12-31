<template>
  <section class="column no-wrap fit" :aria-label="$t('Related notes')">
    <q-toolbar class="q-px-sm">
      <q-toolbar-title class="text-subtitle1">{{ $t('Related notes') }}</q-toolbar-title>
      <q-btn flat dense round icon="refresh" :aria-label="$t('Refresh notes')" @click="refresh()" />
      <q-btn flat dense round icon="close" :aria-label="$t('Close related notes')" @click="emit('close')" />
    </q-toolbar>
    <div class="q-px-md q-pb-sm text-caption mm-text-2 ellipsis">{{ baseName(parent) }}</div>
    <q-select v-if="parents.length || choices.has(parent)" class="q-px-md q-pb-sm" dense outlined
      :label="$t('Parent document')" :model-value="parentOption" :options="parentOptions" :disable="busy"
      @update:model-value="setParent" />
    <q-separator />
    <q-form class="row items-center q-pa-sm q-gutter-x-xs" @submit="create(label)">
      <q-input v-model="label" dense outlined class="col" :label="$t('New note name')" :placeholder="$t('Research')" />
      <q-btn flat round icon="add" color="primary" :aria-label="$t('Add related note')" type="submit"
        :disable="busy || !label.trim()" />
    </q-form>
    <q-btn flat dense no-caps class="mm-attach-quick" icon="attach_file" :label="$t('Attach quick note')" :disable="busy" @click="pick" />
    <EditorPopup v-model="picking" :label="$t('Attach quick note')" target=".mm-attach-quick" :persistent="busy" @hide="clearPicker">
      <q-card style="width: 380px; max-width: min(100%, 95vw); overflow-wrap: anywhere">
        <q-card-section>
          <div class="text-h6">Attach to {{ baseName(parent) }}</div>
          <div class="text-caption mm-text-2">The original stays in Notes. Later edits to either copy are independent.</div>
        </q-card-section>
        <template v-if="chosen">
          <q-card-section class="q-pt-none">
            <q-input v-model="relation" outlined dense :label="$t('Relationship')" :disable="busy" />
            <div class="q-my-sm text-caption" style="overflow-wrap: anywhere">{{ destination || 'Enter a valid name without path or reserved characters.' }}</div>
            <pre class="scroll q-ma-none" style="max-height: 35vh; white-space: pre-wrap; overflow-wrap: anywhere">{{ chosen.content }}</pre>
          </q-card-section>
        </template>
        <template v-else>
          <q-input v-model="query" class="q-px-md" outlined dense :label="$t('Search quick notes')" />
          <q-list separator class="scroll" style="max-height: 40vh">
            <q-item v-for="item in matches" :key="item.id" clickable @click="choose(item)">
              <q-item-section>
                <q-item-label class="ellipsis">{{ noteTitle(item.content) }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ item.content.slice(0, 120) }}</q-item-label>
              </q-item-section>
            </q-item>
            <div v-if="!matches.length" class="q-pa-md mm-text-2">{{ available.length ? 'No matches.' : 'Write a quick note in Notes first.' }}</div>
          </q-list>
        </template>
        <q-card-actions align="right">
          <q-btn flat :label="$t('Cancel')" :disable="busy" v-close-popup />
          <q-btn v-if="chosen" flat :label="$t('Back')" :disable="busy" @click="chosen = null" />
          <q-btn v-if="chosen" color="primary" :label="$t('Attach copy')" :loading="busy" :disable="!destination" @click="create(relation, chosen.content)" />
        </q-card-actions>
      </q-card>
    </EditorPopup>
    <div v-if="!notes.length" class="q-pa-md mm-text-2">
      <template v-if="browserMode">Add a note or attach a copy from Notes.</template>
      <template v-else>Add a note here or create {{ baseName(parent).slice(0, -3) }}.research.md alongside this document.</template>
    </div>
    <q-list dense class="scroll" style="max-height: 30%">
      <q-item v-for="item in notes" :key="item.path" clickable :active="selected === item.path" @click="select(item.path)">
        <q-item-section avatar><q-icon name="description" size="xs" /></q-item-section>
        <q-item-section class="ellipsis">{{ item.label }}</q-item-section>
        <q-item-section v-if="dirty(item.path)" side>Unsaved</q-item-section>
      </q-item>
    </q-list>
    <template v-if="note">
      <q-separator />
      <q-toolbar class="q-px-sm">
        <span class="col ellipsis text-caption">{{ note.name }}</span>
        <q-btn flat dense icon="open_in_new" :aria-label="$t('Open note in editor')" @click="openNote" />
        <q-btn flat dense color="primary" :label="$t('Save note')" :disable="!docs.isDirty(note)" @click="docs.save(note.id)" />
      </q-toolbar>
      <div class="col scroll q-px-md" :data-note-path="note.id">
        <q-input :key="note.id" borderless autogrow type="textarea" :aria-label="$t('Note Markdown')"
          :placeholder="$t('Write a note…')" :model-value="note.content" @update:model-value="docs.update(note.id, String($event ?? ''))" />
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import EditorPopup from './EditorPopup.vue';
import { computed, ref, watch } from 'vue';
import { Notify } from 'quasar';
import { browserMode, host } from '@/boot/host';
import { matchingNotes, noteTitle } from '@/services/notes';
import { db, type QuickNote } from '@/services/db';
import { baseName } from '@/services/drop';
import { parentChoices } from '@/services/noteParents';
import { folderPrefix, notePath, relatedNotes, relationships } from '@/services/related';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const props = defineProps<{ parent: string }>();
const emit = defineEmits<{ close: [] }>();
const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const label = ref('');
const busy = ref(false);
const paths = ref<string[]>([]);
const choices = ref(new Map<string, string | null>());
const notes = computed(() => relatedNotes(props.parent, paths.value, choices.value));
const parents = computed(() => relationships(paths.value).candidates(props.parent));
type ParentOption = { label: string; value: string | null | undefined };
const parentOptions = computed<ParentOption[]>(() => [
  { label: parents.value[0] ? 'Automatic · ' + baseName(parents.value[0]) : 'Automatic', value: undefined },
  ...parents.value.map(value => ({ label: baseName(value), value })),
  { label: 'No parent', value: null },
]);
const parentOption = computed(() => parentOptions.value.find(o => o.value === choices.value.get(props.parent))
  ?? { label: 'Parent unavailable', value: null });
async function setParent(option: ParentOption) {
  busy.value = true;
  try {
    if (option.value === undefined) await db.noteParents.delete(props.parent);
    else await db.noteParents.put({ path: props.parent, parent: option.value });
    await refresh();
  } catch (error) { report(error); }
  finally { busy.value = false; }
}
const selected = ref('');
const note = computed(() => docs.get(selected.value));
const dirty = (path: string) => {
  const doc = docs.get(path);
  return doc && docs.isDirty(doc);
};
const report = (error: unknown) => Notify.create({ type: 'negative', message: String(error) });
const picking = ref(false);
const available = ref<QuickNote[]>([]);
const chosen = ref<QuickNote | null>(null);
const query = ref('');
const relation = ref('');
const matches = computed(() => matchingNotes(available.value, query.value));
const destination = computed(() => {
  try { return baseName(notePath(props.parent, relation.value)); }
  catch { return ''; }
});
function clearPicker() {
  // The previous close animation can finish after the picker reopens.
  if (picking.value) return;
  available.value = [];
  chosen.value = null;
}
async function pick() {
  busy.value = true;
  try {
    available.value = await db.notes.toArray();
    chosen.value = null;
    query.value = '';
    picking.value = true;
  } catch (error) { report(error); }
  finally { busy.value = false; }
}
function choose(item: QuickNote) {
  chosen.value = item;
  relation.value = noteTitle(item.content).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 100);
}
let revision = 0;
async function refresh() {
  const id = ++revision;
  const folder = folderPrefix(props.parent);
  try {
    const files = browserMode
      ? await db.library.where('path').startsWith(folder).primaryKeys()
      : (await ws.readDir(folder)).filter(f => !f.isDir).map(f => f.path);
    const saved = await parentChoices(props.parent);
    if (revision !== id) return false;
    choices.value = saved;
    paths.value = files;
    return true;
  } catch (error) {
    report(error);
    return false;
  }
}
watch(() => ws.treeRev, refresh, { immediate: true });

async function select(path: string) {
  selected.value = path;
  try { await docs.open(path, false); }
  catch (error) { report(error); }
}
function openNote() {
  docs.activeId = selected.value;
  emit('close');
}
async function create(name: string, content = '') {
  if (busy.value) return;
  busy.value = true;
  try {
    const path = notePath(props.parent, name);
    if (!await refresh()) return;
    if (paths.value.includes(path) || docs.get(path)) throw new Error('That note already exists.');
    if (!relatedNotes(props.parent, [...paths.value, path], choices.value).some(n => n.path === path)) {
      throw new Error('This name belongs to a more specific document. Choose another name.');
    }
    await host.call('fs:writeFile', { path, content, expected: null });
    if (picking.value) picking.value = false;
    else label.value = '';
    await refresh();
    await select(path);
  } catch (error) { report(error); }
  finally { busy.value = false; }
}
</script>
