<template>
  <q-menu v-model="shown" :target="anchor" no-parent-event anchor="bottom left" self="top left"
    class="mm-overlay-menu" :aria-label="$t('Rename file')" :persistent="busy">
    <q-card style="width: 380px; max-width: 95vw; overflow-wrap: anywhere">
      <q-form @submit="apply">
        <q-card-section>
          <div class="text-h6 q-mb-sm">{{ $t('Rename file') }}</div>
          <q-input v-model="name" dense outlined autofocus :label="$t('File name')" :disable="busy" />
          <template v-if="plan.length > 1">
            <q-checkbox v-model="include" :disable="busy" :label="'Rename related notes (' + (plan.length - 1) + ')'" />
            <p v-if="!include" class="text-caption">Notes keep their filenames and may no longer appear beside this document.</p>
          </template>
          <div class="scroll q-mt-sm" style="max-height: 35vh">
            <div v-for="(move, i) in plan" :key="move.from" class="q-py-xs">
              {{ baseName(move.from) }}
              <template v-if="!i || include"> → {{ baseName(move.to) }}</template>
              <span v-else class="mm-text-2"> · unchanged</span>
            </div>
          </div>
          <div class="text-caption q-mt-sm">Links inside documents stay unchanged.</div>
          <div v-if="error || problem" role="alert" class="text-negative">{{ error || problem }}</div>
        </q-card-section>
        <q-card-actions align="right">
          <q-btn flat :label="$t('Cancel')" :disable="busy" @click="shown = false" />
          <q-btn color="primary" :label="$t('Rename')" type="submit" :loading="busy" :disable="!!problem || !!error || name.trim() === baseName(path)" />
        </q-card-actions>
      </q-form>
    </q-card>
  </q-menu>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { Notify } from 'quasar';
import { host } from '@/boot/host';
import { baseName } from '@/services/drop';
import { renamePaths } from '@/services/history';
import { parentChoices } from '@/services/noteParents';
import { folderPrefix, planRename } from '@/services/related';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const anchor = shallowRef<HTMLElement | false>(false);
const shown = ref(false);
const busy = ref(false);
const path = ref('');
const name = ref('');
const include = ref(false);
const error = ref('');
async function read(path: string) {
  const entries = await ws.readDir(folderPrefix(path));
  return { paths: entries.filter(f => !f.isDir).map(f => f.path), occupied: entries.map(f => f.path), choices: await parentChoices(path) };
}
const listing = shallowRef<Awaited<ReturnType<typeof read>>>();
const plan = computed(() => listing.value ? planRename(path.value, name.value, listing.value.paths, listing.value.choices) : []);
const moves = computed(() => include.value ? plan.value : plan.value.slice(0, 1));
const problem = computed(() => {
  if (!name.value.trim() || /[\\/:*?"<>|\x00-\x1f]/.test(name.value) || name.value.trim().endsWith('.')) return 'Enter a valid filename.';
  if (include.value && !/^.+\.md$/i.test(name.value.trim())) return 'Keep the .md extension to rename related notes.';
  const occupied = new Set(listing.value?.occupied);
  for (const { from, to } of moves.value) {
    if (from !== to && (occupied.has(to) || docs.get(to))) return baseName(to) + ' already exists.';
  }
  return '';
});
async function open(file: string, target: HTMLElement) {
  try {
    listing.value = await read(file);
    path.value = file;
    name.value = baseName(file);
    anchor.value = target;
    include.value = false;
    error.value = '';
    shown.value = true;
  } catch (e) { Notify.create({ type: 'negative', message: String(e) }); }
}
defineExpose({ open });

async function apply() {
  if (busy.value || error.value || problem.value || name.value.trim() === baseName(path.value)) return;
  busy.value = true;
  try {
    const fresh = await read(path.value);
    const reviewed = moves.value;
    const next = planRename(path.value, name.value, fresh.paths, fresh.choices);
    if (!fresh.paths.includes(path.value) || JSON.stringify(next) !== JSON.stringify(plan.value)) {
      throw new Error('The file list changed. Reopen Rename to review it.');
    }
    await host.call('fs:renameFiles', { moves: reviewed });
    for (const move of reviewed) docs.renamed(move.from, move.to);
    try { await renamePaths(reviewed); }
    catch (e) { Notify.create({ type: 'negative', message: 'Files renamed but local history could not be moved. ' + String(e) }); }
    ws.treeRev++;
    shown.value = false;
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
</script>
