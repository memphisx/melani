<template>
  <q-dialog v-model="opened" maximized @before-show="reset">
    <q-card v-if="docs.active" class="column no-wrap">
      <q-toolbar class="q-px-sm deck-toolbar deck-header">
        <q-toolbar-title class="text-subtitle1 ellipsis" :title="docs.active.name">{{ docs.active.name }}</q-toolbar-title>
        <q-btn v-if="!presenting && deck.breaks.length" flat dense no-caps :icon="hdIcon('split')"
          class="deck-split" :aria-label="$t('Split by heading')" :label="small ? 'Split' : 'Split by heading'" @click="reviewSplit" />
        <EditorPopup v-model="splitting" target=".deck-split" :label="$t('Split by heading')">
          <q-card v-if="proposal" style="width: 380px; max-width: 95vw">
            <q-card-section>
              <div class="text-h6">{{ $t('Split by heading') }}</div>
              <div class="text-caption q-mb-md">Create a separate Markdown deck. The original stays open and unchanged.</div>
              <q-select v-if="levels.length > 1" v-model="depth" outlined dense emit-value map-options
                :label="$t('Start slides at')" :options="levels" />
              <div class="text-subtitle2 q-mt-sm" aria-live="polite">{{ proposal.slides.length }} slides</div>
              <ol class="scroll q-my-sm q-pl-lg" style="max-height: 34vh">
                <li v-for="(item, i) in proposal.slides" :key="i" class="q-py-xs">
                  <div class="ellipsis">{{ item.title || item.text.split('\n', 1)[0] || 'Untitled slide' }}</div>
                </li>
              </ol>
              <div v-if="proposal.slides.some(s => s.notes)" class="text-caption">
                Speaker notes follow the last section before each existing slide break.
              </div>
            </q-card-section>
            <q-card-actions align="right">
              <q-btn flat :label="$t('Cancel')" @click="splitting = false" />
              <q-btn color="primary" :label="$t('Create deck copy')" @click="createCopy" />
            </q-card-actions>
          </q-card>
        </EditorPopup>
        <template v-if="!presenting">
          <q-btn flat dense round icon="save" :aria-label="$t('Save deck')" @click="docs.save()"><q-tooltip>Save Markdown</q-tooltip></q-btn>
          <q-btn flat dense round icon="add" :aria-label="$t('Add slide')" @click="add()"><q-tooltip>{{ $t('Add slide') }}</q-tooltip></q-btn>
          <input ref="picker" hidden type="file" accept="image/png,image/jpeg,image/gif" @change="insertImage" />
          <q-btn flat dense round icon="add_photo_alternate" :aria-label="$t('Insert slide image')" @click="picker?.click()"><q-tooltip>{{ $t('Insert slide image') }}</q-tooltip></q-btn>
          <q-btn flat dense round icon="ios_share" :aria-label="$t('Export slides')">
            <q-menu class="mm-overlay-menu deck-export" anchor="bottom right" self="top right" @before-show="includeNotes = false">
              <q-list style="width: min(310px, calc(100vw - 24px)); max-width: 100%">
                <q-item>
                  <q-item-section>
                    <q-checkbox v-model="includeNotes" :label="$t('Include speaker notes')" />
                  </q-item-section>
                </q-item>
                <q-item clickable v-close-popup @click="emit('export', 'pptx', includeNotes)">
                  <q-item-section>
                    <q-item-label>PowerPoint (.pptx)</q-item-label>
                    <q-item-label caption aria-live="polite">{{ includeNotes ? 'Slides and speaker notes' : 'Slides only' }}</q-item-label>
                  </q-item-section>
                </q-item>
                <q-separator />
                <q-item clickable v-close-popup @click="emit('export', 'slidesPdf', false)">
                  <q-item-section>{{ browserMode ? 'Print slides / Save as PDF…' : 'Slide PDF (.pdf)' }}</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
          <q-btn flat no-caps dense icon="slideshow" :aria-label="$t('Present')" :label="small ? undefined : 'Present'" @click="presenting = true" />
        </template>
        <template v-else>
          <q-btn dense flat no-caps icon="timer" :label="time" :aria-label="$t('Presentation timer')" class="deck-clock">
            <q-menu class="mm-overlay-menu">
              <q-list>
                <q-item clickable v-close-popup @click="pause"><q-item-section>{{ paused ? 'Resume timer' : 'Pause timer' }}</q-item-section></q-item>
                <q-item clickable v-close-popup @click="restart"><q-item-section>Restart timer</q-item-section></q-item>
              </q-list>
            </q-menu>
          </q-btn>
          <q-btn v-if="!$q.platform.is.mobile" flat dense round icon="cast"
            :aria-label="audience ? 'Close audience window' : 'Open audience window'" @click="toggleAudience">
            <q-tooltip>{{ audience ? 'Close audience window' : 'Open audience window' }}</q-tooltip>
          </q-btn>
          <q-btn flat dense no-caps icon="edit" :label="$t('Edit')" @click="presenting = false; showNotes = false" />
        </template>
        <q-btn flat dense round icon="close" :aria-label="$t('Close presentation')" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="col overflow-hidden row no-wrap">
        <section v-if="!presenting && (!small || editing)" class="column no-wrap q-pa-md" :style="{width: small ? '100%' : '34%'}">
          <div class="row items-center">
            <span class="text-subtitle2">Deck Markdown</span>
            <q-space />
            <q-btn flat dense no-caps :label="$t('Add speaker notes')" :disable="slide.notesStart !== undefined" @click="addNotes" />
          </div>
          <div class="text-caption mm-text-2 q-mb-sm">Separate slides with a blank line, --- and another blank line. Notes follow &lt;!-- notes --&gt;.</div>
          <div class="col scroll">
            <q-input ref="source" borderless autogrow type="textarea" input-class="mm-mono" :aria-label="$t('Presentation Markdown')" @click="followCursor" @keyup="followCursor"
              :model-value="docs.active.content" @update:model-value="write(String($event ?? ''))" />
          </div>
        </section>
        <q-separator v-if="!presenting && !small" vertical />
        <section v-if="presenting || !small || !editing" class="col column no-wrap q-pa-sm" style="min-width: 0">
          <div ref="previewStage" class="col flex flex-center deck-stage">
            <SlidePage :key="index" :class="effect" class="shadow-2" :slide="slide" :aria-label="$t('Slide preview')" />
            <Teleport v-if="audience" :to="audience">
              <SlidePage :key="index" :class="effect" :slide="slide" />
            </Teleport>
          </div>
          <div v-if="slide.notes && (!presenting || showNotes)" class="q-pa-sm scroll" style="max-height: 25%">
            <div class="text-caption mm-text-2">Speaker notes</div>
            <div style="white-space: pre-wrap">{{ slide.notes }}</div>
          </div>
        </section>
      </div>
      <q-separator />
      <nav v-if="!presenting && (!small || !editing)" ref="strip" :aria-label="$t('Slides')" class="deck-strip row no-wrap q-pa-sm">
        <q-btn v-for="(item, i) in slides" :key="i" flat no-caps class="deck-thumb"
          :aria-label="'Slide ' + (i + 1) + ': ' + (item.title || 'Untitled')" :aria-current="index === i ? 'step' : undefined"
          draggable="true" @dragstart="drag = i" @dragend="drag = null"
          @dragover.prevent @drop.prevent.stop="reorder(drag, i)" @click="select(i)"
          @keydown.alt.left.prevent="reorder(i, i - 1)" @keydown.alt.right.prevent="reorder(i, i + 1)">
          <div class="deck-mini"><SlidePage :slide="item" /></div>
          <span class="text-caption">{{ i + 1 }}</span>
        </q-btn>
      </nav>
      <q-toolbar class="justify-center q-gutter-x-sm deck-toolbar">
        <q-btn v-if="small && !presenting" flat dense no-caps :label="editing ? 'Preview' : 'Edit'" @click="editing = !editing" />
        <q-btn v-if="!presenting" dense flat round icon="palette" :aria-label="$t('Slide design')">
          <q-tooltip>Slide design and templates</q-tooltip>
          <q-menu class="mm-overlay-menu" anchor="top middle" self="bottom middle">
            <q-list style="width: min(280px, 90vw)">
              <q-item><q-item-section>
                <q-select dense :label="$t('Theme')" :model-value="slide.theme" :options="themeNames"
                  @update:model-value="write(styleSlide(markdown, slide, $event, slide.layout))" />
                <q-select dense class="q-mt-sm" :label="$t('Layout')" :model-value="slide.layout" :options="layouts"
                  @update:model-value="write(styleSlide(markdown, slide, slide.theme, $event))" />
              </q-item-section></q-item>
              <q-item><q-item-section><q-select dense :label="$t('Transition')" :model-value="motion" @update:model-value="playback({motion:$event})" :options="['None','Fade','Rise']" /></q-item-section></q-item>
              <q-item><q-item-section>
                <q-select dense :label="$t('Object animation')" :model-value="objects" @update:model-value="playback({objects:$event.split(' ')[0]})"  :options="['None','Fade in sequence','Rise in sequence']" />
                <q-select v-for="element in elements" :key="element" dense :label="'Animation · '+element"
                  :model-value="options.overrides[element]??'Default'" :options="['Default',...animations]"
                  @update:model-value="override(element,$event)" />
                <q-input v-for="element in elements" :key="'delay'+element" dense type="number" min="0" max="60" step=".1" :label="'Start seconds · '+element"
                  :model-value="options.delays?.[element]" @change="setDelay(element,$event)"/>
                <q-file dense :label="$t('Embed slide video · up to 16 MiB')" accept="video/mp4,video/webm" :model-value="null" @update:model-value="attachVideo"/>
                <q-btn v-if="options.video" dense flat :label="$t('Remove video')" @click="playback({video:''})"/>
                <q-file dense :label="$t('Embed slide audio')" accept="audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/webm" :model-value="null" @update:model-value="attach" />
                <audio v-if="options.audio" :src="options.audio" controls style="max-width:100%" />
                <q-btn v-if="options.audio" flat dense :label="$t('Remove audio')" @click="playback({audio:''})" />
                <q-toggle dense v-model="narrate" :label="$t('Include microphone when recording')" />
              </q-item-section></q-item>
              <SlideDesigner :markdown="markdown" :slide="slide" :slides="slides" @change="write" />
              <q-item clickable v-close-popup @click="applyTheme">
                <q-item-section>Apply theme to all slides</q-item-section>
              </q-item>
              <q-item clickable v-close-popup @click="copyTemplate">
                <q-item-section>
                  <q-item-label>Create slide template copy</q-item-label>
                  <q-item-label caption>New Markdown tab without speaker notes</q-item-label>
                </q-item-section>
              </q-item>
              <q-item v-for="delta in [-1, 1]" :key="delta" clickable v-close-popup
                :disable="!slides[index + delta]" @click="reorder(index, index + delta)">
                <q-item-section>{{ delta < 0 ? 'Move slide earlier' : 'Move slide later' }}</q-item-section>
              </q-item>
              <q-separator />
              <q-item clickable>
                <q-item-section>Add from template</q-item-section>
                <q-item-section side><q-icon name="chevron_right" /></q-item-section>
                <q-menu class="mm-overlay-menu" anchor="top right" self="top left">
                  <q-list style="min-width: 180px">
                    <q-item v-for="(body, title) in templates" :key="title" clickable v-close-popup @click="add(body)">
                      <q-item-section>{{ title }}</q-item-section>
                    </q-item>
                  </q-list>
                </q-menu>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
        <q-btn flat round dense icon="chevron_left" :aria-label="$t('Previous slide')" :disable="!index" @click="move(-1)" />
        <span aria-live="polite">{{ index + 1 }} / {{ slides.length }}</span>
        <q-btn flat round dense icon="chevron_right" :aria-label="$t('Next slide')" :disable="index + 1 >= slides.length" @click="move(1)" />
        <SlideRecording v-if="presenting" :slide="slide" :motion="motion" :narrate="narrate" :preview="previewStage" :has-audio="slides.some(s=>!!s.playback?.audio||!!s.playback?.video)" @mixing="v=>{mixing=v;if(v)stopClip()}" />
        <q-btn v-if="presenting && slide.notes"  flat dense no-caps :label="showNotes ? 'Hide notes' : 'Show notes'" @click="showNotes = !showNotes" />
      </q-toolbar>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { type QInput, useQuasar } from 'quasar';
