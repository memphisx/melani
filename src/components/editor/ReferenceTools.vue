<template>
  <q-expansion-item dense :label="$t('Footnotes and citations')" header-class="q-px-none">
    <div class="q-pb-md">
      <q-file dense v-model="library" :label="$t('Import BibTeX or RIS')" accept=".bib,.ris" clearable />
      <template v-if="library">
        <q-select dense v-model="style" :label="$t('Citation style')" map-options emit-value
          :options="[{label:'APA',value:'apa'},{label:'Harvard',value:'harvard1'},{label:'Vancouver',value:'vancouver'}]" />
        <q-select dense :model-value="null" :label="$t('Imported reference')" :options="records"
          :loading="!records.length && !problem" :disable="!records.length" @update:model-value="choose" />
        <div v-if="problem" role="alert" class="text-negative">{{ problem }}</div>
      </template>
      <q-select dense emit-value map-options v-model="selected" :options="options" :label="$t('Reference')" />
      <div v-if="entry" class="text-caption mm-text-2 q-my-xs">
        {{ entry.count }} {{ entry.count === 1 ? 'reference' : 'references' }} ·
        {{ entry.id.startsWith('cite-') ? 'Bibliography' : 'Notes' }}
      </div>
      <q-input v-if="!entry || entry.editable" v-model="body" dense
        :label="citation ? 'Bibliography entry' : 'Footnote text'" hint="One line of Markdown" />
      <div v-else class="text-body2 q-my-sm" style="overflow-wrap:anywhere">
        {{ entry.body }}
        <div class="text-caption mm-text-2">Edit this definition in Source view.</div>
      </div>
      <div v-if="error" class="text-negative text-caption" role="alert">{{ error }}</div>
      <div class="row justify-end q-mt-sm">
        <q-btn v-if="entry?.editable" flat no-caps class="mm-accent-text" :label="$t('Update text')"
          :disable="!body.trim() || !changed" @click="update" />
        <q-btn flat no-caps class="mm-accent-text" :disable="entry ? changed : !body.trim()"
          :label="entry ? 'Reuse reference' : citation ? 'Insert citation' : 'Insert footnote'" @click="insert" />
      </div>
    </div>
  </q-expansion-item>
</template>

<script setup lang="ts">
import { nextTick, computed, ref, watch } from 'vue';
import { nextLabel, references } from '@/services/references';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';

const docs = useDocumentsStore();
const ui = useUiStore();
const source = computed(() => docs.active?.content ?? '');
const entries = computed(() => references(source.value));
const library=ref<File|null>(null),style=ref('apa'),problem=ref('');
const records=ref<{label:string;value:string}[]>([]);
watch([library,style],async ([file,format],_,cleanup)=>{
  let live=true;cleanup(()=>live=false);
  records.value=[];problem.value='';
  if(!file)return;
  try{
    if(file.size>2000000)throw Error('Choose a bibliography under 2 MB.');
    const {bibliography}=await import('@/services/citations');
    const items=bibliography(await file.text(),format,/\.ris$/i.test(file.name));
    if(live)records.value=items;
  }catch(e){if(live)problem.value=String(e);}
});
async function choose(record:{value:string}){
  selected.value=-2;
  await nextTick();
  body.value=record.value;
}
const selected = ref(-1);
const body = ref('');
const error = ref('');
const options = computed(() => [
  { label: 'New footnote', value: -1 }, { label: 'New citation', value: -2 },
  ...entries.value.map((item, value) => ({ label: item.label + ' · ' + item.body.slice(0, 48), value })),
]);
const entry = computed(() => entries.value[selected.value]);
const citation = computed(() => entry.value?.id.startsWith('cite-') ?? selected.value === -2);
const changed = computed(() => !!entry.value && body.value.trim() !== entry.value.body);
watch(selected, () => {
  body.value = entry.value?.body ?? '';
  error.value = '';
});
watch([source, () => docs.activeId], () => { selected.value = -1; body.value = ''; });
function insert() {
  const label = entry.value?.label ?? nextLabel(source.value, citation.value);
  if (ui.activeEditor?.insertReference(label, entry.value ? undefined : body.value.trim())) ui.writingOpen = false;
  else error.value = 'Place the cursor in a paragraph and try again.';
}
function update() {
  const item = entry.value;
  if (!item?.editable || !docs.active) return;
  docs.update(docs.active.id, source.value.slice(0, item.start) + '[^' + item.label + ']: ' + body.value.trim() + source.value.slice(item.end));
  ui.writingOpen = false;
}
</script>
