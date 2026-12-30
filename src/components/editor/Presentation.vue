<template>
  <q-dialog v-model="opened" maximized @before-show="reset">
    <q-card v-if="docs.active" class="column no-wrap">
      <q-toolbar class="q-px-sm deck-toolbar deck-header">
        <q-toolbar-title class="text-subtitle1 ellipsis" :title="docs.active.name">{{ docs.active.name }}</q-toolbar-title>
        <q-btn v-if="!presenting && deck.breaks.length" flat dense no-caps :icon="hdIcon('split')"
          class="deck-split" aria-label="Split by heading" :label="small ? 'Split' : 'Split by heading'" @click="reviewSplit" />
        <EditorPopup v-model="splitting" target=".deck-split" label="Split by heading">
          <q-card v-if="proposal" style="width: 380px; max-width: 95vw">
            <q-card-section>
              <div class="text-h6">Split by heading</div>
              <div class="text-caption q-mb-md">Create a separate Markdown deck. The original stays open and unchanged.</div>
              <q-select v-if="levels.length > 1" v-model="depth" outlined dense emit-value map-options
                label="Start slides at" :options="levels" />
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
              <q-btn flat label="Cancel" @click="splitting = false" />
              <q-btn color="primary" label="Create deck copy" @click="createCopy" />
            </q-card-actions>
          </q-card>
        </EditorPopup>
        <template v-if="!presenting">
          <q-btn flat dense round icon="save" aria-label="Save deck" @click="docs.save()"><q-tooltip>Save Markdown</q-tooltip></q-btn>
          <q-btn flat dense round icon="add" aria-label="Add slide" @click="add"><q-tooltip>Add slide</q-tooltip></q-btn>
          <input ref="picker" hidden type="file" accept="image/png,image/jpeg,image/gif" @change="insertImage" />
          <q-btn flat dense round icon="add_photo_alternate" aria-label="Insert slide image" @click="picker?.click()"><q-tooltip>Insert slide image</q-tooltip></q-btn>
          <q-btn flat dense round icon="ios_share" aria-label="Export slides">
            <q-menu class="mm-overlay-menu deck-export" anchor="bottom right" self="top right" @before-show="includeNotes = false">
              <q-list style="width: min(310px, calc(100vw - 24px)); max-width: 100%">
                <q-item>
                  <q-item-section>
                    <q-checkbox v-model="includeNotes" label="Include speaker notes" />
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
          <q-btn flat no-caps dense icon="slideshow" aria-label="Present" :label="small ? undefined : 'Present'" @click="presenting = true" />
        </template>
        <q-btn v-else flat dense no-caps icon="edit" label="Edit" @click="presenting = false; showNotes = false" />
        <q-btn flat dense round icon="close" aria-label="Close presentation" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="col overflow-hidden row no-wrap">
        <section v-if="!presenting && (!small || editing)" class="column no-wrap q-pa-md" :style="{width: small ? '100%' : '34%'}">
          <div class="row items-center">
            <span class="text-subtitle2">Deck Markdown</span>
            <q-space />
            <q-btn flat dense no-caps label="Add speaker notes" :disable="slide.notesStart !== undefined" @click="addNotes" />
          </div>
          <div class="text-caption mm-text-2 q-mb-sm">Separate slides with a blank line, --- and another blank line. Notes follow &lt;!-- notes --&gt;.</div>
          <div class="col scroll">
            <q-input ref="source" borderless autogrow type="textarea" input-class="mm-mono" aria-label="Presentation Markdown" @click="followCursor" @keyup="followCursor"
              :model-value="docs.active.content" @update:model-value="write(String($event ?? ''))" />
          </div>
        </section>
        <q-separator v-if="!presenting && !small" vertical />
        <section v-if="presenting || !small || !editing" class="col column no-wrap q-pa-sm" style="min-width: 0">
          <div class="col flex flex-center deck-stage">
            <article class="deck-page shadow-2" aria-label="Slide preview">
              <h1>{{ slide.title }}</h1>
              <div class="deck-content">
                <div v-if="slide.text" class="deck-body" :style="{ fontSize: slideFont(slide) / 9.6 + 'cqw' }">{{ slide.text }}</div>
                <div v-if="slide.images.length" class="deck-art">
                  <img v-for="(image, i) in slide.images" :key="i" :src="image" alt="" />
                </div>
              </div>
            </article>
          </div>
          <div v-if="slide.notes && (!presenting || showNotes)" class="q-pa-sm scroll" style="max-height: 25%">
            <div class="text-caption mm-text-2">Speaker notes</div>
            <div style="white-space: pre-wrap">{{ slide.notes }}</div>
          </div>
        </section>
      </div>
      <q-separator />
      <q-toolbar class="justify-center q-gutter-x-sm deck-toolbar">
        <q-btn v-if="small && !presenting" flat dense no-caps :label="editing ? 'Preview' : 'Edit'" @click="editing = !editing" />
        <q-btn flat round dense icon="chevron_left" aria-label="Previous slide" :disable="!index" @click="move(-1)" />
        <span aria-live="polite">{{ index + 1 }} / {{ slides.length }}</span>
        <q-btn flat round dense icon="chevron_right" aria-label="Next slide" :disable="index + 1 >= slides.length" @click="move(1)" />
        <q-btn v-if="presenting && slide.notes" flat dense no-caps :label="showNotes ? 'Hide notes' : 'Show notes'" @click="showNotes = !showNotes" />
      </q-toolbar>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { type QInput, useQuasar } from 'quasar';
