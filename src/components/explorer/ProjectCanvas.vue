<template>
  <div class="row items-center q-gutter-sm">
    <q-select
      class="col"
      dense
      use-input
      hide-selected
      fill-input
      input-debounce="100"
      :label="$t('Add a document')"
      :model-value="null"
      :options="options"
      option-label="name"
      @filter="search"
      @update:model-value="add"
    />
    <q-btn dense flat no-caps icon="image" :label="$t('Image')" @click="picker?.click()" />
    <input hidden type="file" accept="image/png,image/jpeg,image/webp" ref="picker" @change="image" />
    <q-btn dense flat no-caps :label="$t('Connect')" icon="link" :disable="!selected" @click="from = selected" />
    <q-btn dense flat round :aria-label="$t('Remove from canvas')" icon="delete" :disable="!selected" @click="remove" />
  </div>
  <div class="row items-center q-gutter-xs">
    <q-btn flat round dense icon="gesture" :aria-label="$t('Freehand drawing')" :aria-pressed="drawing" :class="{'mm-accent-text':drawing}" @click="drawing=!drawing" />
    <q-btn flat round dense icon="undo" :aria-label="$t('Undo stroke')" :disable="!strokes.length" @click="strokes.pop();save()" />
    <q-btn flat dense round icon="rectangle" :aria-label="$t('Add box')" @click="shape('Box')" />
    <q-btn flat dense round icon="circle" :aria-label="$t('Add oval')" @click="shape('Oval')" />
    <q-btn flat round dense icon="zoom_out" :aria-label="$t('Zoom out canvas')" :disable="zoom<=.25" @click="zoom-=.25" />
    <q-btn flat dense no-caps :label="Math.round(zoom*100)+'%'" :aria-label="$t('Reset canvas zoom')" @click="zoom=1" />
    <q-btn flat round dense icon="zoom_in" :aria-label="$t('Zoom in canvas')" :disable="zoom>=2" @click="zoom+=.25" />
    <q-select dense label="Visible layer" :options="['All',...new Set(cards.map(c=>String(c.layer??0)))]" v-model="layer"/>
    <q-input v-if="active" dense type="number" min="0" max="99" style="width:78px" label="Layer" :model-value="active.layer??0" @change="changeLayer"/>
    <q-input v-if="active" dense class="col" maxlength="60" :label="$t('Group')" :model-value="active.group ?? ''" @update:model-value="setGroup" />
    <q-btn flat dense round icon="download" :aria-label="$t('Export canvas')" @click="download('layout.canvas.json',exportCanvas({cards,edges,strokes}))" />
    <q-btn flat dense round icon="upload" :aria-label="$t('Import canvas')" @click="layoutPicker?.click()" />
    <input ref="layoutPicker" hidden type="file" accept=".canvas.json,application/json" @change="loadLayout" />
  </div>
  <div class="text-caption mm-text-2">
    <q-input v-if="active?.shape" dense maxlength="80" :label="$t('Shape text')" v-model="active.name" @update:model-value="save" />
    <q-input v-if="from" dense :label="$t('Connector label')" maxlength="80" v-model="edgeLabel" />
    {{ drawing?'Draw on empty space.':'Drag empty space to pan.' }} Cards sharing a group move together.
    {{ from ? 'Choose a second card to toggle a connection.' : 'Local layout saved under this collection name.' }}
  </div>
  <div role="alert" class="text-negative">{{ error }}</div>
  <div class="scroll" style="height: 42vh" ref="viewport">
    <div :style="{width:2400*zoom+'px',height:1600*zoom+'px',overflow:'hidden'}">
    <div class="relative-position" style="width:2400px;height:1600px;transform-origin:top left" :style="{transform:'scale('+zoom+')'}">
      <svg width="2400" height="1600" class="absolute-top-left" aria-hidden="true" style="cursor:grab;touch-action:none" @pointerdown="panStart" @pointermove="panMove" @pointerup="endPan" @pointercancel="endPan">
        <polyline v-for="(line,i) in strokes" :key="i" :points="line" stroke="currentColor" stroke-width="3" fill="none" stroke-linejoin="round" />
        <polyline v-if="stroke" :points="stroke" stroke="currentColor" stroke-width="3" fill="none" />
        <line
          v-for="[a, b] in lines"
          :key="a.id + b.id"
          :x1="a.x + 90"
          :y1="a.y + 55"
          :x2="b.x + 90"
          :y2="b.y + 55"
          stroke="currentColor"
          opacity=".45"
        />
        <text v-for="[a,b,label] in lines" :key="'text'+a.id+b.id" text-anchor="middle" :x="(a.x+b.x)/2+90" :y="(a.y+b.y)/2+47" fill="currentColor">{{label}}</text>
      </svg>
      <q-card
        v-for="c in cards" v-show="visible(c)"
        :key="c.id"
        flat
        bordered
        class="absolute q-pa-sm"
        :class="{ 'mm-active': selected === c.id }"
        :style="{ zIndex:1+(c.layer??0),left: c.x + 'px', top: c.y + 'px', width: '180px', height: '110px',borderRadius:c.shape==='Oval'?'50%':undefined,textAlign:c.shape?'center':undefined }"
      >
        <q-btn
          flat
          dense
          no-caps
          class="full-width"
          align="left"
          icon="drag_indicator"
          style="touch-action: none; cursor: move"
          :aria-label="'Move ' + c.name"
          @pointerdown="start($event, c)"
          @pointermove="move($event, c)"
          @pointerup="finish"
          @pointercancel="finish"
          @focus="select(c)"
          @click="select(c)"
          @keydown="key($event, c)"
        >
          <span class="ellipsis" style="max-width: 120px">{{ c.name }}</span>
        </q-btn>
        <div v-if="docs.has(c.id)" class="text-caption ellipsis" :title="docs.get(c.id)!.content.slice(0,500)">{{docs.get(c.id)!.content.slice(0,120)}}</div>
        <img v-if="c.image" :src="c.image" alt="" style="height: 52px; max-width: 100%" />
        <q-btn
          v-else-if="docs.has(c.id)"
          dense
          flat
          no-caps
          class="mm-accent-text"
          :label="$t('Open')"
          @click="emit('open', docs.get(c.id)!)"
        />
        <span v-else-if="!c.shape" class="text-caption">Outside current results</span>
        <div v-if="c.group" class="ellipsis text-caption mm-text-2 absolute-bottom-right q-px-sm" style="max-width:90%">{{c.group}}</div>
      </q-card>
    </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { LocalStorage } from 'quasar';
