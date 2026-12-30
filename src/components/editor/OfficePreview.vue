<template>
  <q-dialog ref="dialogRef" :persistent="busy" @hide="onDialogHide">
    <q-card class="column no-wrap" style="width: 720px; max-width: 95vw; max-height: 90vh">
      <q-card-section>
        <div class="text-h6 ellipsis">Import {{ file.name }}</div>
        <div class="text-caption mm-text-2">Review the Markdown copy. The original stays unchanged.
          Page layout, fonts, custom styles and complex table formatting may be lost.</div>
        <div v-for="warning in warnings" :key="warning" class="text-caption">
          <q-icon name="info" /> {{ warning }}
        </div>
      </q-card-section>
      <q-separator />
      <q-card-section class="scroll">
        <pre class="q-ma-none mm-mono" aria-label="Markdown preview" style="white-space: pre-wrap; overflow-wrap: anywhere">{{ markdown }}</pre>
      </q-card-section>
      <q-separator />
      <q-card-section v-if="error" class="text-negative" role="alert">{{ error }}</q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="Cancel" :disable="busy" @click="onDialogCancel" />
        <q-btn color="primary" label="Create Markdown copy" :loading="busy" @click="create" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { Notify, useDialogPluginComponent } from 'quasar';
import { browserMode, host } from '@/boot/host';
import { db } from '@/services/db';
import { snapshot } from '@/services/history';
import { officeFile } from '@/services/officeImport';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const props = defineProps<{ file: File; markdown: string; warnings: string[] }>();
defineEmits([...useDialogPluginComponent.emits]);
const { dialogRef, onDialogHide, onDialogOK, onDialogCancel } = useDialogPluginComponent();
const busy = ref(false);
const error = ref('');
const docs = useDocumentsStore();
const ws = useWorkspaceStore();

async function create() {
  if (busy.value) return;
  error.value = '';
  busy.value = true;
  try {
    const source = browserMode ? '' : host.pathForFile(props.file);
    if (!browserMode && !source) throw new Error('Unable to identify the original document. Choose the file again.');
    const defaultPath = (source || props.file.name).replace(officeFile, '.md');
    const path = await host.call('dialog:saveAs', { defaultPath });
    if (!path) return;
    if (!/\.md$/i.test(path) || docs.get(path) || (!browserMode && await host.call('fs:stat', { path }))) {
      error.value = 'Choose a new .md filename. Existing files will not be replaced.';
      return;
    }
    await host.call('fs:writeFile', { path, content: props.markdown, expected: null });
    try {
      await snapshot(path, props.markdown, 'open', ws.root, 'Imported from ' + props.file.name);
      if (source) await db.files.where('path').equals(path).modify({ importedFrom: source });
    } catch {
      Notify.create({ type: 'warning', message: 'Copy saved, but import history could not be recorded.' });
    }
    onDialogOK(path);
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
</script>
