<template>
  <EditorPopup v-model="open" :label="$t('Capture and share')" target=".mm-winbar__actions" maximized @hide="cleanup">
    <q-card class="column no-wrap" style="width: min(96vw, 620px); max-height: 90vh">
      <q-toolbar
        ><q-toolbar-title>{{ $t('Capture and share') }}</q-toolbar-title
        ><q-btn flat round dense icon="close" :aria-label="$t('Close capture')" v-close-popup
      /></q-toolbar>
      <q-tabs v-model="tab" dense no-caps align="left">
        <q-tab v-for="t in ['Voice', 'Handwriting', 'Local transfer']" :key="t" :name="t" :label="$t(t)" />
      </q-tabs>
      <div class="col scroll q-pa-md">
        <PeerTransfer v-if="tab === 'Local transfer'" />
        <template v-else>
          <template v-if="tab === 'Voice'">
            <div class="text-caption">
              {{
                $t(
                  'Dictation runs on this device using Whisper Tiny. The first download comes from Hugging Face. Record up to five minutes at a time.',
                )
              }}
            </div>
            <q-btn
              flat
              dense
              no-caps
              icon="download"
              :label="$t('Download dictation model')"
              @click="prepare"
              :disable="busy || recording"
            />
            <q-btn
              v-if="!recording"
              flat
              dense
              no-caps
              icon="mic"
              :label="$t('Dictate')"
              :disable="!ready || busy"
              @click="record"
            />
            <q-btn v-else flat dense no-caps icon="stop" :label="$t('Stop and transcribe')" @click="recorder?.stop()" />
            <q-file
              dense
              :model-value="null"
              :label="$t('Transcribe local audio')"
              accept="audio/*"
              :disable="!ready || busy || recording"
              @update:model-value="audio"
            />
            <q-btn v-if="busy" dense flat no-caps :label="$t('Cancel')" @click="controller?.abort()" />
            <q-separator class="q-my-md" />
            <q-select dense :label="$t('Offline reading voice')" :options="voices.map((v) => v.name)" v-model="voice" />
            <q-btn
              flat
              dense
              no-caps
              icon="volume_up"
              :label="$t('Read aloud')"
              @click="read"
              :disable="!voice || !text"
            />
            <q-btn flat dense no-caps :label="$t('Stop reading')" @click="stopReading" />
            <q-btn
              flat
              dense
              no-caps
              :label="$t('Load draft')"
              :disable="!docs.active"
              @click="text = docs.active!.content"
            />
            <q-input v-model="text" dense type="textarea" rows="6" :label="$t('Transcript or reading text')" />
          </template>
          <template v-else>
            <canvas
              ref="paper"
              width="1400"
              height="800"
              :aria-label="$t('Handwriting area')"
              style="width: 100%; touch-action: none; background: white; border: 1px solid var(--hd-c-border)"
              @pointerdown="begin"
              @pointermove="draw"
              @pointerup="end"
              @pointercancel="end"
            />
            <q-btn
              dense
              flat
              no-caps
              :label="$t('Undo stroke')"
              @click="
                strokes.pop();
                paint();
              "
            />
            <q-btn dense flat no-caps :label="$t('Download PNG')" @click="png" />
          </template>
          <q-btn
            dense
            flat
            no-caps
            icon="sticky_note_2"
            :label="$t('Save as quick note')"
            :disable="!contentAvailable"
            @click="note"
          />
          <q-btn dense flat no-caps icon="add" :label="$t('New draft')" :disable="!contentAvailable" @click="draft" />
          <div role="status" class="text-caption">{{ status }}</div>
        </template>
      </div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, shallowRef } from 'vue';
import { useDocumentsStore } from '@/stores/documents';
import { writeNote } from '@/services/notes';
import { deviceJob } from '@/services/agents/additional';
import EditorPopup from './EditorPopup.vue';
import PeerTransfer from './PeerTransfer.vue';
import { download } from '@/services/browser';
const open = defineModel<boolean>({ required: true }),
  docs = useDocumentsStore();
const model = 'onnx-community/whisper-tiny',
  key = 'mm.ready.' + model;
const ready = ref(!!localStorage.getItem(key)),
  tab = ref('Voice'),
  busy = ref(false),
  status = ref(''),
  text = ref(''),
  recording = ref(false);
let controller: AbortController | undefined,
  recorder: MediaRecorder | undefined,
  timer: number | undefined,
  epoch = 0;
const voices = shallowRef<SpeechSynthesisVoice[]>([]),
  voice = ref('');
