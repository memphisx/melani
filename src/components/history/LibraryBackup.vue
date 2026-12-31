<template>
  <div class="q-px-md q-py-sm">
    <div class="row q-gutter-sm">
      <q-btn flat dense icon="download" :label="$t('Back up library')" :disable="busy" @click="backup" />
      <q-btn flat dense icon="restore" :label="$t('Restore backup')" :disable="busy" @click="picker?.click()" />
      <input ref="picker" hidden type="file" accept=".json,application/json" @change="preview" />
    </div>
    <q-checkbox v-model="includeDetails" dense class="q-my-sm" :disable="busy" :label="$t('Include version history and annotations')" />
    <div class="text-caption mm-text-2">
      Plain text JSON includes saved documents, related notes and quick notes. Save edits first.
      Drafts stay on this device.
      <span v-if="includeDetails">Includes reviews, alternate drafts, page notes and personal words. Earlier versions can contain deleted text and private comments. The file may be large.</span>
    </div>
  </div>
  <q-dialog v-model="show" :persistent="busy">
    <q-card style="width: 480px; max-width: 95vw">
      <q-card-section>
        <div class="text-h6">Restore {{ entries.length }} items?</div>
        Each item will be added as a new copy. Existing documents and open edits will stay unchanged.
        <div v-if="counts.revisions || counts.annotations" class="text-caption mm-text-2 q-mt-sm">
          {{ counts.revisions }} saved revisions · {{ counts.annotations }} annotations
        </div>
        <div v-if="entries.extra" class="text-caption mm-text-2">
          {{ counts.reviews }} reviews · {{ counts.versions }} checkpoints and branches · {{ entries.extra.pages.length }} page notes · {{ entries.extra.words.length }} personal words.
          Page notes and words merge with existing entries.
        </div>
      </q-card-section>
      <q-list dense separator class="scroll" style="max-height: 45vh">
        <q-item v-for="(entry, i) in entries" :key="i">
          <q-item-section>
            <q-item-label>{{ entry.name }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ entry.content.slice(0, 80) }}</q-item-label>
          </q-item-section>
          <q-item-section v-if="entry.pinned !== undefined" side>Quick note</q-item-section>
          <q-item-section v-else-if="names.has(entry.name)" side>Same name</q-item-section>
        </q-item>
      </q-list>
      <q-card-actions align="right">
        <q-btn flat :label="$t('Cancel')" :disable="busy" v-close-popup />
        <q-btn color="primary" :label="$t('Restore copies')" :loading="busy" @click="restore" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, shallowRef, watch } from 'vue';
import { Notify } from 'quasar';
import { download } from '@/services/browser';
import { baseName } from '@/services/drop';
import type { LibraryEntry } from '@/services/db';
import { backupLibrary, parseBackup, restoreLibrary } from '@/services/libraryBackup';

const props = defineProps<{ files: LibraryEntry[] }>();
const emit = defineEmits<{ restored: [] }>();
const names = computed(() => new Set(props.files.map(f => baseName(f.path))));
const includeDetails = ref(false);
const busy = ref(false);
const show = ref(false);
const picker = ref<HTMLInputElement>();
const entries = shallowRef<ReturnType<typeof parseBackup>>([]);
const counts = computed(() => {
  let revisions = 0, annotations = 0, reviews = 0, versions = 0;
  for (const entry of entries.value) {
    if (entry.pinned !== undefined || !entry.details) continue;
    if (entry.details.review) { reviews++; versions += entry.details.review.versions.length; }
    revisions += entry.details.revisions.length;
    annotations += entry.details.annotations.length;
  }
  return { revisions, annotations, reviews, versions };
});
watch(show, open => { if (!open) entries.value = []; });

async function run(action: () => Promise<void>) {
  busy.value = true;
  try { await action(); }
  catch (error) { Notify.create({ type: 'negative', message: String(error) }); }
  finally { busy.value = false; }
}
function backup() {
  return run(async () => download('melani-library-' + new Date().toISOString().slice(0, 10) + '.json', await backupLibrary(includeDetails.value)));
}
function preview() {
  const file = picker.value?.files?.[0];
  if (!file) return;
  picker.value!.value = '';
  return run(async () => {
    entries.value = parseBackup(await file.text());
    show.value = true;
  });
}
function restore() {
  return run(async () => {
    await restoreLibrary(entries.value);
    show.value = false;
    emit('restored');
    Notify.create({ type: 'positive', message: translateNotice('Library copies restored.') });
  });
}
</script>
