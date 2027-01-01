<template>
  <EditorPopup v-model="open" target=".mm-winbar__actions" :label="$t('Worksheet')" maximized>
    <q-card
      class="column no-wrap"
      :style="$q.screen.lt.sm ? {} : { width: '720px', maxWidth: '92vw', maxHeight: '82vh' }"
    >
      <q-toolbar>
        <q-toolbar-title>{{ $t('Worksheet') }}</q-toolbar-title>
        <q-btn flat round dense icon="close" :aria-label="$t('Close')" v-close-popup />
      </q-toolbar>
      <div class="q-px-md scroll">
        <div class="row items-center q-gutter-xs">
          <q-select dense class="col" :label="$t('Sheet')" emit-value map-options :options="tabs.map((t,value)=>({label:t.name,value}))" :model-value="index" @update:model-value="activate"/>
          <q-btn round dense flat icon="add" :aria-label="$t('Add worksheet')" :disable="tabs.length>=32" @click="addSheet"/>
          <q-btn dense flat v-for="format in formats" :key="format" :label="format" @click="saveBook(format)"/>
        </div>
        <div class="row items-center q-gutter-xs">
          <q-file
            dense
            class="col"
            :model-value="null"
            accept=".csv,.json,.xlsx,.ods"
            :label="$t('Open CSV or sheet')"
            @update:model-value="load"
          />
          <q-btn
            dense
            flat
            no-caps
            :label="$t('Read first table')"
            :disable="!docs.active"
            @click="run(() => reset(fromTable(docs.active!.content)))"
          />
          <q-btn
            dense
            flat
            icon="save"
            :label="$t('Save sheet')"
            no-caps
            @click="download('sheet.json', JSON.stringify({ format: 'melani-sheet-1', ...data }))"
          />
        </div>
        <div class="text-caption q-mt-sm">{{ $t('Use =B2*C2 or =SUM(B2:B5). Save a sheet to retain formulas and layout. Opening another sheet replaces this one.') }}</div>
        <div class="row items-center q-gutter-xs">
          <q-input
            dense
            class="col"
            :prefix="address"
            :label="$t('Cell value or formula')"
            v-model="data.rows[r]![c]"
            maxlength="16000"
          />
          <q-btn
            dense
            flat
            round
            icon="add"
            :aria-label="$t('Add row')"
            :disable="data.rows.length >= 1000"
            @click="data.rows.push(data.widths.map(() => ''))"
            ><q-tooltip>{{ $t('Add row') }}</q-tooltip></q-btn
          >
          <q-btn
            dense
            flat
            round
            icon="view_column"
            :aria-label="$t('Add column')"
            :disable="data.widths.length >= 26"
            @click="addColumn"
            ><q-tooltip>{{ $t('Add column') }}</q-tooltip></q-btn
          >
          <q-btn
            flat
            dense
            no-caps
            :label="$t('Merge right')"
            :disable="!mergeable"
            @click="data.spans[address] = span + 1"
          />
          <q-btn flat dense no-caps :label="$t('Split')" :disable="span === 1" @click="delete data.spans[address]" />
        </div>
        <div class="row items-center q-gutter-md">
          <span class="text-caption">Column {{ column(c) }} · {{ data.widths[c] }} px</span>
          <q-slider class="col" dense v-model="data.widths[c]" :aria-label="$t('Column width')" :min="72" :max="480" />
        </div>
        <div class="row q-gutter-sm">
          <q-input class="col" dense clearable :label="$t('Filter rows')" v-model="filter"/>
          <q-select dense class="col" :label="$t('Sort by active column')" v-model="sort" :option-label="$t" :options="['Original','Ascending','Descending']"/>
          <q-select dense :label="$t('Chart')" v-model="chart" :option-label="$t" :options="['None','Bars','Lines']"/>
        </div>
        <template v-if="chart!=='None'"><div class="text-caption">First column labels, up to four series and 16 rows. Sorting and filters affect the view only.</div><DataChart :rows="visible.map(i=>values[i]!)" :kind="chart"/></template>
        <div class="scroll q-mb-sm" style="max-height: 35vh">
          <table class="worksheet" :style="{ width: 40 + data.widths.reduce((a, b) => a + b, 0) + 'px' }">
            <colgroup>
              <col style="width: 40px" />
              <col v-for="(w, i) in data.widths" :key="i" :style="{ width: w + 'px' }" />
            </colgroup>
            <thead>
              <tr>
                <th />
                <th v-for="(_, i) in data.widths" :key="i">{{ column(i) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="i in visible" :key="i">
                <th>{{ i + 1 }}</th>
                <td
                  v-for="j in columns(data, i)"
                  :key="j"
                  :colspan="data.spans[cell(i, j)] ?? 1"
                  :class="{ 'text-primary': i === r && j === c }"
                >
                  <input
                    :aria-label="cell(i, j)"
                    @keydown="moveCell($event,i,j)"
                    :value="i === r && j === c ? data.rows[i]![j] : values[i]![j]"
                    maxlength="16000"
                    @focus="
                      r = i;
                      c = j;
                    "
                    @input="data.rows[i]![j] = ($event.target as HTMLInputElement).value"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="error" role="alert" class="text-negative">{{ error }}</div>
        <div class="row q-gutter-xs q-pb-md">
          <q-btn dense flat no-caps :label="$t('CSV values')" @click="download('sheet.csv', csv(values))" />
          <q-btn
            dense
            flat
            no-caps
            :label="$t('HTML table')"
            @click="download('table.html', htmlTable(data, values))"
          />
          <q-btn dense flat no-caps :label="$t('New Markdown table')" @click="draft(table(values))" />
          <q-btn dense flat no-caps :label="$t('Mail merge')" :disable="!docs.active" @click="preview" />
        </div>
        <div v-if="letters.length" class="q-pb-md">
          <div class="text-caption">{{ letters.length }} letters · preview of first record</div>
          <div style="white-space: pre-wrap; overflow-wrap: anywhere">{{ letters[0]?.slice(0, 3000) }}</div>
          <q-btn
            flat
            dense
            no-caps
            :label="$t('New merged draft')"
            @click="draft(letters.join('\n\n&lt;!-- pagebreak --&gt;\n\n'))"
          />
          <q-btn flat dense no-caps :label="$t('Download letters')" @click="saveLetters" />
        </div>
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import DataChart from './DataChart.vue';
import type {Tab} from '@/services/workbook';
import { computed, ref, watch } from 'vue';
import EditorPopup from './EditorPopup.vue';
import { useDocumentsStore } from '@/stores/documents';
import { download } from '@/services/browser';
import {
  sheet,
  cell,
  column,
  columns,
  fromTable,
  calculate,
  table,
  importSheet,
  csv,
  htmlTable,
  mergeLetters,
  type Sheet,
} from '@/services/sheet';
import { zipSync, strToU8 } from 'fflate';
const open = defineModel<boolean>({ required: true }),
  docs = useDocumentsStore();
const data = ref(
  sheet([
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
  ]),
);
const error = ref(''),
  r = ref(0),
  c = ref(0),
  letters = ref<string[]>([]);
const address = computed(() => cell(r.value, c.value));
const span = computed(() => data.value.spans[address.value] ?? 1);
const mergeable = computed(
  () =>
    data.value.rows[r.value]?.[c.value + span.value] === '' && !data.value.spans[cell(r.value, c.value + span.value)],
);
const values = computed(() => calculate(data.value.rows));
watch(
  [data, () => docs.active?.content, open],
  () => {
    letters.value = [];
    error.value = '';
  },
  { deep: true },
);
function run(fn: () => void) {
  error.value = '';
  try {
    fn();
  } catch (e) {
    error.value = String(e);
  }
}
const formats=['xlsx','ods'] as const;
const tabs=ref<Tab[]>([{name:'Sheet1',data:data.value}]),index=ref(0),filter=ref(''),sort=ref('Original'),chart=ref('None');
const visible=computed(()=>{
 const rows=values.value.map((_,i)=>i).slice(1).filter(i=>values.value[i]!.join(' ').toLowerCase().includes((filter.value||'').toLowerCase()));
 if(sort.value!=='Original')rows.sort((a,b)=>values.value[a]![c.value]!.localeCompare(values.value[b]![c.value]!,undefined,{numeric:true})*(sort.value==='Ascending'?1:-1));
 return [0,...rows];
});
function moveCell(event:KeyboardEvent,row:number,col:number) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
  const direction=event.key==='ArrowUp'||(event.key==='Enter'&&event.shiftKey)?-1:
    event.key==='ArrowDown'||event.key==='Enter'?1:0;
  if(!direction)return;
  event.preventDefault();
  event.stopPropagation();
  const target=visible.value[visible.value.indexOf(row)+direction];
  if(target===undefined)return;
  const start=columns(data.value,target).filter(n=>n<=col).at(-1);
  if(start===undefined)return;
  const table=(event.currentTarget as HTMLInputElement).closest('table');
  table?.querySelector<HTMLInputElement>('input[aria-label="'+cell(target,start)+'"]')?.focus();
}
function activate(i:number){index.value=i;filter.value='';sort.value='Original';reset(tabs.value[i]!.data)}
function addSheet(){
 let j=tabs.value.length+1;while(tabs.value.some(t=>t.name.toLowerCase()==='sheet'+j))j++;
 tabs.value.push({name:'Sheet'+j,data:sheet([['','',''],['','',''],['','','']])});activate(tabs.value.length-1);
}
async function saveBook(format:'xlsx'|'ods'){
 try{download('workbook.'+format,(await import('@/services/workbook')).saveWorkbook(tabs.value,format))}catch(e){error.value=String(e)}
}
function reset(s: Sheet) {
  const tab=tabs.value[index.value]!;
  if(tab.data!==s)delete tab.originals;
  tab.data=s;
  r.value = c.value = 0;
  data.value = s;
}
async function load(file: File | null) {
  if (!file) return;
  if (file.size > 4000000) {
    error.value = 'Use a file under 4 MB.';
    return;
  }
  try {
    if(/\.(xlsx|ods)$/i.test(file.name)){
      tabs.value=(await import('@/services/workbook')).openWorkbook(await file.arrayBuffer());activate(0);return;
    }
    reset(importSheet(await file.text(), /\.json$/i.test(file.name)));
  } catch (e) {
    error.value = String(e);
  }
}
function addColumn() {
  data.value.widths.push(132);
  data.value.rows.forEach((row) => row.push(''));
}
function draft(content: string) {
  docs.newUntitled();
  docs.update(docs.activeId!, content);
  open.value = false;
}
function preview() {
  run(() => {
    letters.value = mergeLetters(docs.active!.content, values.value);
  });
}
function saveLetters() {
  const files = Object.fromEntries(letters.value.map((text, i) => ['letter-' + (i + 1) + '.md', strToU8(text)]));
  download('letters.zip', zipSync(files));
}
</script>
<style scoped>
.worksheet {
  table-layout: fixed;
  border-collapse: collapse;
}
.worksheet td,
.worksheet th {
  border: 1px solid var(--hd-c-divider);
  padding: 4px;
}
.worksheet td:focus-within {
  outline: 2px solid var(--q-primary);
  outline-offset: -2px;
}
.worksheet input {
  width: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  outline: none;
  font: inherit;
}
</style>
