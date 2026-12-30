<template>
  <section class="column no-wrap fit" aria-label="PDF and scan reader">
    <q-toolbar>
      <q-toolbar-title>PDF and scans</q-toolbar-title>
      <q-btn dense round flat icon="close" aria-label="Close reader" @click="emit('close')" />
    </q-toolbar>
    <q-separator />
    <div class="col scroll q-pa-md">
      <q-file dense :model-value="file" :disable="busy" label="Open PDF or image" accept=".pdf,.png,.jpg,.jpeg,.webp" @update:model-value="load" />
      <div v-if="!file" class="text-caption mm-text-2 q-mt-sm">Choose a PDF, PNG, JPEG or WebP up to 32 MiB. Text recognition runs locally in English.</div>
      <div v-if="error" role="alert" class="text-negative q-my-sm">{{ error }}</div>
      <div v-if="busy" aria-live="polite" class="text-caption q-my-sm">{{ status }}<q-linear-progress indeterminate /></div>
      <div v-if="total" class="row no-wrap items-center q-my-sm">
        <q-btn dense round flat icon="chevron_left" aria-label="Previous page" :disable="busy || page === 1" @click="show(page-1)" />
        <q-input dense type="number" :min="1" :max="total" style="width:64px" :model-value="page" aria-label="Page number" :disable="busy"
          @change="show(Number($event))" />
        <span class="text-caption q-ml-sm">of {{ total }}</span><q-btn dense round flat icon="chevron_right" aria-label="Next page" :disable="busy || page === total" @click="show(page+1)" />
        <q-space />
        <q-btn dense round flat icon="zoom_out" aria-label="Zoom out" :disable="zoom <= 1" @click="zoom -= .5" />
        <q-btn dense round flat icon="zoom_in" aria-label="Zoom in" :disable="zoom >= 4" @click="zoom += .5" />
      </div>
      <div v-show="ready" class="scroll" style="max-height:48vh">
        <canvas ref="canvas" role="img" :aria-label="'Page '+page" :style="{width:100*zoom+'%',display:'block'}" />
      </div>
      <template v-if="ready">
        <q-input v-model="note" dense autogrow label="Page note" :disable="busy" @update:model-value="queueSave" />
        <div class="text-caption mm-text-2" aria-live="polite">{{ noteState }}</div>
        <q-btn flat dense no-caps label="All notes as Markdown" :disable="busy" @click="notesDraft" />
        <q-separator class="q-my-sm" />
        <q-btn dense flat no-caps icon="text_snippet" class="mm-accent-text" label="Recognise English text" :disable="busy" @click="scan" />
        <q-input v-model="text" type="textarea" label="Page text" :disable="busy" />
        <q-btn flat no-caps dense label="Open text as new draft" :disable="busy || !text.trim()" @click="draft(text)" />
        <div class="text-caption mm-text-2">Check recognition before use. Open edited text as a draft before changing pages. Notes are stored locally against the file contents.</div>
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef } from 'vue';
import { useQuasar } from 'quasar';
import { db } from '@/services/db';
import { useDocumentsStore } from '@/stores/documents';
import { collectNotes, savePageNote } from '@/services/pageNotes';
import type { openPdf } from '@/services/pdf';

const emit = defineEmits<{close:[]}>();
const docs = useDocumentsStore(), $q = useQuasar();
const canvas = ref<HTMLCanvasElement>(), file = shallowRef<File>();
const page = ref(1), total = ref(0), zoom = ref(1);
const ready = ref(false), busy = ref(false), error = ref(''), status = ref('');
const note = ref(''), noteState = ref(''), text = ref('');
let key = '', previous = '', alive = true;
let task: ReturnType<typeof openPdf> | undefined;
let saving = Promise.resolve();
onBeforeUnmount(() => { alive = false; void task?.destroy(); });
function queueSave() {
  const entry = { file:key, page:page.value, text:note.value };
  noteState.value = 'Saving…';
  saving = saving.then(async () => {
    await savePageNote(entry,previous);
    previous = entry.text.trim() ? entry.text : '';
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
    await draw(1);
  });
}
async function draw(number:number) {
  ready.value = false;
  page.value = number; zoom.value = 1;
  text.value = task ? await (await import('@/services/pdf')).pageText(await task.promise,number,canvas.value!) : '';
  previous = note.value = (await db.pageNotes.get([key,number]))?.text ?? '';
  noteState.value = previous ? 'Saved locally' : '';
  ready.value = true;
}
function show(n:number) {
  if (Number.isInteger(n) && n >= 1 && n <= total.value && n !== page.value) void run('Loading page',() => draw(n));
}
function scan() {
  void run('Loading English dictionary',async () => {
    const { recognise } = await import('@/services/ocr');
    if (!alive) return;
    const result = await recognise(canvas.value!,message => status.value = message);
    if (!result) throw new Error('No English text recognised.');
    text.value = result;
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
