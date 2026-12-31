<template>
  <!--
    Etesian desktop window bar (XWindow): the app toolbar IS the title bar.
    Left to right: the app's lit squircle; the title, or a view menu when the app has views; a drag gap;
    the app's actions in priority order (the ones that don't fit fold into ⋯); a divider; minimise, maximise, close.
    Narrow windows (< 560 px) move the actions to a bottom toolbar (WindowBottomBar); the controls never move.
  -->
  <div ref="bar" class="mm-winbar q-electron-drag" :class="{ 'is-blurred': !focused }" @dblclick="onDbl">
    <span class="mm-winbar__lead">
      <img :src="'./melani.svg'" width="26" height="26" alt="" draggable="false" />
    </span>

    <!-- Tabs in the title bar (Etesian browser frame, tabs at the top): they take the title's place. -->
    <slot v-if="tabCount" name="tabs" />
    <q-btn v-else-if="views?.length" flat dense no-caps class="mm-winbar__title mm-winbar__title--menu q-electron-drag--exception" :title="`${currentView?.label ?? 'Views'} — change view (Alt+V)`">
      <span class="ellipsis">{{ title }}</span>
      <q-icon v-if="currentView?.icon" :name="currentView.icon" size="18px" class="mm-winbar__viewicon q-ml-sm" :aria-label="currentView.label" />
      <q-icon name="expand_more" size="18px" />
      <q-menu v-model="viewMenu" class="mm-overlay-menu" :offset="[0, 2]">
        <q-list style="min-width: 240px">
          <q-item v-for="v in views" :key="v.value" v-close-popup clickable @click="emit('update:view', v.value)">
            <q-item-section avatar>
              <span class="mm-viewmark" :class="{ 'is-on': v.value === view }"><q-icon v-if="v.value === view" name="check" size="14px" /></span>
            </q-item-section>
            <q-item-section>{{ v.label }}</q-item-section>
            <q-item-section v-if="v.icon" side><q-icon :name="v.icon" size="18px" /></q-item-section>
          </q-item>
        </q-list>
      </q-menu>
    </q-btn>
    <h1 v-else class="mm-winbar__title ellipsis">{{ title }}</h1>

    <span class="mm-winbar__drag" />

    <span v-if="!narrow" class="mm-winbar__actions q-electron-drag--exception" role="toolbar" :aria-label="`${title} actions`">
      <!-- With tabs in the title, the views menu becomes a compact button: the current view's icon and a chevron. It never folds. -->
      <q-btn v-if="tabCount && views?.length" flat dense no-caps class="mm-winbar__views" :aria-label="`View: ${currentView?.label ?? ''} (Alt+V)`">
        <q-icon :name="currentView?.icon ?? 'visibility'" size="20px" /><q-icon name="expand_more" size="16px" />
        <q-tooltip>{{ currentView?.label }} · change view (Alt+V)</q-tooltip>
      <q-menu v-model="viewMenu" class="mm-overlay-menu" :offset="[0, 2]">
        <q-list style="min-width: 240px">
          <q-item v-for="v in views" :key="v.value" v-close-popup clickable @click="emit('update:view', v.value)">
            <q-item-section avatar>
              <span class="mm-viewmark" :class="{ 'is-on': v.value === view }"><q-icon v-if="v.value === view" name="check" size="14px" /></span>
            </q-item-section>
            <q-item-section>{{ v.label }}</q-item-section>
            <q-item-section v-if="v.icon" side><q-icon :name="v.icon" size="18px" /></q-item-section>
          </q-item>
        </q-list>
      </q-menu>
      </q-btn>
      <q-btn
        v-for="a in shown" :key="a.id" :data-action="a.id" flat round dense :icon="a.icon" :aria-label="a.label" :disable="a.disable"
        :class="{ 'mm-on': a.active }" @click="(e: Event) => a.run(e as MouseEvent)"
      >
        <q-tooltip>{{ a.label }}<template v-if="a.shortcut"> · {{ a.shortcut }}</template></q-tooltip>
      </q-btn>
      <q-btn v-if="folded.length" flat round dense icon="more_vert" data-overflow :aria-label="$t('More')">
        <WindowMoreMenu :actions="folded" />
      </q-btn>
    </span>

    <span v-if="!browserMode" class="mm-winbar__sep" />
    <span v-if="!browserMode" class="mm-winbar__ctl q-electron-drag--exception">
      <q-btn flat round dense icon="remove" :aria-label="$t('Minimise')" @click="host.call('window:minimize')" />
      <q-btn flat round dense :icon="maximized ? 'fullscreen_exit' : 'crop_square'" :aria-label="$t(maximized ? 'Restore' : 'Maximise')" @click="host.call('window:toggleMaximize')" />
      <q-btn flat round dense icon="close" :aria-label="$t('Close')" class="mm-winbar__close" @click="host.call('window:close')" />
    </span>
  </div>
</template>

