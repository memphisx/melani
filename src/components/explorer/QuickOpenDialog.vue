<template>
  <q-dialog :model-value="modelValue" position="top" @update:model-value="emit('update:modelValue', $event)" @show="load">
    <q-card style="width: 560px; max-width: 90vw; margin-top: 64px">
      <q-input
        ref="input" v-model="q" autofocus dense outlined square :placeholder="$t('Go to file…')"
        @keydown.down.prevent="sel = Math.min(sel + 1, results.length - 1)"
        @keydown.up.prevent="sel = Math.max(sel - 1, 0)"
        @keydown.enter.prevent="pick(results[sel])"
      >
        <template #prepend><q-icon name="search" /></template>
      </q-input>
      <q-list dense class="scroll" style="max-height: 50vh">
        <q-item v-for="(r, i) in results" :key="r.path" clickable :active="i === sel" active-class="mm-active" @click="pick(r)">
          <q-item-section avatar style="min-width: 28px"><q-icon name="description" size="18px" /></q-item-section>
          <q-item-section>
            <q-item-label>{{ r.name }}</q-item-label>
            <q-item-label caption class="ellipsis">{{ r.rel }}</q-item-label>
          </q-item-section>
        </q-item>
        <q-item v-if="!results.length"><q-item-section class="mm-text-3">No matching files</q-item-section></q-item>
      </q-list>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useDocumentsStore } from '@/stores/documents';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const ws = useWorkspaceStore();
const docs = useDocumentsStore();
const q = ref('');
const sel = ref(0);
const files = ref<{ path: string; name: string; rel: string }[]>([]);

async function load() {
  q.value = '';
  sel.value = 0;
  const paths = ws.root ? await ws.listFiles() : docs.docs.flatMap((d) => (d.path ? [d.path] : []));
  files.value = paths.map((p) => ({
    path: p,
    name: p.split(/[\\/]/).pop() ?? p,
    rel: ws.root ? p.slice(ws.root.length + 1) : p,
  }));
}

/** Sublime-style subsequence fuzzy match with a simple score. */
function score(needle: string, hay: string): number {
  if (!needle) return 1;
  let s = 0, j = 0, streak = 0;
  const h = hay.toLowerCase();
  for (const c of needle.toLowerCase()) {
    const k = h.indexOf(c, j);
    if (k < 0) return 0;
    streak = k === j ? streak + 1 : 0;
    s += 1 + streak * 2;
    j = k + 1;
  }
  return s / hay.length;
}

const results = computed(() =>
  files.value
    .map((f) => ({ ...f, s: Math.max(score(q.value, f.name) * 2, score(q.value, f.rel)) }))
    .filter((f) => f.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 50),
);
watch(q, () => (sel.value = 0));

function pick(r?: { path: string }) {
  if (!r) return;
  void docs.open(r.path);
  emit('update:modelValue', false);
}
</script>
