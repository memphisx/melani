<template>
  <EditorPopup v-model="open" target=".mm-winbar__actions" label="OneDrive" maximized @hide="disconnect">
    <q-card class="column no-wrap" style="width: min(480px, 95vw); max-height: 80vh">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Import from OneDrive') }}</q-toolbar-title>
        <q-btn flat round dense icon="close" :aria-label="$t('Close')" v-close-popup />
      </q-toolbar>
      <div class="scroll q-pa-md">
        <div class="text-caption">
          Microsoft sign-in grants read access to your files. Import creates a local copy. Closing this menu ends the
          connection here.
        </div>
        <template v-if="!drive">
          <q-input dense :label="$t('Microsoft application (client) ID')" v-model="clientId" :disable="busy" />
          <div class="text-caption">Registered SPA redirect URL</div>
          <code style="overflow-wrap: anywhere">{{ redirect }}</code>
          <div>
            <q-btn flat dense no-caps :label="$t('Sign in to Microsoft')" :disable="!login || busy" @click="signIn" />
          </div>
        </template>
        <template v-else>
          <q-btn
            dense
            flat
            no-caps
            icon="arrow_upward"
            :disable="!parents.length || busy"
            :label="parents.at(-1)?.name ?? 'OneDrive'"
            @click="up"
          />
          <q-list dense>
            <q-item
              v-for="item in entries"
              :key="item.id"
              clickable
              :disable="busy || (!item.folder && item.size > 33554432)"
              @click="choose(item)"
            >
              <q-item-section avatar><q-icon :name="item.folder ? 'folder' : 'description'" /></q-item-section>
              <q-item-section>{{ item.name }}</q-item-section>
            </q-item>
          </q-list>
          <q-btn
            v-if="next"
            flat
            dense
            no-caps
            :label="$t('More files')"
            :disable="busy"
            @click="run(() => list(parents, true))"
          />
          <div v-if="!busy && !next && !entries.length" class="text-caption">No supported files here.</div>
        </template>
        <q-linear-progress v-if="busy" indeterminate />
        <div class="text-negative" role="alert">{{ error }}</div>
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import { ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import EditorPopup from './EditorPopup.vue';
import { useDocumentsStore } from '@/stores/documents';
import { importFile } from '@/services/browser';
import type { DriveItem, prepare } from '@/services/oneDrive';
const open = defineModel<boolean>({ required: true });
const docs = useDocumentsStore(),
  clientId = ref(''),
  error = ref(''),
  busy = ref(false);
const redirect = new URL('onedrive.html', location.href).href;
type Login = Awaited<ReturnType<typeof prepare>>;
const login = shallowRef<Login>(),
  drive = shallowRef<Awaited<ReturnType<Login>>>();
const parents = ref<DriveItem[]>([]),
  entries = ref<DriveItem[]>([]),
  next = ref<string>();
let controller = new AbortController();
function disconnect() {
  controller.abort();
  controller = new AbortController();
  login.value = drive.value = next.value = undefined;
  entries.value = [];
  parents.value = [];
  busy.value = false;
  error.value = '';
}
onBeforeUnmount(disconnect);
watch([open, clientId], async ([shown, id], _, cleanup) => {
  disconnect();
  if (!shown || !/^\w{8}-(?:\w{4}-){3}\w{12}$/.test(id)) return;
  let active = true;
  cleanup(() => (active = false));
  try {
    const { prepare } = await import('@/services/oneDrive');
    const fn = await prepare(id, redirect);
    if (active) login.value = fn;
  } catch {
    if (active) error.value = 'Could not initialise sign-in. Check your application ID and HTTPS origin.';
  }
});
async function run(job: () => Promise<void>) {
  const current = controller;
  busy.value = true;
  error.value = '';
  try {
    await job();
  } catch {
    if (!current.signal.aborted)
      error.value = 'OneDrive could not complete the request. Check the app registration, access and file size.';
  } finally {
    if (current === controller) busy.value = false;
  }
}
function signIn() {
  void run(async () => {
    const current = controller,
      result = await login.value!();
    if (current === controller) {
      drive.value = result;
      await list([]);
    }
  });
}
async function list(path: DriveItem[], more = false) {
  const current = controller;
  const page = await drive.value!.list(path.at(-1)?.id ?? '', current.signal, more ? next.value : undefined);
  if (current.signal.aborted) return;
  parents.value = path;
  entries.value = more ? [...entries.value, ...page.items] : page.items;
  next.value = page.next;
}
function up() {
  void run(() => list(parents.value.slice(0, -1)));
}
function choose(item: DriveItem) {
  void run(async () => {
    if (item.folder) return list([...parents.value, item]);
    const current = controller,
      file = await drive.value!.file(item, current.signal);
    if (current.signal.aborted) return;
    open.value = false;
    const path = await importFile(file);
    if (path) await docs.open(path);
  });
}
</script>
