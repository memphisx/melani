<template>
  <section class="column no-wrap fit" :aria-label="$t('PDF and scan reader')">
    <q-toolbar>
      <q-toolbar-title>PDF and scans</q-toolbar-title>
      <q-btn dense round flat icon="close" :aria-label="$t('Close reader')" @click="emit('close')" />
    </q-toolbar>
    <q-separator />
    <div class="col scroll q-pa-md">
      <q-file v-if="androidMode" dense :label="$t('Scan with camera')" :disable="busy" :model-value="null" accept="image/*" capture="environment" @update:model-value="load"/>
      <q-file autofocus dense :model-value="file" :disable="busy" :label="$t('Open PDF or image')" accept=".pdf,.png,.jpg,.jpeg,.webp" @update:model-value="load" />
      <div v-if="!file" class="text-caption mm-text-2 q-mt-sm">Choose a PDF, PNG, JPEG or WebP up to 32 MiB. Text recognition runs locally in English or Greek.</div>
      <div v-if="error" role="alert" class="text-negative q-my-sm">{{ error }}</div>
      <div v-if="busy" aria-live="polite" class="text-caption q-my-sm">{{ status }}<q-linear-progress indeterminate /></div>
      <q-select v-if="bookmarks.length" dense :options="bookmarks" :model-value="null" :label="$t('Bookmarked pages')" @update:model-value="show" />
      <div v-if="total" class="row no-wrap items-center q-my-sm">
        <q-btn dense round flat icon="chevron_left" :aria-label="$t('Previous page')" :disable="busy || page === 1" @click="show(page-1)" />
        <q-input dense type="number" :min="1" :max="total" style="width:64px" v-model="pageInput" :aria-label="$t('Page number')" :readonly="busy"
          @keydown.enter.prevent="go" @keydown.esc.stop="pageInput = String(page)" @blur="go" />
        <span class="text-caption q-ml-sm">of {{ total }}</span><q-btn dense round flat icon="chevron_right" :aria-label="$t('Next page')" :disable="busy || page === total" @click="show(page+1)" />
        <q-space />
        <q-btn dense flat round :icon="bookmark ? 'bookmark' : 'bookmark_border'" :aria-label="$t('Bookmark page')" :aria-pressed="bookmark"
          :disable="busy || !ready" @click="bookmark = !bookmark; queueSave()" />
        <q-btn dense round flat icon="zoom_out" :aria-label="$t('Zoom out')" :disable="zoom <= 1" @click="zoom -= .5" />
        <q-btn dense round flat icon="zoom_in" :aria-label="$t('Zoom in')" :disable="zoom >= 4" @click="zoom += .5" />
      </div>
      <div v-show="ready" ref="viewport" class="scroll" style="max-height:48vh" tabindex="0" role="region"
        :aria-label="$t('Page preview')" aria-keyshortcuts="PageDown PageUp Home End"
        @keydown.page-down.prevent="show(page+1)" @keydown.page-up.prevent="show(page-1)"
        @keydown.home.prevent="show(1)" @keydown.end.prevent="show(total)">
        <div class="relative-position" :style="{width:100*zoom+'%'}">
          <canvas ref="canvas" role="img" :aria-label="'Page '+page" style="display:block;width:100%" :class="{'cursor-pointer':placing}" @click="place" />
          <svg class="absolute-full" width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none"
            :style="drawing?{touchAction:'none',cursor:'crosshair'}:{pointerEvents:'none'}"
            @pointerdown="begin" @pointermove="move" @pointerup="finish" @pointercancel="stroke=[]">
            <template v-for="(mark,j) in marks" :key="j">
              <polyline v-if="mark.kind==='Ink'" fill="none" stroke="#1959b3" stroke-width=".004" :points="mark.points.map(p=>p.join(',')).join(' ')"/>
              <rect v-else :x="bounds(mark).x" :y="bounds(mark).y" :width="bounds(mark).width" :height="bounds(mark).height" :fill="mark.kind==='Highlight'?'#ffcc0066':'#1959b3'"/>
            </template>
          </svg>
          <template v-for="(entry,i) in highlights" :key="i">
            <q-btn v-if="entry.pin" round dense color="primary" size="sm" icon="comment" class="absolute" :aria-label="'Comment '+(i+1)"
              :style="{left:entry.pin[0]*100+'%',top:entry.pin[1]*100+'%',transform:'translate(-50%,-50%)'}"
              @click="focusComment(i)"><q-tooltip>{{entry.comment}}</q-tooltip></q-btn>
          </template>
        </div>
      </div>
      <div class="text-caption mm-text-2" role="status">{{ ready ? 'Page '+page+' of '+total+', zoom '+zoom*100+'%' : '' }}</div>
      <template v-if="ready">
        <q-select v-if="task" dense :label="$t('Draw on page')" :option-label="value => value ? $t(value) : value" :options="['Off','Highlight','Underline','StrikeOut','Ink']" v-model="mode" @update:model-value="placing=false"/>
        <div v-if="task" class="row">
          <q-btn dense flat icon="add_comment" no-caps :aria-pressed="placing" :disable="busy" :label="placing?'Click the page to comment':'Pin comment'" @click="mode='Off';placing=!placing" />
          <q-btn dense flat no-caps icon="download" :label="$t('Annotated PDF')" :disable="busy" @click="exportPdf" />
        </div>
        <q-input v-model="note" dense autogrow :label="$t('Page note')" :disable="busy" @update:model-value="queueSave" />
        <div class="text-caption mm-text-2" aria-live="polite">{{ noteState }}</div>
        <q-btn flat dense no-caps :label="$t('All notes as Markdown')" :disable="busy" @click="notesDraft" />
        <q-separator class="q-my-sm" />
        <q-select dense :label="$t('Recognition language')" v-model="language" :disable="busy" :options="['English','Greek']" />
        <q-btn dense flat no-caps icon="text_snippet" class="mm-accent-text" :label="'Recognise '+language+' text'" :disable="busy" @click="scan(false)" />
        <q-btn v-if="total > 1" dense flat no-caps :label="$t('Recognise unedited pages')" :disable="busy" @click="scan(true)" />
        <q-btn v-if="batch" flat dense no-caps :label="$t('Stop after page')" @click="cancel = true" />
        <q-input ref="pageText" v-model="text" type="textarea" @update:model-value="edited.set(page,String($event ?? ''))" :label="$t('Page text')" :disable="busy" />
        <q-btn dense flat no-caps icon="highlight" :label="$t('Highlight selection')" :disable="busy" @click="highlight" />
        <div v-for="(item,i) in highlights" :key="i" class="q-my-sm">
          <mark style="white-space:pre-wrap;overflow-wrap:anywhere">{{ item.quote }}</mark>
          <q-input dense autogrow :data-comment="i" :label="$t('Highlight comment')" :disable="busy" v-model="item.comment" @update:model-value="queueSave">
            <template #append><q-btn flat round dense icon="delete_outline" :aria-label="$t('Remove highlight')" @click="highlights.splice(i,1); queueSave()" /></template>
          </q-input>
        </div>
        <q-btn flat no-caps dense :label="$t('Open text as new draft')" :disable="busy || !text.trim()" @click="draft(text)" />
        <div v-if="total > 1" class="row items-center">
          <q-checkbox dense :label="$t('Include page in draft')" :model-value="included.has(page)" :disable="busy || (!text.trim() && !included.has(page))"
            @update:model-value="v => v ? included.add(page) : included.delete(page)" />
          <q-btn flat no-caps dense class="mm-accent-text" :label="'Open selected pages ('+included.size+')'" :disable="busy || !included.size" @click="selectedDraft" />
        </div>
        <div class="text-caption mm-text-2">Check recognition before use. Text edits and page selections last until you close the reader or load another file. Notes are saved locally.</div>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { download } from '@/services/browser';
