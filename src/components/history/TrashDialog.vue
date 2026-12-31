<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" @show="load">
    <q-card style="width: 640px; max-width: 95vw">
      <q-card-section class="row items-center q-py-sm">
        <q-icon name="restore_from_trash" size="sm" class="q-mr-sm" />
        <div class="text-h6">{{ $t('Recover deleted files') }}</div>
        <q-space />
        <q-btn flat round dense icon="close" v-close-popup />
      </q-card-section>
      <q-separator />
      <q-list separator class="scroll" style="max-height: 60vh">
        <q-item v-for="f in files" :key="f.id!">
          <q-item-section avatar><q-icon name="description" class="mm-text-3" /></q-item-section>
          <q-item-section>
            <q-item-label class="ellipsis">{{ f.path.split(/[\\/]/).pop() }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ f.path }}</q-item-label>
            <q-item-label caption>Deleted {{ fmt(f.deletedAt!) }}</q-item-label>
          </q-item-section>
          <q-item-section side>
            <div class="row q-gutter-xs">
              <q-btn dense :label="$t('Restore')" icon="restore" @click="restore(f.path)" />
              <q-btn flat dense round icon="delete_forever" class="mm-text-2" @click="forget(f.path)">
                <q-tooltip>Remove history permanently</q-tooltip>
              </q-btn>
            </div>
          </q-item-section>
        </q-item>
        <q-item v-if="!files.length">
          <q-item-section class="mm-text-3 text-center q-pa-lg">No deleted files with saved history.</q-item-section>
        </q-item>
      </q-list>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { ref } from 'vue';
import { date, Notify, useQuasar } from 'quasar';
import { clearFile, latestContent, listDeleted, snapshot } from '@/services/history';
import type { FileRecord } from '@/services/db';
import { host } from '@/boot/host';
import { useWorkspaceStore } from '@/stores/workspace';
import { useDocumentsStore } from '@/stores/documents';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const $q = useQuasar();
const ws = useWorkspaceStore();
const docs = useDocumentsStore();
const files = ref<FileRecord[]>([]);
const fmt = (ts: number) => date.formatDate(ts, 'MMM D, YYYY HH:mm');

async function load() {
  files.value = await listDeleted(ws.root);
}

async function restore(path: string) {
  const content = await latestContent(path);
  if (content === null) return;
  try {
    await host.call('fs:writeFile', { path, content, expected: null });
  } catch (error) {
    Notify.create({ type: 'negative', message: String(error) });
    return;
  }
  await snapshot(path, content, 'restore', ws.root, 'Recovered after deletion');
  Notify.create({ type: 'positive', message: `Restored ${path.split(/[\\/]/).pop()}` });
  await load();
  void docs.open(path);
}

function forget(path: string) {
  $q.dialog({ title: 'Delete history?', message: translateNotice('This file can no longer be recovered.'), cancel: true })
    .onOk(async () => {
      await clearFile(path);
      await load();
    });
}
</script>
