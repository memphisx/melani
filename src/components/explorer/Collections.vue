<template>
  <div class="col scroll q-pa-md">
    <div class="row items-center">
      <q-btn v-for="item in saved" :key="item.name" dense flat no-caps class="q-mr-sm mm-accent-text"
        :label="item.name" @click="choose(item)" />
      <q-btn v-if="saved.length" flat dense no-caps label="New collection" icon="add" @click="choose(blank())" />
    </div>
    <div class="row q-col-gutter-sm">
      <q-input class="col-6 col-sm" dense v-model="filter.property" label="Property" placeholder="status" />
      <q-input class="col-6 col-sm" dense v-model="filter.value" label="Exact value" placeholder="draft" />
      <q-input class="col-6 col-sm" dense v-model="filter.tag" label="Tag" placeholder="#research" />
      <q-input v-if="root && !browser" class="col-6 col-sm" dense v-model="filter.folder" label="Project folder" placeholder="Chapters" />
    </div>
    <div class="text-caption mm-text-2 q-mt-sm">Combine filters or leave them blank. A property without a value matches any document with that field.</div>
    <div class="row items-center q-mt-sm">
      <q-input dense class="col" v-model="filter.name" label="Collection name" maxlength="80" />
      <q-btn flat no-caps class="mm-accent-text" :label="existing ? 'Update collection' : 'Save collection'"
        :disable="!filter.name.trim()" @click="save(false)" />
      <q-btn v-if="existing" flat dense round icon="delete" aria-label="Delete collection" @click="save(true)" />
    </div>
    <div v-if="error" role="alert" class="text-negative">{{ error }}</div>
    <div class="text-subtitle2 q-mt-md">{{ results.length }} {{ results.length === 1 ? 'result' : 'results' }}</div>
    <p v-if="!busy && !results.length" class="mm-text-2">No matches. Try removing a filter.</p>
    <q-list separator>
      <q-item v-for="page in results.slice(0, limit)" :key="page.id" clickable @click="emit('open', page)">
        <q-item-section>
          <q-item-label>{{ page.name }}</q-item-label>
          <q-item-label caption class="ellipsis">{{ location(page) }}</q-item-label>
          <q-item-label v-if="page.fields.length" caption class="ellipsis">{{ summary(page) }}</q-item-label>
        </q-item-section>
        <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      </q-item>
    </q-list>
    <q-btn v-if="results.length > limit" flat no-caps label="Show more" @click="limit += 60" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { LocalStorage } from 'quasar';
import { inCollection, type Page, type Collection } from '@/services/knowledge';
const props = defineProps<{ pages: Page[]; location: (p: Page) => string; root: string; browser: boolean; busy: boolean }>();
const emit = defineEmits<{ open: [page: Page] }>();
const blank = (): Collection => ({ name: '', property: '', value: '', tag: '', folder: '' });
const filter = ref(blank());
const saved = ref<Collection[]>([]);
const error = ref('');
const limit = ref(60);
const storageKey = computed(() => 'melani.collections.' + (props.browser ? 'browser' : 'desktop:' + props.root));
const results = computed(() => props.pages.filter(p => inCollection(p, filter.value, props.root)));
const existing = computed(() => saved.value.some(c => c.name === filter.value.name.trim()));
const summary = (p: Page) => p.fields.filter(f => f.value).map(f => f.key + ' · ' + f.value).join('  /  ');
watch(filter, () => { limit.value = 60; }, { deep: true });
watch(storageKey, key => {
  saved.value = LocalStorage.getItem<Collection[]>(key) ?? [];
  choose(blank());
}, { immediate: true });
function choose(item: Collection) {
  filter.value = { ...item };
  error.value = '';
}
function save(remove: boolean) {
  const name = filter.value.name.trim();
  const next = saved.value.filter(c => c.name !== name);
  if (!remove) next.push({ ...filter.value, name });
  try {
    LocalStorage.set(storageKey.value, next);
    saved.value = next;
    choose(remove ? blank() : filter.value);
  } catch { error.value = 'Unable to save collections on this device.'; }
}
</script>