import type { Page } from '@/services/knowledge';
import {download} from '@/services/browser';
import {Dialog} from 'quasar';
import {importCanvas,exportCanvas,type Card,type Board} from '@/services/canvasLayout';
const zoom=ref(1),viewport=ref<HTMLElement>(),layoutPicker=ref<HTMLInputElement>();
const layer=ref('All');
function visible(c:Card){return layer.value==='All'||String(c.layer??0)===layer.value}
function changeLayer(n:string|number){if(active.value){active.value.layer=Math.min(99,Math.max(0,Math.floor(Number(n)||0)));layer.value='All';save()}}
const active=computed(()=>cards.value.find(c=>c.id===selected.value));
function setGroup(name:string|number|null){if(active.value){active.value.group=String(name??'');save();}}
const strokes=ref<string[]>([]),stroke=ref(''),drawing=ref(false),edgeLabel=ref('');
function shape(kind:'Box'|'Oval'){
 const id=crypto.randomUUID();add({id,name:kind,shape:kind});selected.value=id;
}
function point(e:PointerEvent){
 const r=(e.currentTarget as SVGElement).getBoundingClientRect();
 return Math.max(0,Math.min(2400,Math.round((e.clientX-r.left)/zoom.value)))+','+Math.max(0,Math.min(1600,Math.round((e.clientY-r.top)/zoom.value)));
}
function endPan(){
 pan=undefined;
 if(stroke.value){strokes.value.push(stroke.value);stroke.value='';save();}
}
let pan:{x:number;y:number}|undefined;
function panStart(e:PointerEvent){
  if(!viewport.value)return;
  (e.currentTarget as SVGElement).setPointerCapture(e.pointerId);
  if(drawing.value){
    if(strokes.value.length<300)stroke.value=point(e);
    else error.value='This layout has 300 strokes.';
    return;
  }
  pan={x:e.clientX+viewport.value.scrollLeft,y:e.clientY+viewport.value.scrollTop};
}
function panMove(e:PointerEvent){
  if(stroke.value&&stroke.value.length<29980)stroke.value+=' '+point(e);
  if(pan && viewport.value)viewport.value.scrollTo(pan.x-e.clientX,pan.y-e.clientY);
}
async function loadLayout(){
  const file=layoutPicker.value?.files?.[0],scope=props.storage;
  if(!file || !layoutPicker.value)return;
  layoutPicker.value.value='';
  try {
    if(file.size>5000000)throw Error('Canvas exceeds 5 MB.');
    const data=importCanvas(await file.text(),props.pages);
    Dialog.create({message:'Replace this layout with '+data.cards.length+' cards? Only unique document names will reconnect.',cancel:true}).onOk(()=>{
      if(scope!==props.storage)return;
      strokes.value=data.strokes??[];cards.value=data.cards;edges.value=data.edges;selected.value=from.value='';save();
    });
  }catch(e){error.value=String(e);}
}
const props = defineProps<{ pages: Page[]; storage: string }>();
const emit = defineEmits<{ open: [page: Page] }>();
const picker = ref<HTMLInputElement>();
const cards = ref<Card[]>([]),
  edges = ref<Board['edges']>([]);
const selected = ref(''),
  from = ref(''),
  error = ref(''),
  query = ref('');
