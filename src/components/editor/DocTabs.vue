<template>
  <!--
    Open documents as Etesian browser tabs (XBrowserTabs): rounded tabs, the current one lit, × to close
    (a dot while unsaved), + for a new document. `header`: in the window's title bar, in place of the title.
    `vertical`: a list in the sidebar.
  -->
  <div class="mm-doctabs" :class="vertical ? 'is-vertical' : 'is-header'" role="group" :aria-label="$t('Open documents')"
    @keydown="move"
    :style="vertical ? undefined : { flexBasis: `${docs.docs.length * 204 + 40}px` }">
    <div
      v-for="d in docs.docs" :key="d.id"
      class="mm-doctab q-electron-drag--exception" :class="{ 'is-on': d.id === docs.activeId, 'is-gone': d.deletedOnDisk }"
      :title="d.path ?? d.name"
      @click="docs.activeId = d.id"
      @auxclick.middle="closeDoc(d.id)"
      @contextmenu="(e: MouseEvent) => ui.showContextMenu(e, tabMenu(d.id))"
    >
      <q-icon name="description" size="14px" />
      <button type="button" class="mm-doctab__label" :aria-pressed="d.id === docs.activeId"
        :aria-label="d.name + (docs.isDirty(d) ? ', unsaved' : '')" :tabindex="d.id === docs.activeId ? 0 : -1">{{ d.name }}</button>
      <button
        type="button" class="mm-doctab__x" :class="{ 'is-dirty': docs.isDirty(d) }"
        :aria-label="`Close ${d.name}`" @click.stop="closeDoc(d.id)"
      >
        <q-icon name="close" size="12px" />
      </button>
    </div>
    <q-btn flat dense round class="mm-doctabs__add q-electron-drag--exception" icon="add" :aria-label="$t('New document')" @click="docs.newUntitled()">
      <q-tooltip>New document · ⌘N</q-tooltip>
    </q-btn>
  </div>
</template>

<script setup lang="ts">
import { browserMode } from '@/boot/host';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore, type MenuItem } from '@/stores/ui';
import { closeDoc } from '@/composables/closeDoc';

const props = defineProps<{ vertical?: boolean }>();
function move(e:KeyboardEvent) {
  if (!(e.target instanceof Element) || !e.target.matches('.mm-doctab__label') || e.altKey || e.ctrlKey || e.metaKey) return;
  const buttons = Array.from((e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.mm-doctab__label'));
  const i = buttons.indexOf(e.target as HTMLButtonElement);
  const step = props.vertical ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
  const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length-1
    : e.key === step[0] ? (i+buttons.length-1)%buttons.length : e.key === step[1] ? (i+1)%buttons.length : -1;
  if (next < 0) return;
  e.preventDefault();
  buttons[next]?.click();
  buttons[next]?.focus();
}
const docs = useDocumentsStore();
const ui = useUiStore();

function tabMenu(id: string): MenuItem[] {
  const d = docs.get(id);
  const others = docs.docs.filter((x) => x.id !== id);
  return [
    { id: 'save', label: 'Save', icon: 'save', keys: '⌘S', disabled: !d || !docs.isDirty(d), run: () => docs.save(id) },
    { id: 'history', label: 'File history…', icon: 'history', disabled: !d?.path, run: () => { docs.activeId = id; ui.historyOpen = true; } },
    ...(browserMode ? [] : [{ id: 'copyPath', label: 'Copy path', icon: 'content_copy', disabled: !d?.path, run: () => navigator.clipboard.writeText(d?.path ?? '') }]),
    { id: 'close', label: 'Close', icon: 'close', keys: '⌘W', divider: true, run: () => closeDoc(id) },
    { id: 'closeOthers', label: 'Close others', disabled: !others.length, run: () => others.forEach((o) => closeDoc(o.id)) },
    { id: 'closeAll', label: 'Close all', run: () => [...docs.docs].forEach((o) => closeDoc(o.id)) },
  ];
}
</script>

<style lang="scss">
.mm-doctabs {
  display: flex; align-items: center; gap: 4px; min-width: 0;
  &__add { flex: none; color: inherit !important; }
  // In the title bar: tabs shrink as more open (to 64 px each), like XBrowserTabs in XWindow's title slot.
  &.is-header { flex: 0 1 auto; margin: 0 4px; overflow: hidden; }
  // In the sidebar: a vertical list.
  &.is-vertical {
    flex-direction: column; align-items: stretch; gap: 2px; padding: 8px; overflow: auto;
    color: var(--hd-c-fg);
    .mm-doctab { flex: none; height: 38px; color: var(--hd-c-fg-secondary); }
    .mm-doctab:hover { background: var(--hd-c-pressed); }
    .mm-doctab.is-on { background: color-mix(in srgb, var(--hd-c-fg) 10%, transparent); color: var(--hd-c-fg); }
    .mm-doctab__x:hover { background: var(--hd-c-pressed); }
    .mm-doctabs__add { align-self: flex-start; }
  }
}
.mm-doctab {
  flex: 0 1 200px; min-width: 64px; display: flex; align-items: center; gap: 8px;
  height: 32px; padding: 0 6px 0 12px; border-radius: 16px;
  color: var(--hd-surface-chrome-fg-secondary, #C8C8C8);
  font: 400 var(--hd-font-size-small, 14px)/1 var(--hd-font-family-base, inherit);
  cursor: default; user-select: none; outline: none;
  &:hover { background: rgba(255, 255, 255, .12); }
  &:has(:focus-visible) { box-shadow: 0 0 0 2px var(--hd-c-focus, #7FB0FF); }
  &.is-on { background: rgba(255, 255, 255, .14); color: var(--hd-surface-chrome-fg, #fff); }
  &.is-gone .mm-doctab__label { text-decoration: line-through; color: #ff6b69; }
  // Tight tabs give their room to the name: first the icon goes, then the × on tabs that aren't current.
  container-type: inline-size;
  @container (max-width: 120px) { > .q-icon { display: none; } padding-left: 10px; }
  @container (max-width: 96px) { &:not(.is-on) .mm-doctab__x { display: none; } }
  &__label { padding: 0; color: inherit; text-align: left; border: 0; background: none; font: inherit; flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  &__x {
    position: relative; flex: none; display: inline-flex; align-items: center; justify-content: center;
    width: 22px; height: 22px; padding: 0; border: 0; border-radius: 11px; background: none; color: inherit; cursor: pointer;
    &:hover { background: rgba(255, 255, 255, .16); }
    // Unsaved: a dot until hovered, then ×.
    &.is-dirty .q-icon { visibility: hidden; }
    &.is-dirty::after { content: ''; position: absolute; width: 8px; height: 8px; border-radius: 4px; background: currentColor; }
    &.is-dirty:hover .q-icon { visibility: visible; }
    &.is-dirty:hover::after { display: none; }
  }
}
</style>
