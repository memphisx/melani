<template>
  <!--
    The document picker (Etesian browser-frame tab picker / the N9 "open applications" view): page previews of every
    open document on the home surface. Pick one to switch, × to close it, or start a new document. Escape closes.
  -->
  <EditorPopup v-model="ui.pickerOpen" target=".mm-doccount" :label="$t('Open documents')" maximized @show="focusPreview">
    <div ref="picker" class="mm-picker" :class="{ 'mm-picker--compact': compact }">
      <div class="row items-center q-mb-sm">
        <span class="text-subtitle1">{{ $t('Open documents') }}</span>
        <q-space />
        <q-btn flat round icon="close" :aria-label="$t('Dismiss document picker')" @click="ui.pickerOpen = false" />
      </div>
      <div class="mm-picker__grid">
        <div v-for="d in docs.docs" :key="d.id" class="mm-picker__card" :class="{ 'is-on': d.id === docs.activeId }">
          <button type="button" class="mm-picker__shot" :data-autofocus="d.id === docs.activeId || undefined" :aria-label="`Go to ${d.name}`" @click="choose(d.id)">
            <div class="mm-picker__page">
              <div v-for="(l, i) in preview(d.content)" :key="i" :class="l.cls">{{ l.text }}</div>
            </div>
          </button>
          <div class="mm-picker__cap">
            <q-icon name="description" size="14px" />
            <span>{{ docs.isDirty(d) ? '• ' : '' }}{{ d.name }}</span>
            <button type="button" class="mm-picker__x" :aria-label="`Close ${d.name}`" @click="emit('close', d.id)">
              <q-icon name="close" size="12px" />
            </button>
          </div>
        </div>
        <button type="button" class="mm-picker__card mm-picker__new" @click="newDoc">
          <q-icon name="add" size="32px" /><span>{{ $t('New document') }}</span>
        </button>
      </div>
    </div>
  </EditorPopup>
</template>

<script setup lang="ts">
import EditorPopup from './EditorPopup.vue';
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';

const emit = defineEmits<{ close: [string] }>();
const docs = useDocumentsStore();
const ui = useUiStore();
const $q = useQuasar();
const compact = computed(() => $q.screen.lt.sm);
const picker = ref<HTMLElement>();
function focusPreview() {
  const shot = picker.value?.querySelector<HTMLElement>('.is-on .mm-picker__shot');
  shot?.focus();
  shot?.scrollIntoView({ block: 'nearest' });
}


/** A light text preview of the first lines: headings bold, the rest plain. */
function preview(md: string) {
  return md
    .split('\n')
    .filter((l) => l.trim())
    .slice(0, 18)
    .map((l) => {
      const h = /^(#{1,6})\s+(.*)/.exec(l);
      if (h) return { text: h[2]!, cls: `mm-picker__h${Math.min(h[1]!.length, 3)}` };
      return { text: l.replace(/[*_`>#]|\[([^\]]*)\]\([^)]*\)/g, '$1'), cls: '' };
    });
}

function choose(id: string) {
  docs.activeId = id;
  ui.pickerOpen = false;
}
function newDoc() {
  ui.pickerOpen = false;
  docs.newUntitled();
}
// Nothing left to pick: close.
watch(() => docs.docs.length, (n) => n === 0 && (ui.pickerOpen = false));
</script>

<style lang="scss">
.mm-picker {
  width: 380px; max-width: 100%; max-height: 65vh; overflow: auto; padding: 16px;
  &--compact { width: 100%; max-height: 100%; }
  &--compact &__x { width: 44px; height: 44px; }
  button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
  background: var(--hd-surface-home, #000); color: #fff; outline: none;
  &__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 16px; }
  &__card { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  &__shot {
    aspect-ratio: 3 / 4; padding: 0; border: 0; overflow: hidden; cursor: pointer; text-align: left;
    border-radius: var(--hd-radius-card, 12px); background: #fff;
    box-shadow: 0 0 0 1px rgba(255, 255, 255, .15);
  }
  &__card.is-on &__shot { box-shadow: 0 0 0 3px var(--hd-accent, #268CE1); }
  &__page {
    height: 100%; padding: 12px; overflow: hidden; color: #282828;
    font: 300 7px/1.5 var(--hd-font-family-light, inherit);
    > div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  }
  &__h1 { font-size: 13px; font-weight: 700; margin-bottom: 4px; }
  &__h2 { font-size: 10px; font-weight: 700; margin: 3px 0 2px; }
  &__h3 { font-size: 8px; font-weight: 700; }
  &__cap {
    display: flex; align-items: center; gap: 6px;
    font: 400 var(--hd-font-size-small, 14px)/1.2 var(--hd-font-family-base, inherit);
    span { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  }
  &__x {
    flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; padding: 0; border: 0; border-radius: 11px; background: none; color: inherit; cursor: pointer;
    &:hover { background: rgba(255, 255, 255, .16); }
  }
  &__new {
    align-items: center; justify-content: center; aspect-ratio: 3 / 4; cursor: pointer;
    border: 2px dashed rgba(255, 255, 255, .3); border-radius: var(--hd-radius-card, 12px); background: none; color: inherit;
    font: 400 var(--hd-font-size-small, 14px)/1.2 var(--hd-font-family-base, inherit);
  }
}
body.body--dark .mm-picker__shot { background: #000; }
body.body--dark .mm-picker__page { color: #fff; }
</style>
