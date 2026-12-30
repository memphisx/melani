<template>
  <section class="column no-wrap fit" aria-label="Related notes">
    <q-toolbar class="q-px-sm">
      <q-toolbar-title class="text-subtitle1">Related notes</q-toolbar-title>
      <q-btn flat dense round icon="refresh" aria-label="Refresh notes" @click="refresh()" />
      <q-btn flat dense round icon="close" aria-label="Close related notes" @click="emit('close')" />
    </q-toolbar>
    <div class="q-px-md q-pb-sm text-caption mm-text-2 ellipsis">{{ baseName(parent) }}</div>
    <q-separator />
    <q-form class="row items-center q-pa-sm q-gutter-x-xs" @submit="create">
      <q-input v-model="label" dense outlined class="col" label="New note name" placeholder="Research" />
      <q-btn flat round icon="add" color="primary" aria-label="Add related note" type="submit"
        :disable="busy || !label.trim()" />
    </q-form>
    <div v-if="!notes.length" class="q-pa-md mm-text-2">
      Add a note here or create {{ baseName(parent).slice(0, -3) }}.research.md alongside this document.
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
        <q-btn flat dense icon="open_in_new" aria-label="Open note in editor" @click="openNote" />
        <q-btn flat dense color="primary" label="Save note" :disable="!docs.isDirty(note)" @click="docs.save(note.id)" />
      </q-toolbar>
      <div class="col scroll q-px-md" :data-note-path="note.id">
        <q-input :key="note.id" borderless autogrow type="textarea" aria-label="Note Markdown"
          placeholder="Write a note…" :model-value="note.content" @update:model-value="docs.update(note.id, String($event ?? ''))" />
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Notify } from 'quasar';
import { browserMode, host } from '@/boot/host';
import { db } from '@/services/db';
import { baseName } from '@/services/drop';
import { folderPrefix, notePath, relatedNotes } from '@/services/related';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const props = defineProps<{ parent: string }>();
const emit = defineEmits<{ close: [] }>();
const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const label = ref('');
const busy = ref(false);
const paths = ref<string[]>([]);
const notes = computed(() => relatedNotes(props.parent, paths.value));
const selected = ref('');
const note = computed(() => docs.get(selected.value));
const dirty = (path: string) => {
  const doc = docs.get(path);
  return doc && docs.isDirty(doc);
};
const report = (error: unknown) => Notify.create({ type: 'negative', message: String(error) });
let revision = 0;
async function refresh() {
  const id = ++revision;
  const folder = folderPrefix(props.parent);
  try {
    const files = browserMode
      ? await db.library.where('path').startsWith(folder).primaryKeys()
      : (await ws.readDir(folder)).filter(f => !f.isDir).map(f => f.path);
    if (revision === id) paths.value = files;
  } catch (error) { report(error); }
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
async function create() {
  if (busy.value) return;
  busy.value = true;
  try {
    const path = notePath(props.parent, label.value);
    await refresh();
    if (paths.value.includes(path) || docs.get(path)) throw new Error('That note already exists.');
    if (!relatedNotes(props.parent, [...paths.value, path]).some(n => n.path === path)) {
      throw new Error('This name belongs to a more specific document. Choose another name.');
    }
    await host.call('fs:writeFile', { path, content: '', expected: null });
    label.value = '';
    await refresh();
    await select(path);
  } catch (error) { report(error); }
  finally { busy.value = false; }
}
</script>