import { browserMode } from '@/boot/host';
import { hdIcon } from '@etesian-design/quasar';
import { layouts, templates, themeNames } from '@/services/slideDesign';
import { usePresenter } from './usePresenter';
import SlideDesigner from './SlideDesigner.vue';
import SlideRecording from './SlideRecording.vue';
import { animations, initialPlayback, playbackMarker, type Playback, type Animation } from '@/services/playback';
import SlidePage from './SlidePage.vue';
import EditorPopup from './EditorPopup.vue';
import { notesMarker, parseDeck, moveSlide, styleSlide, slideSeparator, slidesFromMarkdown, splitDeck } from '@/services/slides';
import { useDocumentsStore } from '@/stores/documents';

const opened = defineModel<boolean>({ required: true });
const emit = defineEmits<{ export: [kind: 'pptx' | 'slidesPdf', includeNotes: boolean] }>();
const docs = useDocumentsStore();
const $q = useQuasar();
const small = computed(() => $q.screen.width < 700);
const source = ref<QInput>();
const includeNotes = ref(false);
const previewStage=ref<HTMLElement>();
const presenting = ref(false);
const narrate=ref(false);
const options=computed(()=>slide.value.playback??initialPlayback());
const motion=computed(()=>options.value.motion);
const objects=computed(()=>options.value.objects==='None'?'None':options.value.objects+' in sequence');
const elements=computed(()=>['title',...(slide.value.text?['body']:[]),...slide.value.images.map((_,i)=>'image'+(i+1))]);
function playback(change:Partial<Playback>){write(playbackMarker(markdown.value,slide.value,change));}
function override(key:string,animation:Animation|'Default'){
  const overrides={...options.value.overrides};
  if(animation==='Default')delete overrides[key];else overrides[key]=animation;
  playback({overrides});
}
function setDelay(element:string,value:string|number){
 const delays={...options.value.delays};
 if(value==='')delete delays[element];
 else if(Number.isFinite(Number(value)))delays[element]=Math.max(0,Math.min(60,Number(value)));
 playback({delays});
}
function attachVideo(file:File|null){
 if(!file)return;
 if(file.size>16777216||!/^video\/(mp4|webm)$/.test(file.type))return $q.notify('Choose MP4 or WebM up to 16 MiB.');
 const original=slide.value,reader=new FileReader();
 reader.onload=()=>{if(slide.value===original)playback({video:String(reader.result)})};
 reader.readAsDataURL(file);
}
function attach(file:File|null){
  if(!file)return;
  const original=slide.value;
  if(file.size>8388608||!/^audio\/(mpeg|ogg|wav|mp4|webm)$/.test(file.type))return $q.notify(translateNotice('Choose a supported audio clip up to 8 MiB.'));
  const reader=new FileReader();
  reader.onload=()=>{if(slide.value===original)playback({audio:String(reader.result)});};
  reader.onerror=()=> $q.notify(translateNotice('Could not read audio.'));
  reader.readAsDataURL(file);
}
const mixing=ref(false);
let clip:HTMLAudioElement|undefined;
function stopClip(){clip?.pause();clip=undefined;}
onBeforeUnmount(stopClip);
const effect = computed(()=>presenting.value ? ['deck-'+motion.value.toLowerCase(), 'deck-playing'] : []);
const editing = ref(false);
const showNotes = ref(false);
const index = ref(0);
const { time, paused, pause, restart, audience, openAudience, closeAudience } = usePresenter(presenting, keys);
function toggleAudience() {
  if (audience.value) closeAudience();
  else if (!openAudience()) $q.notify({ type: 'warning', message: translateNotice('Allow pop-up windows to open the audience display.') });
}
const strip = ref<HTMLElement>();
const drag = ref<number | null>(null);
function select(i: number) {
  index.value = i;
  if (!small.value) {
    const input = source.value?.getNativeElement() as HTMLTextAreaElement | undefined;
    const offset = slides.value[i]!.start;
    input?.setSelectionRange(offset, offset);
    if (input) input.scrollIntoView({ block: 'nearest' });
  }
}
function reorder(from: number | null, to: number) {
  drag.value = null;
  if (from === null || from === to || !slides.value[to]) return;
  const changed = moveSlide(markdown.value, slides.value, from, to);
  if (changed === markdown.value) {
    $q.notify({ type: 'warning', message: translateNotice('Check for an unfinished Markdown block before moving this slide.') });
    return;
  }
  write(changed);
  index.value = to;
  void nextTick(() => strip.value?.children[to]?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
}
watch(index, i => strip.value?.children[i]?.scrollIntoView({ inline: 'nearest', block: 'nearest' }), { flush: 'post' });
const markdown = computed(() => opened.value ? docs.active?.content ?? '' : '');
const deck = computed(() => parseDeck(markdown.value));
const slides = computed(() => deck.value.slides);
const splitting = ref(false);
const depth = ref(1);
const levels = computed(() => [...new Set(deck.value.breaks.map(b => b.depth))].sort().map(value => ({
  value, label: value === 1 ? 'Heading 1' : 'Headings 1–' + value,
})));
const proposal = computed(() => {
  if (!splitting.value) return null;
  const content = splitDeck(markdown.value, deck.value.breaks, depth.value);
  return { content, slides: slidesFromMarkdown(content) };
});
watch([markdown, () => docs.activeId], () => { splitting.value = false; });
function reviewSplit() {
  depth.value = levels.value.find(level => level.value === 2)?.value ?? levels.value[0]!.value;
  splitting.value = true;
}
function applyTheme() {
  const theme = slide.value.theme;
  const content = slides.value.reduceRight((md, item) =>
    item.theme === theme ? md : styleSlide(md, item, theme, item.layout), markdown.value);
  write(content);
}
function copyTemplate() {
  const item = slide.value;
  const body = markdown.value.slice(item.start, item.notesStart ?? item.end).replace(/^(?:\r?\n)+/, '').trimEnd();
  const name = (item.title || 'Slide').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 70).trim() || 'Slide';
  docs.newUntitled();
  docs.active!.name = name + '.template.md';
  docs.update(docs.active!.id, body);
  reset();
}
function createCopy() {
  if (!proposal.value || !docs.active) return;
  const name = docs.active.name.replace(/\.(md|markdown|mdx|txt)$/i, '') + ' slides.md';
  const content = proposal.value.content;
  splitting.value = false;
  docs.newUntitled();
  docs.active!.name = name;
  docs.update(docs.active!.id, content);
  reset();
}
const slide = computed(() => slides.value[Math.min(index.value, slides.value.length - 1)]!);
watch([presenting,slide,opened],()=>{
  stopClip();
  if(!mixing.value && opened.value && presenting.value && options.value.audio){
    clip=new Audio(options.value.audio);
    void clip.play().catch(()=>{if(clip)$q.notify(translateNotice('Audio playback unavailable.'));});
  }
});
watch(slides, list => { index.value = Math.min(index.value, list.length - 1); });
function reset() {
  narrate.value=false;
  index.value = 0;
  presenting.value = editing.value = showNotes.value = false;
}
function move(delta: number) {
  index.value = Math.max(0, Math.min(slides.value.length - 1, index.value + delta));
}
function write(value: string) {
  if (docs.active) docs.update(docs.active.id, value);
}
function followCursor() {
  const input = source.value?.getNativeElement() as HTMLTextAreaElement | undefined;
  if (!input) return;
  const selected = slides.value.findIndex(s => s.end >= input.selectionStart);
  if (selected >= 0) index.value = selected;
}
function focusAt(offset: number) {
  editing.value = true;
  void nextTick(() => {
    const input = source.value?.getNativeElement() as HTMLTextAreaElement | undefined;
    input?.focus();
    input?.setSelectionRange(offset, offset);
  });
}
function add(body = '# New slide') {
  const content = docs.active?.content ?? '';
  const text = (content.trim() ? content + slideSeparator : '') + body;
  write(text);
  index.value = slides.value.length - 1;
  focusAt(text.length);
}
const picker = ref<HTMLInputElement>();
function insertImage() {
  const file = picker.value?.files?.[0];
  const doc = docs.active;
  if (!file || !doc) return;
  picker.value!.value = '';
  if (!/^image\/(png|jpeg|gif)$/.test(file.type) || file.size > 8 * 1024 * 1024) {
    $q.notify({ type: 'warning', message: translateNotice('Choose a PNG, JPEG or GIF up to 8 MiB.') });
    return;
  }
  const offset = slide.value.notesStart ?? slide.value.end;
  const original = doc.content;
  const reader = new FileReader();
  const reportError = () => $q.notify({ type: 'negative', message: translateNotice('Could not read this image.') });
  reader.onerror = reportError;
  reader.onload = async () => {
    const image = new Image();
    image.src = String(reader.result);
    try { await image.decode(); }
    catch { reportError(); return; }
    if (!opened.value || doc !== docs.active || doc.content !== original) {
      $q.notify({ type: 'warning', message: translateNotice('The deck changed. Insert the image again.') });
      return;
    }
    const before = original.slice(0, offset).trimEnd() + '\n\n![Image](' + image.src + ')\n\n';
    write(before + original.slice(offset));
  };
  reader.readAsDataURL(file);
}
function addNotes() {
  const content = docs.active!.content;
  const end = slide.value.end;
  const before = content.slice(0, end).trimEnd() + '\n\n' + notesMarker + '\n\n';
  write(before + '\n\n' + content.slice(end));
  focusAt(before.length);
}
function keys(event: KeyboardEvent) {
  if (!presenting.value || event.altKey || event.ctrlKey || event.metaKey) return;
  if (['ArrowRight', 'PageDown', 'ArrowLeft', 'PageUp'].includes(event.key)) {
    event.preventDefault();
    move(['ArrowRight', 'PageDown'].includes(event.key) ? 1 : -1);
  }
}
watch(opened, value => {
  if (value) window.addEventListener('keydown', keys);
  else { presenting.value = false; window.removeEventListener('keydown', keys); }
});
onBeforeUnmount(() => window.removeEventListener('keydown', keys));
</script>

