<template>
  <EditorPopup v-model="open" target=".mm-winbar__actions" label="Encrypted workspace" maximized persistent>
    <q-card class="mm-private-editor column no-wrap q-pa-sm" style="width: 600px; max-width: 100%; max-height: 90vh">
      <q-toolbar>
        <q-toolbar-title>Encrypted workspace</q-toolbar-title>
        <q-btn flat dense round icon="lock" aria-label="Lock workspace" :disable="busy" @click="close" />
      </q-toolbar>
      <div class="scroll q-pa-sm">
        <div class="text-caption">
          Separate Markdown files held in memory. Save an encrypted copy before locking. No autosave or password
          recovery. Original documents and their history stay unchanged.
        </div>
        <template v-if="page">
          <div class="row items-center">
            <q-select
              class="col"
              dense
              label="Document"
              :model-value="index"
              emit-value
              map-options
              :options="pages.map((p, i) => ({ label: i + 1 + ' · ' + p.name, value: i }))"
              @update:model-value="(i) => (index = i)"
            />
            <q-btn flat dense round icon="add" aria-label="Add private document" @click="add()" />
          </div>
          <q-input dense label="Filename" v-model="page.name" maxlength="200" />
          <q-input
            type="textarea"
            rows="12"
            label="Private Markdown"
            v-model="page.content"
            spellcheck="false"
            autocomplete="off"
          />
        </template>
        <q-input
          dense
          type="password"
          autocomplete="new-password"
          v-model="password"
          label="Workspace password"
          :disable="busy"
        />
        <template v-if="!page">
          <input hidden type="file" ref="picker" accept=".melani" @change="load" />
          <q-btn
            dense
            flat
            no-caps
            label="Unlock file"
            icon="folder_open"
            @click="picker?.click()"
            :disable="busy || !password"
          />
          <q-btn dense flat no-caps label="New workspace" @click="add()" />
          <q-btn v-if="docs.active" dense flat no-caps label="Copy active document" @click="add(docs.active)" />
        </template>
        <template v-else>
          <q-input dense type="password" autocomplete="new-password" v-model="confirm" label="Confirm password" />
          <q-btn dense flat no-caps class="mm-accent-text" label="Save encrypted copy" @click="save" :loading="busy" />
        </template>
        <div role="status">{{ status }}</div>
        <div v-if="closing">
          Lock and discard all in-memory changes? Check your downloaded file first.
          <q-btn dense flat no-caps label="Keep editing" @click="closing = false" />
          <q-btn dense flat no-caps label="Discard and lock" @click="lock" />
        </div>
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import EditorPopup from './EditorPopup.vue';
import { useDocumentsStore } from '@/stores/documents';
import { download } from '@/services/browser';
import { seal, unseal, type PrivatePage } from '@/services/privateWorkspace';
const open = defineModel<boolean>({ required: true });
const docs = useDocumentsStore();
const pages = ref<PrivatePage[]>([]),
  index = ref(0),
  page = computed(() => pages.value[index.value]);
const password = ref(''),
  confirm = ref(''),
  status = ref(''),
  busy = ref(false),
  closing = ref(false),
  picker = ref<HTMLInputElement>();
function clear() {
  password.value = confirm.value = status.value = '';
  pages.value = [];
  index.value = 0;
  closing.value = false;
}
function lock() {
  clear();
  open.value = false;
}
function close() {
  if (page.value) closing.value = true;
  else lock();
}
function guard(event: BeforeUnloadEvent) {
  if (page.value) event.preventDefault();
}
watch(open, (active) => {
  if (active) window.addEventListener('beforeunload', guard);
  else window.removeEventListener('beforeunload', guard);
});
onBeforeUnmount(() => window.removeEventListener('beforeunload', guard));
function add(source?: PrivatePage) {
  if (busy.value) return;
  pages.value.push({ name: source?.name ?? 'Untitled.md', content: source?.content ?? '' });
  index.value = pages.value.length - 1;
}
async function save() {
  if (password.value !== confirm.value) {
    status.value = 'Passwords differ.';
    return;
  }
  busy.value = true;
  try {
    const bytes = await seal(pages.value, password.value);
    download('workspace.melani', bytes);
    status.value = 'Download requested. Verify the saved copy before locking.';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function load() {
  const file = picker.value?.files?.[0];
  if (!file || !picker.value) return;
  picker.value.value = '';
  busy.value = true;
  try {
    if (file.size > 64 * 1024 * 1024) throw Error('File exceeds 64 MiB.');
    pages.value = await unseal(new Uint8Array(await file.arrayBuffer()), password.value);
    status.value = '';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
</script>
