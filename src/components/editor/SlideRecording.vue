<template>
  <q-btn
    :loading="asking"
    v-if="supported"
    dense
    flat
    round
    :icon="active ? 'stop' : 'videocam'"
    :class="{ 'text-negative': active }"
    :aria-label="$t(active ? 'Save recording' : narrate ? 'Record with microphone' : 'Record slides')"
    @click="active ? stop() : start()"
  >
    <q-tooltip>{{ active ? 'Stop and save' : narrate ? 'Record slides with microphone audio' : hasAudio?'Record slides with embedded audio':'Record slides without audio or notes' }}</q-tooltip>
  </q-btn>
  <div v-if="active" :data-ready="ready" ref="stage" aria-hidden="true" class="record-stage">
    <SlidePage :slide="slide" />
  </div>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { onBeforeUnmount, ref, watch, nextTick } from 'vue';
import { Notify } from 'quasar';
import { download } from '@/services/browser';
import type { Slide } from '@/services/slides';
import SlidePage from './SlidePage.vue';
const props = defineProps<{ slide: Slide; motion: string; narrate:boolean;hasAudio:boolean;preview:HTMLElement|undefined }>();
const emit=defineEmits<{mixing:[state:boolean]}>();
let mixer:AudioContext|undefined,bus:MediaStreamAudioDestinationNode|undefined,mic:MediaStream|undefined;
let source:AudioBufferSourceNode|undefined;
let generation=0;
async function soundtrack(){
  const current=++generation;
  source?.stop();source=undefined;
  const audio=props.slide.playback?.audio;
  if(!mixer||!bus||!audio)return;
  try{
    const samples=Uint8Array.from(atob(audio.slice(audio.indexOf(',')+1)),c=>c.charCodeAt(0));
    const buffer=await mixer.decodeAudioData(samples.buffer);
    if(current!==generation||!mixer||!bus)return;
    source=mixer.createBufferSource();
    source.buffer=buffer;
    source.connect(bus);source.connect(mixer.destination);source.start();
  }catch{Notify.create({type:'warning',message:translateNotice('Could not decode the embedded audio.')});}
}
const supported =
  typeof MediaRecorder !== 'undefined' &&
  MediaRecorder.isTypeSupported('video/webm') &&
  !!HTMLCanvasElement.prototype.captureStream;