import { computed,nextTick, onBeforeUnmount, ref, shallowRef, reactive } from 'vue';
import { useQuasar, type QInput } from 'quasar';
import { db } from '@/services/db';
import { useDocumentsStore } from '@/stores/documents';
import { collectNotes, savePageNote, type PageNote } from '@/services/pageNotes';
import {androidMode} from '@/services/browser';
import type { openPdf } from '@/services/pdf';

const emit = defineEmits<{close:[]}>();
const docs = useDocumentsStore(), $q = useQuasar();
const canvas = ref<HTMLCanvasElement>(), file = shallowRef<File>();
const pageInput = ref('1'), viewport = ref<HTMLElement>();
const edited = new Map<number,string>();
const included = reactive(new Set<number>());
const page = ref(1), total = ref(0), zoom = ref(1);
const ready = ref(false), busy = ref(false), error = ref(''), status = ref('');
const note = ref(''), noteState = ref(''), text = ref('');
const language = ref('English'), batch = ref(false), cancel = ref(false);
const bookmark = ref(false), bookmarks = ref<number[]>([]);
const highlights = ref<NonNullable<PageNote['highlights']>>([]);
const pageText = ref<QInput>();
let key = '', previous:PageNote, alive = true;
import type {Point,Mark} from '@/services/pageNotes';
const mode=ref<Mark['kind']|'Off'>('Off'),stroke=ref<Point[]>([]);
const drawing=computed(()=>mode.value!=='Off'&&!busy.value&&!!task);
const marks=computed(()=>[
 ...highlights.value.flatMap(h=>h.mark?[h.mark]:[]),
 ...(mode.value!=='Off'&&stroke.value.length?[{kind:mode.value,points:stroke.value}]:[])
]);
function bounds(mark:Mark){
 const [x,y]=mark.points[0]!,[u,v]=mark.points.at(-1)!;
 return {x:Math.min(x,u),y:mark.kind==='Underline'?Math.max(y,v):mark.kind==='StrikeOut'?(y+v)/2:Math.min(y,v),width:Math.abs(x-u),height:mark.kind==='Highlight'?Math.abs(y-v):.004};
}
function point(e:PointerEvent):Point{
 const box=canvas.value!.getBoundingClientRect();
 const clamp=(n:number)=>Math.max(0,Math.min(1,n));
 return [clamp((e.clientX-box.left)/box.width),clamp((e.clientY-box.top)/box.height)];
}
function begin(e:PointerEvent){
 if(!drawing.value||!e.isPrimary)return;
 (e.currentTarget as Element).setPointerCapture(e.pointerId);stroke.value=[point(e)];
}
function move(e:PointerEvent){
 if(!e.isPrimary||!stroke.value.length||stroke.value.length>=2047)return;
 if(mode.value!=='Ink')stroke.value.length=1;
 stroke.value.push(point(e));
}
function finish(e:PointerEvent){
 if(!e.isPrimary||!stroke.value.length||mode.value==='Off')return;
 const points=[...stroke.value,point(e)];stroke.value=[];
 if(!drawing.value)return;
 highlights.value.push({quote:mode.value,comment:'',mark:{kind:mode.value,points}});
 queueSave();
}
const placing=ref(false);
function focusComment(i:number){
  void nextTick(()=>viewport.value?.parentElement?.querySelector<HTMLTextAreaElement>('[data-comment="'+i+'"] textarea, textarea[data-comment="'+i+'"]')?.focus());
}
function place(event:MouseEvent){
  if(!placing.value||busy.value||!ready.value||!canvas.value)return;
  const rect=canvas.value.getBoundingClientRect();
  highlights.value.push({quote:'',comment:'',pin:[(event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height]});
  placing.value=false;
  queueSave();focusComment(highlights.value.length-1);
}
function exportPdf(){
  void run('Exporting comments',async()=>{
    const {annotatedPdf}=await import('@/services/annotatedPdf');
    const notes=await db.pageNotes.where('file').equals(key).toArray();
    const fileCopy=file.value!;
    const data=await annotatedPdf(await fileCopy.arrayBuffer(),notes);
    if(alive)download(fileCopy.name.slice(0,-4)+'-annotated.pdf',data);
  });
}
function highlight() {
  const field = pageText.value?.getNativeElement() as HTMLTextAreaElement;
  const quote = field.value.slice(field.selectionStart,field.selectionEnd);
  if (!quote.trim()) { error.value = 'Select a passage in Page text first.'; return; }
  error.value = '';
  highlights.value.push({quote,comment:''});
  queueSave();
}
let task: ReturnType<typeof openPdf> | undefined;
let saving = Promise.resolve();
onBeforeUnmount(() => { alive = false; void task?.destroy(); });
function queueSave() {
  const entry:PageNote = { file:key, page:page.value, text:note.value, bookmark:bookmark.value,
    highlights:JSON.parse(JSON.stringify(highlights.value)) };
  noteState.value = 'Saving…';
  saving = saving.then(async () => {
    await savePageNote(entry,previous);
    previous = entry.text.trim() || entry.bookmark || entry.highlights?.length ? entry : {...entry,text:''};
    bookmarks.value = bookmarks.value.filter(n => n !== entry.page);
    if (entry.bookmark) bookmarks.value = [...bookmarks.value,entry.page].sort((a,b) => a-b);
    if (note.value === entry.text) noteState.value = 'Saved locally';
  }).catch(e => {
    noteState.value = 'Note not saved';
    $q.notify({type:'negative',message:String(e)});
  });
}
async function run(label:string, action:()=>Promise<void>) {
  if (busy.value) return;
  busy.value = true; status.value = label; error.value = '';
  try {
    await saving;
    if (noteState.value === 'Note not saved') throw new Error('Copy the unsaved note before reopening the reader.');
    if (alive) await action();
  } catch(e) { error.value = String(e); }
  finally { busy.value = false; }
}
function load(input:File) {
  void run('Opening file',async () => {
    if (!input || input.size > 32 * 1024 ** 2) throw new Error('Select a file up to 32 MiB.');
    ready.value = false; total.value = 0;
    edited.clear(); included.clear(); bookmarks.value = [];
    await task?.destroy(); task = undefined;
    file.value = input;
    const bytes = await input.arrayBuffer();
    key = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('.');
    if (!alive) return;
    if (/\.pdf$/i.test(input.name)) {
      const { openPdf } = await import('@/services/pdf');
      if (!alive) return;
      task = openPdf(bytes);
      total.value = (await task.promise).numPages;
    } else {
      const image = await createImageBitmap(input);
      try {
        if (!alive) return;
        const scale = Math.min(1,3200/Math.max(image.width,image.height));
        const target = canvas.value!;
        target.width = Math.ceil(image.width*scale); target.height = Math.ceil(image.height*scale);
        target.getContext('2d')!.drawImage(image,0,0,target.width,target.height);
        total.value = 1;
      } finally { image.close(); }
    }
    bookmarks.value = (await db.pageNotes.where('file').equals(key).toArray()).filter(n => n.bookmark).map(n => n.page).sort((a,b)=>a-b);
    await draw(1);
  });
}
async function draw(number:number) {
  if (ready.value && included.has(page.value)) edited.set(page.value,text.value);
  ready.value = false;
  pageInput.value = String(number);
  placing.value=false;page.value = number; zoom.value = 1;
  text.value = task ? await (await import('@/services/pdf')).pageText(await task.promise,number,canvas.value!) : '';
  text.value = edited.get(number) ?? text.value;
  viewport.value?.scrollTo(0,0);
  const saved = await db.pageNotes.get([key,number]);
  previous = saved ?? {file:key,page:number,text:''};
  note.value = previous.text;
  bookmark.value = !!previous.bookmark;
  highlights.value = previous.highlights?.map(h => ({...h})) ?? [];
  noteState.value = saved ? 'Saved locally' : '';
  ready.value = true;
}
function selectedDraft() {
  const pages = [...included].sort((a,b) => a-b);
  const content = pages.map(n => (n === page.value ? text.value : edited.get(n)) ?? '');
  if (content.some(t => !t.trim())) {
    error.value = 'Page '+pages[content.findIndex(t => !t.trim())]+' has no text. Enter text or deselect this page.';
    return;
  }
  draft(content.join('\n\n<!-- pagebreak -->\n\n'));
}
function go() {
  const n = Number(pageInput.value);
  if (busy.value) return;
  if (!Number.isInteger(n) || n < 1 || n > total.value) {
    error.value = 'Enter a page from 1 to '+total.value+'.';
    pageInput.value = String(page.value);
    return;
  }
  error.value = '';
  show(n);
}
function show(n:number) {
  if (Number.isInteger(n) && n >= 1 && n <= total.value && n !== page.value) void run('Loading page',() => draw(n));
}
function scan(all:boolean) {
  void run('Loading recognition language',async () => {
    const { withOCR } = await import('@/services/ocr');
    if (!alive) return;
    batch.value = all;
    cancel.value = false;
    let current = page.value;
    try {
      await withOCR(language.value === 'Greek' ? 'ell' : 'eng',message => status.value = 'Page '+current+' · '+message,async read => {
        const target = document.createElement('canvas');
        const first = all ? 1 : page.value, last = all ? total.value : page.value;
        let count = 0;
        for (current=first; current<=last && alive && !cancel.value; current++) {
          if (all && edited.has(current)) continue;
          if (current !== page.value) await (await import('@/services/pdf')).pageText(await task!.promise,current,target);
          if (!alive) return;
          const result = await read(current === page.value ? canvas.value! : target);
          if (!result) continue;
          edited.set(current,result);
          if (current === page.value) text.value = result;
          if (all) included.add(current);
          count++;
        }
        if (all && alive) $q.notify({message:'Recognised and selected '+count+' pages. Previously edited pages were skipped.'});
        if (!all && !count) throw new Error('No text recognised.');
      });
    } finally { batch.value = false; }
  });
}
function draft(content:string) {
  docs.newUntitled();
  docs.update(docs.activeId!,content);
  if ($q.screen.width <= 900) emit('close');
}
function notesDraft() {
  void run('Collecting notes',async () => {
    const content = await collectNotes(key,file.value!.name);
    if (alive) draft(content);
  });
}
</script>