<script setup lang="ts">
import { browserMode } from '@/boot/host';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { host } from '@/boot/host';
import WindowMoreMenu from './WindowMoreMenu.vue';
import { NARROW_AT, type WinAction, type WinView } from './types';

const props = withDefaults(defineProps<{
  title: string;
  actions?: WinAction[];
  views?: WinView[] | undefined;
  view?: string;
  /** open tabs shown in the `tabs` slot in place of the title (0: show the title) */
  tabCount?: number;
}>(), { tabCount: 0, actions: () => [] });
const emit = defineEmits<{ 'update:view': [string] }>();

const bar = ref<HTMLElement>();
const width = ref(window.innerWidth);
const focused = ref(document.hasFocus());
const maximized = ref(false);
const viewMenu = ref(false);

const narrow = computed(() => width.value < NARROW_AT);
const currentView = computed(() => props.views?.find((v) => v.value === props.view));

/** Header room for actions: width less the lead, the title, the drag gap, ⋯, the divider and the window controls (XWindow). */
const fits = computed(() => {
  // Tabs take up to 60 % of the bar (each wants 200 px, shrinking to 64 px), plus + and the compact views button.
  const titleW = props.tabCount
    ? Math.min(props.tabCount * 200 + 44, width.value * 0.6) + (props.views?.length ? 52 : 0)
    : props.title.length * 11 + (props.views?.length ? 70 : 16);
  const room = width.value - 6 - 40 - titleW - 48 - (browserMode ? 0 : 137);
  const n = Math.max(0, Math.floor(room / 40));
  return n >= props.actions.length ? props.actions.length : Math.max(0, Math.floor((room - 40) / 40));
});
const shown = computed(() => props.actions.slice(0, fits.value));
const folded = computed(() => props.actions.slice(fits.value));

function onDbl(e: MouseEvent) {
  if (!browserMode && !(e.target as Element).closest('button, a, input')) void host.call('window:toggleMaximize');
}
function onKey(e: KeyboardEvent) {
  if (e.altKey && e.code === 'KeyV' && props.views?.length) {
    e.preventDefault();
    viewMenu.value = !viewMenu.value;
  }
}

let ro: ResizeObserver | undefined;
let off: (() => void) | undefined;
const onFocus = () => (focused.value = true);
const onBlur = () => (focused.value = false);
onMounted(async () => {
  ro = new ResizeObserver(([e]) => e && (width.value = e.contentRect.width));
  if (bar.value) ro.observe(bar.value);
  window.addEventListener('focus', onFocus);
  window.addEventListener('blur', onBlur);
  window.addEventListener('keydown', onKey);
  if (browserMode) return;
  off = host.on('window:maximized', (m) => (maximized.value = m));
  maximized.value = await host.call('window:isMaximized');
});
onBeforeUnmount(() => {
  ro?.disconnect();
  off?.();
  window.removeEventListener('focus', onFocus);
  window.removeEventListener('blur', onBlur);
  window.removeEventListener('keydown', onKey);
});
</script>

<style lang="scss">
.mm-winbar {
  display: flex; align-items: center; gap: 4px;
  height: 44px; padding: 0 0 0 6px;
  background: var(--hd-surface-chrome, linear-gradient(#3A3A3A, #141414));
  color: var(--hd-surface-chrome-fg, #fff);
  user-select: none;
  .q-btn { color: inherit !important; }
  .q-btn.mm-on { color: var(--hd-c-accent-text, #7FB0FF) !important; }
  &__lead { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 40px; }
  &__title {
    flex: 0 1 auto; min-width: 0; margin: 0 6px; padding: 0;
    font: var(--hd-font-weight-light, 300) 21px/1 var(--hd-font-family-light, inherit);
    letter-spacing: 0;
  }
  &__title--menu {
    margin: 0 2px; padding: 0 8px; min-height: 34px;
    .q-btn__content { flex-wrap: nowrap; font: var(--hd-font-weight-light, 300) 21px/1 var(--hd-font-family-light, inherit); }
  }
  &__drag { flex: 1; align-self: stretch; }
  &__viewicon { opacity: .7; }
  &__views { width: 52px; height: 44px; .q-btn__content { flex-wrap: nowrap; } }
  &__actions, &__ctl { flex: none; display: inline-flex; align-items: center; }
  &__actions .q-btn { width: 40px; height: 44px; }
  &__ctl .q-btn { width: 44px; height: 44px; }
  &__sep { flex: none; width: 1px; height: 22px; margin: 0 2px; background: rgba(255, 255, 255, .16); }
  &__close:hover { background: var(--hd-color-palette-warning, #DA201E) !important; color: #fff !important; }
  // Inactive windows show their header at half strength.
  &.is-blurred > * { opacity: .5; }
}
.mm-appicon { border-radius: 0; }
.mm-viewmark {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; border-radius: 7px;
  box-shadow: inset 0 0 0 1px var(--hd-c-divider);
  &.is-on { background: var(--hd-accent); box-shadow: none; color: #fff; }
}
</style>
