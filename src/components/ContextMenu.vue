<template>
  <!--
    Etesian desktop context menu (XContextMenu): an anchored popover on the overlay surface,
    32 px pointer rows with icon, label and shortcut. Up/Down move, Enter picks, Escape closes.
  -->
  <template v-if="cm.open">
    <div class="mm-cmenu-scrim" @click="close" @contextmenu.prevent="close" />
    <div ref="panel" class="mm-cmenu" role="menu" :aria-label="$t('Context menu')" :style="pos" @keydown="onKey">
      <template v-for="it in cm.items" :key="it.id">
        <div v-if="it.divider" class="mm-cmenu__div" role="separator" />
        <button
          type="button" role="menuitem" tabindex="-1" class="mm-cmenu__item"
          :class="{ 'is-destructive': it.destructive }" :disabled="it.disabled" @click="pick(it)"
        >
          <q-icon v-if="it.icon" :name="it.icon" size="16px" /><span v-else class="mm-cmenu__noicon" />
          <span class="mm-cmenu__label">{{ it.label }}</span>
          <span v-if="it.keys" class="mm-cmenu__keys">{{ it.keys }}</span>
        </button>
      </template>
    </div>
  </template>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useUiStore, type MenuItem } from '@/stores/ui';

const ui = useUiStore();
const cm = computed(() => ui.contextMenu);
const panel = ref<HTMLElement>();
const size = ref({ w: 240, h: 0 });

// Keep the menu inside the window: flip left/up when it would overflow.
const pos = computed(() => {
  const { x, y } = cm.value;
  const left = x + size.value.w > window.innerWidth ? Math.max(4, x - size.value.w) : x;
  const top = y + size.value.h > window.innerHeight ? Math.max(4, y - size.value.h) : y;
  return { left: `${left}px`, top: `${top}px` };
});

const items = () => [...(panel.value?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])];
watch(() => cm.value.open, async (open) => {
  if (!open) return;
  size.value = { w: 240, h: 0 };
  await nextTick();
  if (panel.value) size.value = { w: panel.value.offsetWidth, h: panel.value.offsetHeight };
  items()[0]?.focus({ preventScroll: true });
});

function close() {
  ui.contextMenu.open = false;
}
function pick(it: MenuItem) {
  if (it.disabled) return;
  close();
  void it.run();
}
function onKey(e: KeyboardEvent) {
  const els = items();
  const i = els.indexOf(document.activeElement as HTMLElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  else if (e.key === 'Escape') { e.preventDefault(); close(); }
}
</script>

<style lang="scss">
.mm-cmenu-scrim { position: fixed; inset: 0; z-index: 9000; }
.mm-cmenu {
  position: fixed; z-index: 9001; min-width: 220px; padding: 4px 0;
  background: var(--hd-surface-overlay, rgba(20, 20, 20, .97));
  color: #fff;
  border-radius: var(--hd-radius-card, 12px);
  box-shadow: var(--hd-shadow-overlay, 0 8px 32px rgba(0, 0, 0, .28)), 0 0 0 1px rgba(255, 255, 255, .16);
  &__item {
    display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 12px;
    border: 0; background: none; color: inherit; text-align: left; cursor: pointer;
    font: 400 var(--hd-font-size-small, 14px)/1 var(--hd-font-family-base, inherit);
    &:hover:not(:disabled), &:focus-visible { background: rgba(255, 255, 255, .12); outline: none; }
    &:disabled { opacity: var(--hd-opacity-disabled, .4); cursor: default; }
    &.is-destructive { color: #ff6b69; }
  }
  &__noicon { width: 16px; }
  &__label { flex: 1; white-space: nowrap; }
  &__keys { color: #c8c8c8; font-size: 12px; padding-left: 16px; }
  &__div { height: 1px; margin: 4px 0; background: rgba(255, 255, 255, .16); }
}
</style>