function list() {
  voices.value = window.speechSynthesis?.getVoices().filter((v) => v.localService) ?? [];
  voice.value = voices.value[0]?.name ?? '';
}
function stopReading() {
  window.speechSynthesis?.cancel();
}
function read() {
  const selected = voices.value.find((v) => v.name === voice.value);
  if (!selected) return;
  stopReading();
  for (const piece of text.value.match(/[\s\S]{1,1600}(?:\s+|$)|[\s\S]{1,1600}/g) ?? []) {
    const speech = new SpeechSynthesisUtterance(piece);
    speech.voice = selected;
    speech.lang = selected.lang;
    window.speechSynthesis.speak(speech);
  }
}
async function prepare() {
  busy.value = true;
  controller = new AbortController();
  try {
    await deviceJob(model, undefined, controller.signal, (s) => (status.value = s));
    localStorage.setItem(key, 'ready');
    ready.value = true;
    status.value = 'Ready';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function audio(file: Blob | null) {
  if (!file) return;
  busy.value = true;
  status.value = 'Transcribing';
  controller = new AbortController();
  const c = controller;
  try {
    if (file.size > 32 * 1024 * 1024) throw Error('Choose audio up to 32 MiB.');
    const ctx = new OfflineAudioContext(1, 1, 16000);
    const samples = await ctx.decodeAudioData(await file.arrayBuffer());
    if (samples.duration > 302) throw Error('Choose up to five minutes of audio.');
    const mono = samples.getChannelData(0);
    const result = await deviceJob(model, mono, c.signal);
    text.value = (text.value + ' ' + result).trim();
    status.value = 'Transcript ready';
  } catch (e) {
    ready.value = !!localStorage.getItem(key);
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function record() {
  const current = ++epoch;
  let stream: MediaStream | undefined;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current !== epoch) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const rec = (recorder = new MediaRecorder(stream));
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      rec.stream.getTracks().forEach((t) => t.stop());
      if (current === epoch) {
        clearTimeout(timer);
        recording.value = false;
        void audio(new Blob(chunks, { type: rec.mimeType }));
      }
    };
    rec.start();
    recording.value = true;
    status.value = 'Recording';
    timer = window.setTimeout(() => {
      if (rec.state !== 'inactive') rec.stop();
    }, 300000);
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    status.value = String(e);
  }
}
type Point = [number, number];
const paper = ref<HTMLCanvasElement>(),
  strokes = ref<Point[][]>([]);
let active = false;
function point(e: PointerEvent): Point {
  const box = paper.value!.getBoundingClientRect();
  return [((e.clientX - box.left) * 1400) / box.width, ((e.clientY - box.top) * 800) / box.height];
}
function begin(e: PointerEvent) {
  if (!e.isPrimary) return;
  paper.value!.setPointerCapture(e.pointerId);
  active = true;
  strokes.value.push([point(e)]);
  draw(e);
}
function draw(e: PointerEvent) {
  if (!e.isPrimary || !active) return;
  const row = strokes.value.at(-1)!;
  row.push(point(e));
  line(row.slice(-2));
}
function line(row: Point[]) {
  const ctx = paper.value!.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#202124';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(...row[0]!);
  for (const p of row) ctx.lineTo(...p);
  ctx.stroke();
}
function end() {
  active = false;
}
function paint() {
  const ctx = paper.value?.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1400, 800);
  strokes.value.forEach(line);
}
function png() {
  paper.value?.toBlob(async (b) => {
    if (b) download('note.png', new Uint8Array(await b.arrayBuffer()));
  });
}
const contentAvailable = computed(() => (tab.value === 'Voice' ? !!text.value.trim() : !!strokes.value.length));
const content = () => (tab.value === 'Voice' ? text.value : '![Handwriting](' + paper.value!.toDataURL() + ')');
async function note() {
  try {
    await writeNote(null, { id: crypto.randomUUID(), content: content(), pinned: false, updatedAt: Date.now() });
    status.value = 'Quick note saved';
  } catch (e) {
    status.value = String(e);
  }
}
function draft() {
  const body = content();
  docs.newUntitled();
  docs.update(docs.activeId!, body);
  open.value = false;
}
function cleanup() {
  epoch++;
  clearTimeout(timer);
  controller?.abort();
  stopReading();
  end();
  if (recorder?.state === 'recording') recorder.stop();
  recorder?.stream.getTracks().forEach((t) => t.stop());
  recording.value = false;
  window.speechSynthesis?.removeEventListener('voiceschanged', list);
}
watch([open, tab], async () => {
  cleanup();
  if (open.value) {
    list();
    window.speechSynthesis?.addEventListener('voiceschanged', list);
    await nextTick();
    paint();
  }
});
watch(paper, paint);
onBeforeUnmount(cleanup);
</script>