import { browserMode } from '@/boot/host';
import { hdIcon } from '@etesian-design/quasar';
import EditorPopup from './EditorPopup.vue';
import { notesMarker, parseDeck, slideFont, slideSeparator, slidesFromMarkdown, splitDeck } from '@/services/slides';
import { useDocumentsStore } from '@/stores/documents';

const opened = defineModel<boolean>({ required: true });
const emit = defineEmits<{ export: [kind: 'pptx' | 'slidesPdf', includeNotes: boolean] }>();
const docs = useDocumentsStore();
const $q = useQuasar();
const small = computed(() => $q.screen.width < 700);
const source = ref<QInput>();
const includeNotes = ref(false);
const presenting = ref(false);
const editing = ref(false);
const showNotes = ref(false);
const index = ref(0);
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
watch(slides, list => { index.value = Math.min(index.value, list.length - 1); });
function reset() {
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
function add() {
  const content = docs.active?.content ?? '';
  const text = (content.trim() ? content + slideSeparator : '') + '# New slide';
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
    $q.notify({ type: 'warning', message: 'Choose a PNG, JPEG or GIF up to 8 MiB.' });
    return;
  }
  const offset = slide.value.notesStart ?? slide.value.end;
  const original = doc.content;
  const reader = new FileReader();
  const reportError = () => $q.notify({ type: 'negative', message: 'Could not read this image.' });
  reader.onerror = reportError;
  reader.onload = async () => {
    const image = new Image();
    image.src = String(reader.result);
    try { await image.decode(); }
    catch { reportError(); return; }
    if (!opened.value || doc !== docs.active || doc.content !== original) {
      $q.notify({ type: 'warning', message: 'The deck changed. Insert the image again.' });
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
  else window.removeEventListener('keydown', keys);
});
onBeforeUnmount(() => window.removeEventListener('keydown', keys));
</script>

<style scoped lang="scss">
.deck-stage { container-type: size; min-height: 0; background: color-mix(in srgb, var(--hd-c-accent-text) 6%, var(--hd-c-surface)); }
.deck-page {
  width: min(100cqw, 177.777cqh); aspect-ratio: 16/9; container-type: inline-size;
  display: flex; flex-direction: column; overflow: hidden; color: #172333; background: white; font-family: Arial, sans-serif;
  h1 { margin: 4.125cqw 6cqw 2.25cqw; padding-top: 1.5cqw; border-top: .4cqw solid var(--mm-app-color);
    font: bold 3.54cqw/1.2 Arial, sans-serif; letter-spacing: normal; overflow-wrap: anywhere; }
}
.deck-content { display: flex; gap: 1.875cqw; margin: 0 6cqw 4.5cqw; flex: 1; min-height: 0; }
.deck-body { flex: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.22; }
.deck-art { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.deck-art img { flex: 1; min-height: 0; width: 100%; object-fit: contain; }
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
