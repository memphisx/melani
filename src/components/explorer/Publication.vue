<template>
  <div class="col scroll q-pa-md">
    <div v-if="error" class="text-negative" role="alert">{{ error }}</div>
    <div class="row items-center q-gutter-sm">
      <q-input class="col" dense v-model="book.title" :label="$t('Book title')" />
      <q-btn flat no-caps icon="folder_open" :label="$t('Load book.yaml')" @click="picker?.click()" />
      <input hidden type="file" accept=".yaml,.yml" ref="picker" @change="loadFile" />
      <q-btn flat no-caps icon="save" :disable="working || blocked" :label="path ? 'Save book.yaml' : 'Download book.yaml'" @click="save" />
    </div>
    <q-expansion-item :label="$t('Publication settings')" dense header-class="q-px-none">
      <div class="row q-col-gutter-sm">
        <q-input dense class="col-6" v-model="book.author" :label="$t('Author')" />
        <q-input dense type="number" min="0" class="col-6" v-model.number="book.goal" :label="$t('Project word goal')" />
        <q-select dense class="col-12 col-sm-6" :model-value="null" :label="$t('Apply print layout')"
          :options="Object.keys(printLayouts)" :option-label="$t" @update:model-value="usePreset" />
        <div class="col-12 col-sm-6 row items-center">
          <q-btn dense flat round icon="folder_open" :aria-label="$t('Load print layout')" @click="layoutPicker?.click()">
            <q-tooltip>{{ $t('Load print layout') }}</q-tooltip>
          </q-btn>
          <input hidden type="file" accept=".yaml,.yml" ref="layoutPicker" @change="loadLayout" />
          <q-btn dense flat round icon="download" :aria-label="$t('Download print layout')" @click="download('layout.yaml',layoutFile(book))">
            <q-tooltip>{{ $t('Download print layout') }}</q-tooltip>
          </q-btn>
          <q-checkbox dense class="q-ml-sm" :model-value="!!book.style.pageNumbers" @update:model-value="book.style.pageNumbers=$event" :label="$t('Page numbers')" />
        </div>
        <q-select dense class="col-6" v-model="book.paper"  :label="$t('Paper')" :options="['A4','A5','Letter','Legal']" />
        <q-select dense class="col-6" v-model="book.style.font" :label="$t('Font')" :options="fonts" />
        <q-input v-for="field in fields" :key="field.key" class="col-6 col-sm-3" type="number" dense
          :min="field.min" :max="field.max" step="any" v-model.number="book.style[field.key]" :label="$t(field.label)" />
        <q-input dense class="col-6" maxlength="100" v-model="book.style.header" :label="$t('Running header')" />
        <q-input dense class="col-6" maxlength="100" v-model="book.style.footer" :label="$t('Running footer')" />
        <q-input dense class="col-6" :label="$t('EPUB language')" v-model="book.language" />
        <q-select dense class="col-6" :label="$t('EPUB contents depth')" v-model="book.depth" :options="[1,2,3,4,5,6]" />
        <q-file dense clearable class="col-12" :label="$t('EPUB cover for this export')" v-model="cover" accept="image/png,image/jpeg" />
        <q-input dense class="col-6" maxlength="80" v-model="book.chapterLabel" :label="$t('Chapter reference label')" />
        <q-input dense class="col-6" maxlength="80" v-model="book.indexTitle" :label="$t('Index title')" />
        <q-input dense class="col-12" type="textarea" rows="3" maxlength="12000"
          v-model="book.indexTerms" :label="$t('Index terms · one per line')" />
        <q-toggle v-model="book.titlePage"  :label="$t('Include title page')" />
      </div>
    </q-expansion-item>
    <div class="row items-center justify-between">
      <span>{{ result.count }} chapters · {{ result.words }}{{ book.goal ? ' / ' + book.goal : '' }} words</span>
      <q-toggle v-model="preview" :label="$t('Combined preview')" />
    </div>
    <q-linear-progress v-if="book.goal > 0" rounded :value="Math.min(1,result.words / book.goal)" />
    <q-expansion-item v-if="result.unresolved.length" dense icon="link_off" :label="$t('Unresolved chapter links')+' · '+result.unresolved.length">
      <div class="q-px-md text-caption" v-for="link in result.unresolved" :key="link">{{link}}</div>
    </q-expansion-item>
    <div v-if="result.unused.length" class="text-caption" role="status">{{ $t('Unmatched index terms') }} · {{result.unused.join(', ')}}</div>
    <div v-if="library.duplicates.size"  class="text-negative">Rename duplicate files to include them · {{ [...library.duplicates].join(', ') }}</div>
    <div v-if="result.missing.length" class="text-negative">Missing chapters · {{ result.missing.join(', ') }}</div>
    <div class="row items-center q-gutter-sm q-my-sm">
      <q-select dense :label="$t('Format')" v-model="format" :options="formats" emit-value map-options class="col" />
      <q-btn flat no-caps class="mm-accent-text" icon="ios_share" :label="$t('Compile book')" :disable="working || !result.content || !book.title.trim()" @click="publish" />
    </div>
    <iframe v-if="preview" sandbox="" :title="$t('Combined manuscript')" :srcdoc="html" style="width:100%;height:48vh;background:white;border:none" />
    <template v-else>
      <div class="text-caption mm-text-2">Save chapters as Markdown first. Drag to reorder or use the arrows. Only checked chapters are compiled. Save the manifest to keep changes.</div>
      <q-list separator>
        <q-item v-for="(chapter,i) in book.chapters" :key="chapter.path" class="q-px-none" draggable="true"
          @dragstart="drag = i" @dragend="drag = -1" @dragover.prevent @drop.prevent="move(drag,i)">
          <q-item-section side><q-checkbox dense v-model="chapter.include" :aria-label="'Include ' + chapter.path" /></q-item-section>
          <q-item-section style="overflow-wrap:anywhere">{{ chapter.path }}
            <q-input v-if="chapter.include" dense v-model="chapter.part" :aria-label="'Part for ' + chapter.path" :placeholder="$t('Part (optional)')" />
          </q-item-section>
          <q-item-section side>
            <div class="row no-wrap">
              <q-btn flat round dense icon="arrow_upward" :aria-label="'Move up ' + chapter.path" :disable="!i" @click="move(i,i-1)" />
              <q-btn flat round dense icon="arrow_downward" :aria-label="'Move down ' + chapter.path" :disable="i === book.chapters.length-1" @click="move(i,i+1)" />
            </div>
          </q-item-section>
        </q-item>
      </q-list>
    </template>
  </div>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { host } from '@/boot/host';