const docs = computed(() => new Map(props.pages.map((p) => [p.id, p])));
const options = computed(() =>
  props.pages.filter((p) => p.name.toLowerCase().includes(query.value.toLowerCase())).slice(0, 60),
);
function search(s: string, update: (fn: () => void) => void) {
  update(() => (query.value = s));
}
watch(
  () => props.storage,
  (key) => {
    layer.value="All";
    const data = LocalStorage.getItem<Board>(key);
    strokes.value=data?.strokes??[];stroke.value=edgeLabel.value='';drawing.value=false;
    cards.value = data?.cards ?? [];
    edges.value = data?.edges ?? [];
    selected.value = from.value = error.value = '';
  },
  { immediate: true },
);
const lines = computed(() => {
  const rows: [Card, Card,string][] = [];
  for (const a of cards.value)
    for (const b of cards.value) {
      if (a.id >= b.id||!visible(a)||!visible(b)) continue;
      const p = docs.value.get(a.id),
        q = docs.value.get(b.id);
      const edge=edges.value.find(([x,y])=>x===a.id&&y===b.id||x===b.id&&y===a.id);
      if (edge ||
        (p && q && (p.names.some((n) => q.links.includes(n)) || q.names.some((n) => p.links.includes(n))))
      )
        rows.push([a,b,edge?.[2]??'']);
    }
  return rows;
});
function save() {
  try {
    LocalStorage.set(props.storage, { cards: cards.value, edges: edges.value,strokes:strokes.value });
    error.value = '';
  } catch {
    error.value = 'Layout not saved. Local storage is full.';
  }
}
function select(c: Card) {
  if (from.value && from.value !== c.id) {
    const i = edges.value.findIndex(([a,b])=>a===from.value&&b===c.id||b===from.value&&a===c.id);
    if (i < 0) edges.value.push([from.value,c.id,edgeLabel.value]);
    else if(edgeLabel.value)edges.value[i]![2]=edgeLabel.value;
    else edges.value.splice(i, 1);
    from.value = edgeLabel.value='';
    save();
  }
  selected.value = c.id;
}
function add(p: Pick<Card, 'id' | 'name' | 'image' | 'shape'>) {
  const n = cards.value.length;
  if (cards.value.some((c) => c.id === p.id)) return;
  if (n >= 120) {
    error.value = 'Use another collection for more than 120 cards.';
    return;
  }
  cards.value.push({
    id: p.id,
    name: p.name,
    ...(p.shape?{shape:p.shape}:{}),
    ...(p.image ? { image: p.image } : {}),
    x: 10 + (n % 4) * 195,
    y: 10 + (Math.floor(n / 4) % 12) * 125,
  });
  save();
}
function remove() {
  cards.value = cards.value.filter((c) => c.id !== selected.value);
  edges.value = edges.value.filter(([a,b])=>a!==selected.value&&b!==selected.value);
  selected.value = from.value = '';
  save();
}
async function image() {
  const f = picker.value?.files?.[0],
    scope = props.storage;
  if (!f || !picker.value) return;
  picker.value.value = '';
  try {
    if (f.size > 10000000 || !/^image\/(png|jpeg|webp)$/.test(f.type)) throw Error();
    const img = await createImageBitmap(f);
    const canvas = document.createElement('canvas');
    const ratio = Math.min(1, 256 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, img.width * ratio);
    canvas.height = Math.max(1, img.height * ratio);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    img.close();
    if (scope === props.storage)
      add({ name: f.name, id: crypto.randomUUID(), image: canvas.toDataURL('image/webp', 0.8) });
  } catch {
    error.value = 'Choose a PNG, JPEG or WebP under 10 MB.';
  }
}
let drag: { id: string; dx: number; dy: number } | undefined;
function start(e: PointerEvent, c: Card) {
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  drag = { id: c.id, dx: e.clientX/zoom.value - c.x, dy: e.clientY/zoom.value - c.y };
  select(c);
}
function place(c: Card, x: number, y: number) {
  const members=c.group ? cards.value.filter(a=>a.group===c.group) : [c];
  const dx=Math.max(...members.map(a=>-a.x),Math.min(x-c.x,...members.map(a=>2220-a.x)));
  const dy=Math.max(...members.map(a=>-a.y),Math.min(y-c.y,...members.map(a=>1490-a.y)));
  for(const a of members){a.x+=dx;a.y+=dy;}
}
function move(e: PointerEvent, c: Card) {
  if (drag?.id === c.id) place(c, e.clientX/zoom.value - drag.dx, e.clientY/zoom.value - drag.dy);
}
function finish() {
  if (drag) save();
  drag = undefined;
}
function key(e: KeyboardEvent, c: Card) {
  if (!e.key.startsWith('Arrow')) return;
  e.preventDefault();
  place(
    c,
    c.x + (e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0),
    c.y + (e.key === 'ArrowDown' ? 10 : e.key === 'ArrowUp' ? -10 : 0),
  );
  save();
}
</script>