const asking=ref(false);
let disposed=false;
let layers:{x:number;y:number;w:number;h:number;delay:number;motion:string}[]=[];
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
let background='#fff';
let clip:HTMLVideoElement|undefined;
let clipBox:HTMLVideoElement|undefined;
let audioTap:MediaStream|undefined;
let audioNode:MediaStreamAudioSourceNode|undefined;
function clearClip(){
  clip?.removeEventListener('playing',connectSound);
  audioNode?.disconnect();
  audioTap?.getTracks().forEach(track=>track.stop());
  audioNode=audioTap=clip=clipBox=undefined;
}
function connectSound(){
  if(!clip||!bus||!mixer||audioNode)return;
  const media=clip as HTMLVideoElement & {captureStream?:()=>MediaStream};
  if(!media.captureStream)return;
  try{
    audioTap??=media.captureStream();
    if(!audioTap.getAudioTracks().length)return;
    audioNode=mixer.createMediaStreamSource(audioTap);
    audioNode.connect(bus);
  }catch{Notify.create({type:'warning',message:'Recording video without its soundtrack.'});}
}
function draw() {
  const ctx = canvas.getContext('2d');
  if (!ctx || !frame) return;
  const elapsed = performance.now() - since;
  const t = previous && props.motion !== 'None' ? Math.min(1, elapsed / 350) : 1;
  if (t < 1 && previous) ctx.drawImage(previous, 0, 0);
  ctx.globalAlpha = t;
  if(layers.length && elapsed<layers[layers.length-1]!.delay+320){
    ctx.fillStyle=background;
    ctx.fillRect(0,0,1280,720);
    for(const l of layers){
      const opacity=l.motion==='None'?1:Math.min(1,Math.max(0,(elapsed-l.delay)/320));
      ctx.globalAlpha=t*opacity;
      ctx.drawImage(frame,l.x,l.y,l.w,l.h,l.x,l.y+(l.motion==='Rise'?(1-opacity)*22:0),l.w,l.h);
    }
  }else ctx.drawImage(frame, 0, props.motion === 'Rise' ? 28 * (1 - t) : 0);
  if(clip && clipBox && stage.value && clip.readyState>=2 && clip.videoWidth && clip.videoHeight){
    const box=clipBox.getBoundingClientRect(),origin=stage.value.getBoundingClientRect();
    const scale=Math.min(box.width/clip.videoWidth,box.height/clip.videoHeight);
    const w=clip.videoWidth*scale,h=clip.videoHeight*scale;
    ctx.globalAlpha=t;
    if(w && h)ctx.drawImage(clip,box.left-origin.left+(box.width-w)/2,box.top-origin.top+(box.height-h)/2,w,h);
  }
  ctx.globalAlpha = 1;
}
async function capture() {
  clearClip();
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
    clipBox=node.querySelector('video')??undefined;
    clip=props.preview?.querySelector('video')??undefined;
    if(clip){
      clip.addEventListener('playing',connectSound);
      if(!clip.paused)connectSound();
    }
    const bounds=node.getBoundingClientRect();
    background=getComputedStyle(node).backgroundColor;
    layers=Array.from(node.querySelectorAll('h1,.deck-body,.deck-art img'),(part,i)=>{
      const rect=part.getBoundingClientRect();
      return {motion:part.getAttribute('data-motion')??'None',x:rect.x-bounds.x,y:rect.y-bounds.y,w:rect.width,h:rect.height,delay:i*220};
    }).filter(r=>r.w>0 && r.h>0);
    if(layers.every(layer=>layer.motion==='None'))layers=[];
    previous = frame;
    frame = image;
    since = performance.now();
    draw();
    if (recording?.state === 'inactive') recording.start(1000);
    if(mixer)void soundtrack();
  } catch {
    if (id === revision) fail();
  }
}
function fail() {
  stop();
  Notify.create({ type: 'warning', message: translateNotice('Could not record the slide. Check browser support.') });
}
async function start() {
  if(asking.value || active.value)return;
  let stream:MediaStream|undefined;
  try {
    if(props.narrate){
      asking.value=true;
      stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
      if(disposed){stream.getTracks().forEach(t=>t.stop());return;}
    }
    stream ??=new MediaStream();
    if(props.hasAudio){
      mixer=new AudioContext();
      await mixer.resume();
      if(disposed){stream.getTracks().forEach(t=>t.stop());stop();return;}
      bus=mixer.createMediaStreamDestination();
      // Keep audio timestamps moving between clips, including slides with no audio.
      const silence=mixer.createConstantSource();
      silence.offset.value=0;
      silence.connect(bus);
      silence.start();
      if(props.narrate){mic=stream;mixer.createMediaStreamSource(mic).connect(bus);}
      stream=bus.stream;
      emit('mixing',true);
    }
    const video=canvas.captureStream(20);
    video.getVideoTracks().forEach(track=>stream!.addTrack(track));
    const parts: Blob[] = [];
    const writer = new MediaRecorder(stream, { mimeType: 'video/webm' });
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
    stream?.getTracks().forEach(t=>t.stop());
    fail();
  }finally{asking.value=false;}
}
function stop() {
  clearClip();
  active.value = false;
  ready.value = false;
  revision++;
  window.clearInterval(timer);
  if (recording && recording.state !== 'inactive') recording.stop();
  recording?.stream.getTracks().forEach((track) => track.stop());
  generation++;
  source?.stop();source=undefined;
  mic?.getTracks().forEach(t=>t.stop());mic=undefined;
  if(mixer){void mixer.close();mixer=undefined;bus=undefined;emit('mixing',false);}
  recording = frame = previous = undefined;
}
watch(
  () => props.slide,
  () => {
    if (active.value) void capture();
  },
);
onBeforeUnmount(()=>{disposed=true;stop();});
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