import { download } from '@/services/browser';
import { layoutFile, readLayout, printLayouts, type Book, catalog, compile, defaults, readBook, writeBook, printContent, type Format, type Publication } from '@/services/publication';
import { fonts } from '@/services/documentStyle';
import { toHtml } from '@/services/export';
import type { Page } from '@/services/knowledge';
const props = defineProps<{ root: string; pages: Page[] }>();
const emit = defineEmits<{ publish: [publication: Publication] }>();
const working = defineModel<boolean>('working', { required: true });
const $q = useQuasar();
const book = ref(defaults());
const layoutPicker=ref<HTMLInputElement>();
function applyLayout(layout:Pick<Book,'paper'|'style'>){
  const {header,footer}=book.value.style;
  book.value.paper=layout.paper;
  book.value.style={...layout.style,...(header?{header}:{}),...(footer?{footer}:{})};
}
function usePreset(name:keyof typeof printLayouts){
  applyLayout(printLayouts[name]);
}
async function loadLayout(){
  const file=layoutPicker.value?.files?.[0];
  if(!file)return;
  layoutPicker.value!.value='';
  try{
    if(file.size>65536)throw Error('Choose a print layout under 64 KiB.');
    applyLayout(readLayout(await file.text()));
  }catch(e){$q.notify({type:'warning',message:String(e)});}
}
const fields = [
  { key: 'size', label: 'Size (pt)', min: 8, max: 20 }, { key: 'margin', label: 'Margin (mm)', min: 5, max: 35 },
  { key: 'line', label: 'Line spacing', min: 1, max: 2.5 }, { key: 'gap', label: 'Gap (pt)', min: 0, max: 24 },
] as const;
const formats = ['pdf','docx','odt','epub'].map(value => ({ label: value.toUpperCase(), value }));
const format = ref<Format>('pdf');
const cover = ref<File | null>(null);
const picker = ref<HTMLInputElement>();
const error = ref(''), blocked = ref(false), preview = ref(false), drag = ref(-1);
const path = computed(() => props.root ? props.root.replace(/[\\/]$/, '') + '/book.yaml' : '');
const library = computed(() => catalog(props.pages, props.root));
const result = computed(() => compile(book.value, library.value.files));
const html = computed(() => '<meta http-equiv="Content-Security-Policy" content="default-src \'none\';img-src data:;style-src \'unsafe-inline\'">' +
  toHtml(printContent(book.value, result.value.content), book.value.title, book.value.paper, false, book.value.style));
let original: string | null = null;
function init(text: string | null) {
  const next = text === null ? defaults() : readBook(text);
  const known = new Set(next.chapters.map(c => c.path));
  for (const c of library.value.chapters) if (!known.has(c.path)) next.chapters.push({ ...c, include: !text && c.include });
  book.value = next;
  error.value = '';
}
watch(path, async file => {
  working.value = true;
  original = null;
  blocked.value = false;
  try {
    if (file && await host.call('fs:stat', { path: file })) original = await host.call('fs:readFile', { path: file });
    init(original);
  } catch (e) { blocked.value = true; error.value = String(e); }
  finally { working.value = false; }
}, { immediate: true });
async function loadFile() {
  const file = picker.value?.files?.[0];
  if (!file) return;
  picker.value!.value = '';
  try { init(await file.text()); } catch (e) { error.value = String(e); }
}
function move(from: number, to: number) {
  if (from >= 0 && from !== to) book.value.chapters.splice(to, 0, ...book.value.chapters.splice(from, 1));
}
async function save() {
  working.value = true;
  try {
    const content = writeBook(book.value);
    readBook(content);
    if (!path.value) return download('book.yaml', content);
    await host.call('fs:writeFile', { path: path.value, content, expected: original });
    original = content;
    error.value = '';
    $q.notify({ message: translateNotice('Saved book.yaml') });
  } catch (e) { error.value = String(e); }
  finally { working.value = false; }
}
function publish() {
  try {
    const normalized = readBook(writeBook(book.value));
    emit('publish', { book: normalized, content: result.value.content, cover: cover.value, format: format.value });
  } catch (e) { error.value = String(e); }
}
</script>