<style scoped lang="scss">
.deck-stage { container-type: size; min-height: 0; background: color-mix(in srgb, var(--hd-c-accent-text) 6%, var(--hd-c-surface)); }
.deck-strip { overflow-x: auto; gap: 6px; flex-shrink: 0; }
.deck-thumb { padding: 3px; flex: none; border: 2px solid transparent; }
.deck-thumb[aria-current] { border-color: var(--hd-c-accent-text); }
.deck-mini { container-type: size; width: 96px; height: 54px; pointer-events: none; margin-right: 6px; }
.deck-clock { font-variant-numeric: tabular-nums; }
</style>

<style lang="scss">
@media (max-width: 599px) {
  .deck-export.q-menu {
    left: 8px !important;
    width: calc(100vw - 16px);
    max-width: calc(100vw - 16px) !important;
  }
  .deck-export .q-list { width: 100% !important; }
  .deck-header { flex-wrap: wrap; }
  .deck-header .q-toolbar__title { flex: 1 0 100%; padding: 4px 8px 0; }
  .deck-header .q-btn { margin-inline: auto; }
  .deck-header:has(.deck-split) .q-toolbar__title { flex-basis: calc(100% - 100px); min-width: 0; }
  .deck-header .deck-split { width: 100px; }
  .deck-toolbar .q-btn { min-width: 44px; min-height: 44px; }
}
</style>
