<template>
  <q-btn v-if="parent && chat.current" dense flat no-caps icon="attach_file" :label="$t('Send with notes…')"
    :disable="chat.busy || !message.trim()" @click="open" />
  <q-dialog v-model="shown">
    <q-card style="width: 620px; max-width: 95vw" class="column no-wrap">
      <q-card-section>
        <div class="text-h6">Related notes for {{ chat.current?.name }}</div>
        <div class="text-caption mm-text-2">
          <div v-if="chat.current">
            {{ destination(chat.current) }}{{ chat.current.model ? ' · ' + chat.current.model : '' }}
          </div>
          Selected notes include unsaved edits. Review the message before sending.
          The assistant may retain shared text in its session.
        </div>
      </q-card-section>
      <q-card-section class="scroll q-pt-none">
        <q-spinner v-if="loading" />
        <div v-else-if="!choices.length">No related notes found for this document.</div>
        <div v-for="item in choices" :key="item.path">
          <q-checkbox v-model="selection" :val="item.path" :label="baseName(item.path)" :disable="loading" />
        </div>
        <template v-if="notes.length">
          <q-separator class="q-my-sm" />
          <div class="text-subtitle2">Message preview</div>
          <pre class="q-ma-none q-py-sm" style="white-space: pre-wrap; overflow-wrap: anywhere">{{ preview }}</pre>
        </template>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat :label="$t('Cancel')" v-close-popup />
        <q-btn color="primary" icon="send" :label="$t('Send with selected notes')"
          :disable="!notes.length || loading || chat.busy" @click="submit" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { destination } from '@/services/agents/types';
import { parentChoices } from '@/services/noteParents';
import { computed, ref, watch } from 'vue';
import { Notify } from 'quasar';
import { host } from '@/boot/host';
import { baseName } from '@/services/drop';
import { folderPrefix, relatedNotes, withNoteContext, type NoteExcerpt } from '@/services/related';
import { useChatStore } from '@/stores/chat';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const props = defineProps<{ message: string }>();
const emit = defineEmits<{ send: [notes: NoteExcerpt[]] }>();
const docs = useDocumentsStore();
const chat = useChatStore();
const ws = useWorkspaceStore();
const parent = computed(() => docs.active?.path && /\.md$/i.test(docs.active.path) ? docs.active.path : null);
const shown = ref(false);
const loading = ref(false);
const choices = ref<ReturnType<typeof relatedNotes>>([]);
const selection = ref<string[]>([]);
const notes = ref<NoteExcerpt[]>([]);
const preview = computed(() => withNoteContext(props.message, notes.value));
let revision = 0;

watch([parent, () => chat.agentId, () => ws.root, () => props.message], () => { shown.value = false; });
watch(shown, value => {
  if (value) return;
  revision++;
  selection.value = [];
  choices.value = [];
  notes.value = [];
});
async function load<T>(read: () => Promise<T>, apply: (value: T) => void) {
  const id = ++revision;
  loading.value = true;
  try {
    const result = await read();
    if (revision === id) apply(result);
  } catch (error) {
    if (revision === id) {
      shown.value = false;
      Notify.create({ type: 'negative', message: String(error) });
    }
  } finally {
    if (revision === id) loading.value = false;
  }
}
function open() {
  const path = parent.value;
  if (!path) return;
  shown.value = true;
  void load(() => Promise.all([ws.readDir(folderPrefix(path)), parentChoices(path)]), ([files, saved]) => {
    choices.value = relatedNotes(path, files.filter(f => !f.isDir).map(f => f.path), saved);
  });
}
watch(selection, paths => {
  notes.value = [];
  if (!paths.length) return;
  void load(() => Promise.all(paths.map(async path => ({
    name: baseName(path),
    content: docs.get(path)?.content ?? await host.call('fs:readFile', { path }),
  }))), result => { notes.value = result; });
});
function submit() {
  emit('send', notes.value);
  shown.value = false;
}
</script>
