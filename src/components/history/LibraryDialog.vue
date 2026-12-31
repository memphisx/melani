<template>
  <q-dialog v-model="opened" @show="load">
    <q-card style="width: 600px; max-width: 95vw">
      <q-card-section class="row items-center q-py-sm">
        <q-icon :name="browserMode ? 'library_books' : 'restore'" size="sm" class="q-mr-sm" />
        <div class="text-h6">{{ browserMode ? libraryLabel : 'Recover drafts' }}</div>
        <q-space />
        <q-btn flat dense round icon="close" :aria-label="$t('Close library')" v-close-popup />
      </q-card-section>
      <q-separator />
      <OfflineAccess v-if="browserMode && production && !androidMode" />
      <LibraryBackup v-if="browserMode" :files="files" @restored="load" />
      <q-list separator class="scroll" style="max-height: 65vh">
        <q-item-label v-if="drafts.length" header>Unsaved drafts from other sessions · opens a copy</q-item-label>
        <q-item v-for="d in drafts" :key="d.key">
          <q-item-section>
            <q-item-label class="ellipsis">{{ d.name }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ stamp(d.updatedAt) }} · {{ d.content.slice(0, 80) }}</q-item-label>
          </q-item-section>
          <q-item-section side><q-btn dense :label="$t('Recover')" icon="restore" @click="recover(d)" /></q-item-section>
          <q-item-section side><q-btn dense flat round icon="delete" :aria-label="$t('Delete draft')" @click="remove(d)" /></q-item-section>
        </q-item>
        <q-item-label v-if="browserMode" header>Saved in {{ storageLabel }}</q-item-label>
        <q-item v-for="f in files" :key="f.path">
          <q-item-section>
            <q-item-label class="ellipsis">{{ baseName(f.path) }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ stamp(f.updatedAt) }} · {{ f.content.slice(0, 80) }}</q-item-label>
          </q-item-section>
          <q-item-section side><q-btn dense :label="$t('Open')" @click="open(f.path)" /></q-item-section>
          <q-item-section side><q-btn dense flat round icon="delete" :aria-label="$t('Delete document')" :disable="!!docs.get(f.path)" @click="remove(f)" /></q-item-section>
        </q-item>
        <q-item v-if="!files.length && !drafts.length">
          <q-item-section class="text-center mm-text-2 q-pa-md">{{ browserMode ? 'No saved documents or drafts.' : 'No drafts to recover.' }}</q-item-section>
        </q-item>
      </q-list>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import OfflineAccess from './OfflineAccess.vue';
import LibraryBackup from './LibraryBackup.vue';
import { ref } from 'vue';
import { date, Dialog, Notify } from 'quasar';
import { db, type Draft, type LibraryEntry } from '@/services/db';
import { clearFile } from '@/services/history';
import { baseName } from '@/services/drop';
import { androidMode, libraryLabel, storageLabel } from '@/services/browser';
import { browserMode } from '@/boot/host';
import { session } from '@/composables/drafts';
import { useDocumentsStore } from '@/stores/documents';

const production = import.meta.env.PROD;
const opened = defineModel<boolean>({ required: true });
const docs = useDocumentsStore();
const drafts = ref<Draft[]>([]);
const files = ref<LibraryEntry[]>([]);
const stamp = (time: number) => date.formatDate(time, 'MMM D, YYYY HH:mm');
async function load() {
  try {
    drafts.value = await db.drafts.orderBy('updatedAt').reverse().filter(d => d.session !== session).toArray();
    if (browserMode) files.value = await db.library.orderBy('updatedAt').reverse().toArray();
  } catch {
    Notify.create({ type: 'warning', message: translateNotice('Local storage is unavailable. Download a copy of your work.') });
  }
}
async function open(path: string) {
  try {
    await docs.open(path);
    opened.value = false;
  } catch (error) {
    Notify.create({ type: 'negative', message: String(error) });
    await load();
  }
}
function recover(d: Draft) {
  docs.newUntitled();
  const doc = docs.active!;
  doc.name = 'Recovered ' + d.name;
  docs.update(doc.id, d.content);
  opened.value = false;
}
function remove(item: Draft | LibraryEntry) {
  const draft = 'key' in item;
  Dialog.create({
    title: draft ? 'Delete this draft?' : 'Delete this local copy?',
    message: draft ? 'The recovery copy will be lost.' : 'The document and its version history will be removed from ' + storageLabel + '.',
    cancel: true, ok: { label: 'Delete', color: 'negative' },
  }).onOk(async () => {
    if ('key' in item) await db.drafts.delete(item.key);
    else {
      await db.transaction('rw', db.library, db.noteParents, async () => {
        await db.library.delete(item.path);
        await db.noteParents.delete(item.path);
      });
      await clearFile(item.path);
    }
    await load();
  });
}
</script>
