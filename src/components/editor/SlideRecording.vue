<template>
  <q-btn
    v-if="supported"
    dense
    flat
    round
    :icon="active ? 'stop' : 'videocam'"
    :class="{ 'text-negative': active }"
    :aria-label="active ? 'Save recording' : 'Record slides'"
    @click="active ? stop() : start()"
  >
    <q-tooltip>{{ active ? 'Stop and save' : 'Record slides without audio or notes' }}</q-tooltip>
  </q-btn>
  <div v-if="active" :data-ready="ready" ref="stage" aria-hidden="true" class="record-stage">
    <SlidePage :slide="slide" />
  </div>
</template>
<script setup lang="ts">
import { onBeforeUnmount, ref, watch, nextTick } from 'vue';
import { Notify } from 'quasar';
import { download } from '@/services/browser';
import type { Slide } from '@/services/slides';
import SlidePage from './SlidePage.vue';
const props = defineProps<{ slide: Slide; motion: string }>();
const supported =
  typeof MediaRecorder !== 'undefined' &&
  MediaRecorder.isTypeSupported('video/webm') &&
  !!HTMLCanvasElement.prototype.captureStream;
const ready = ref(false);
const stage = ref<HTMLElement>(),
  active = ref(false);
let recording: MediaRecorder | undefined,
  timer: number | undefined,
  revision = 0;
const canvas = document.createElement('canvas');
canvas.width = 1280;
canvas.height = 720;
let frame: HTMLCanvasElement | undefined,
  previous: HTMLCanvasElement | undefined,
  since = 0;
function draw() {
  const ctx = canvas.getContext('2d');
  if (!ctx || !frame) return;
  const elapsed = performance.now() - since;
  const t = previous && props.motion !== 'None' ? Math.min(1, elapsed / 350) : 1;
  if (t < 1 && previous) ctx.drawImage(previous, 0, 0);
  ctx.globalAlpha = t;
  ctx.drawImage(frame, 0, props.motion === 'Rise' ? 28 * (1 - t) : 0);
  ctx.globalAlpha = 1;
}
async function capture() {
  const id = ++revision;
  try {
    await nextTick();
    const node = stage.value?.firstElementChild as HTMLElement | undefined;
    if (!node) return;
    const { toCanvas } = await import('html-to-image');
    const image = await toCanvas(node, {
      pixelRatio: 1,
      width: 1280,
      height: 720,
      skipFonts: true,
      style: { width: '1280px', height: '720px' },
    });
    if (id !== revision || !active.value) return;
    previous = frame;
    frame = image;
    since = performance.now();
    draw();
    if (recording?.state === 'inactive') recording.start(1000);
  } catch {
    if (id === revision) fail();
  }
}
function fail() {
  stop();
  Notify.create({ type: 'warning', message: 'Could not record the slide. Check browser support.' });
}
function start() {
  try {
    const parts: Blob[] = [];
    const writer = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' });
    recording = writer;
    writer.ondataavailable = (e) => {
      if (e.data.size) {
        parts.push(e.data);
        if (recording === writer) ready.value = true;
      }
    };
    writer.onstop = async () => {
      if (parts.length) download('slides.webm', new Uint8Array(await new Blob(parts).arrayBuffer()));
    };
    writer.onerror = fail;
    active.value = true;
    timer = window.setInterval(draw, 50);
    void capture();
  } catch {
    fail();
  }
}
function stop() {
  active.value = false;
  ready.value = false;
  revision++;
  window.clearInterval(timer);
  if (recording && recording.state !== 'inactive') recording.stop();
  recording?.stream.getTracks().forEach((track) => track.stop());
  recording = frame = previous = undefined;
}
watch(
  () => props.slide,
  () => {
    if (active.value) void capture();
  },
);
onBeforeUnmount(stop);
</script>
<style scoped>
.record-stage {
  position: fixed;
  width: 1280px;
  height: 720px;
  left: -2000px;
  top: 0;
  container-type: size;
  pointer-events: none;
}
</style>
