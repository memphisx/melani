<template>
  <!--
    The editor's tool row, styled like the window decoration (Etesian browser-frame row on the chrome surface):
    fixed-size 38×40 tool buttons in groups. When the row is too narrow, whole groups fold into ⋯ in priority
    order (the same rule as the window actions); ⋯ lists them under their group names. At the right end the
    document count opens the document picker.
  -->
  <div ref="row" class="mm-toolrow" role="toolbar" :aria-label="$t('Formatting')">
    <template v-for="(g, i) in shown" :key="g.id">
      <span v-if="i > 0" class="mm-toolrow__sep" aria-hidden="true" />
      <q-btn v-if="g.id === 'style'" flat dense no-caps class="mm-tool mm-tool--text" :disable="disabled" :aria-label="$t('Paragraph style')">
        <span>{{ $t('Style') }}</span><q-icon name="expand_more" size="16px" />
        <q-menu class="mm-overlay-menu">
          <q-list dense style="min-width: 200px">
            <q-item v-for="s in STYLES" :key="s.cmd" v-close-popup clickable @click="emit('exec', s.cmd)">
              <q-item-section :class="s.cls">{{ $t(s.label) }}</q-item-section>
            </q-item>
          </q-list>
        </q-menu>
      </q-btn>
      <template v-else>
        <q-btn
          v-for="t in g.tools" :key="t.id" flat dense class="mm-tool" :icon="t.icon" :data-tool="t.id" :aria-label="$t(t.label)"
          :disable="disabled || t.disabled" :class="{ 'mm-on': t.active }" @click="t.run()"
        >
          <q-badge v-if="t.badge" floating rounded color="primary">{{ t.badge }}</q-badge>
          <q-tooltip>{{ $t(t.label) }}<template v-if="t.keys"> · {{ t.keys }}</template></q-tooltip>
        </q-btn>
      </template>
    </template>

    <span class="mm-toolrow__gap" />

    <q-btn v-if="folded.length" flat dense class="mm-tool" data-tool="more" icon="more_horiz" :aria-label="$t('More tools')">
      <q-menu class="mm-overlay-menu" anchor="bottom right" self="top right">
        <q-list dense style="min-width: 240px">
          <template v-for="g in folded" :key="g.id">
            <q-item-label header class="mm-menu-header">{{ g.label }}</q-item-label>
            <template v-if="g.id === 'style'">
              <q-item v-for="s in STYLES" :key="s.cmd" v-close-popup clickable :disable="disabled" @click="emit('exec', s.cmd)">
                <q-item-section avatar><q-icon name="title" /></q-item-section>
                <q-item-section>{{ $t(s.label) }}</q-item-section>
              </q-item>
            </template>
            <q-item v-for="t in g.tools" v-else :key="t.id" v-close-popup clickable :disable="disabled || t.disabled" @click="t.run()">
              <q-item-section avatar><q-icon :name="t.icon" /></q-item-section>
              <q-item-section>{{ $t(t.label) }}</q-item-section>
              <q-item-section v-if="t.keys" side class="mm-text-3">{{ t.keys }}</q-item-section>
            </q-item>
          </template>
        </q-list>
      </q-menu>
    </q-btn>

    <!-- Document count: opens the document picker (page previews), the only way to the documents in a narrow window. -->
    <button type="button" class="mm-doccount" :aria-label="`${count} documents: show them as pages`" @click="togglePicker">
      <span>{{ count }}</span>
      <q-tooltip>{{ $t('Open documents') }}</q-tooltip>
    </button>
  </div>
  <ImageTools v-model="imagesOpen" />
</template>

<script setup lang="ts">
import ImageTools from './ImageTools.vue';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useQuasar } from 'quasar';
import type { FormatCmd } from './format';

export interface Tool {
  id: string;
  icon: string;
  label: string;
  keys?: string;
  active?: boolean;
  disabled?: boolean;
  badge?: number;
  run: () => unknown;
}
export interface ToolGroup {
  id: string;
  label: string;
  /** higher stays visible longer */
  priority: number;
  tools: Tool[];
}

const props = defineProps<{ disabled?: boolean; count: number; extraGroups?: ToolGroup[] }>();
const emit = defineEmits<{ exec: [FormatCmd, string?]; picker: [] }>();
const $q = useQuasar();
function togglePicker(event: MouseEvent) {
  // WebKit does not focus buttons on pointer activation. Quasar needs a
  // focused opener so Escape returns to the count in both menus and dialogs.
  (event.currentTarget as HTMLButtonElement).focus({ preventScroll: true });
  emit('picker');
}

const STYLES: { cmd: FormatCmd; label: string; cls: string }[] = [
  { cmd: 'paragraph', label: 'Normal text', cls: '' },
  { cmd: 'h1', label: 'Heading 1', cls: 'text-h6' },
  { cmd: 'h2', label: 'Heading 2', cls: 'text-subtitle1 text-weight-bold' },
  { cmd: 'h3', label: 'Heading 3', cls: 'text-subtitle2 text-weight-bold' },
  { cmd: 'codeBlock', label: 'Code block', cls: 'mm-mono' },
];

const ex = (cmd: FormatCmd) => () => emit('exec', cmd);
function ask(cmd: FormatCmd, title: string, model: string) {
  $q.dialog({ title, prompt: { model, type: 'text' }, cancel: true }).onOk((v: string) => emit('exec', cmd, v));
}

const groups = computed<ToolGroup[]>(() => [
  { id: 'history', label: 'Undo', priority: 3, tools: [
    { id: 'undo', icon: 'undo', label: 'Undo', keys: '⌘Z', run: ex('undo') },
    { id: 'redo', icon: 'redo', label: 'Redo', keys: '⇧⌘Z', run: ex('redo') },
  ] },
  { id: 'style', label: 'Style', priority: 5, tools: [] },
  { id: 'inline', label: 'Text', priority: 6, tools: [
    { id: 'bold', icon: 'format_bold', label: 'Bold', keys: '⌘B', run: ex('bold') },
    { id: 'italic', icon: 'format_italic', label: 'Italic', keys: '⌘I', run: ex('italic') },
    { id: 'strike', icon: 'format_strikethrough', label: 'Strikethrough', run: ex('strike') },
    { id: 'code', icon: 'code', label: 'Inline code', run: ex('code') },
  ] },
  { id: 'blocks', label: 'Paragraph', priority: 2, tools: [
    { id: 'ul', icon: 'format_list_bulleted', label: 'Bulleted list', run: ex('bulletList') },
    { id: 'ol', icon: 'format_list_numbered', label: 'Numbered list', run: ex('orderedList') },
    { id: 'task', icon: 'checklist', label: 'Task list', run: ex('taskList') },
    { id: 'quote', icon: 'format_quote', label: 'Quote', run: ex('quote') },
  ] },
  { id: 'insert', label: 'Insert', priority: 1, tools: [
    { id: 'link', icon: 'link', label: 'Link…', run: () => ask('link', 'Link URL', 'https://') },
    { id: 'image', icon: 'image', label: 'Image…', run: () => { imagesOpen.value = true; } },
    { id: 'table', icon: 'table_chart', label: 'Table', run: ex('table') },
    { id: 'hr', icon: 'horizontal_rule', label: 'Divider', run: ex('hr') },
  ] },
  ...(props.extraGroups ?? []),
]);

// ── fold whole groups, lowest priority first, until the rest fit ──
const toolWidth = computed(() => $q.screen.lt.sm ? 44 : 38);
const TEXT = 76, SEP = 9;
const groupWidth = (g: ToolGroup) => (g.id === 'style' ? TEXT : g.tools.length * toolWidth.value) + SEP;
const imagesOpen = ref(false);
const row = ref<HTMLElement>();
const width = ref(1000);
const foldedIds = computed(() => {
  const out = new Set<string>();
  const byPriority = [...groups.value].sort((a, b) => a.priority - b.priority);
  let used = groups.value.reduce((n, g) => n + groupWidth(g), 0);
  for (const g of byPriority) {
    // Reserve More tools and the document count. ResizeObserver excludes padding.
    if (used + toolWidth.value + 44 <= width.value) break;
    out.add(g.id);
    used -= groupWidth(g);
  }
  return out;
});
const shown = computed(() => groups.value.filter((g) => !foldedIds.value.has(g.id)));
const folded = computed(() => groups.value.filter((g) => foldedIds.value.has(g.id)));

let ro: ResizeObserver | undefined;
onMounted(() => {
  ro = new ResizeObserver(([e]) => e && (width.value = e.contentRect.width));
  if (row.value) ro.observe(row.value);
});
onBeforeUnmount(() => ro?.disconnect());
</script>

<style lang="scss">
// Tool row on the chrome surface, like the window decoration.
.mm-toolrow {
  flex: none; display: flex; align-items: center; gap: 0;
  height: 44px; padding: 0 6px; min-width: 0; overflow: hidden;
  background: var(--hd-surface-chrome, linear-gradient(#3A3A3A, #141414));
  color: var(--hd-surface-chrome-fg, #fff);
  border-top: 1px solid rgba(255, 255, 255, .08);
  &__sep { flex: none; width: 1px; height: 22px; margin: 0 4px; background: rgba(255, 255, 255, .16); }
  &__gap { flex: 1; }
}
// Static size, flat, like the window bar's tool icons.
.mm-tool.q-btn {
  flex: none; width: 38px; height: 40px; min-width: 38px; min-height: 40px; padding: 0;
  color: inherit !important; background: transparent !important; border-radius: 8px;
  &::before { display: none; }
  &:hover:not(.disabled) { background: rgba(255, 255, 255, .12) !important; filter: none; }
  &.mm-on { color: var(--hd-c-accent-text, #7FB0FF) !important; }
  .q-icon { font-size: 20px; }
}
.mm-tool--text.q-btn {
  width: 76px; min-width: 76px;
  .q-btn__content { flex-wrap: nowrap; gap: 2px; font: 700 var(--hd-font-size-small, 14px)/1 var(--hd-font-family-base, inherit); }
}
// The document count: an outlined squircle-ish square with the number, as mobile browsers.
.mm-doccount {
  flex: none; display: grid; place-items: center; width: 44px; height: 44px;
  padding: 0; border: 0; background: none; color: inherit; cursor: pointer;
  span { display: grid; place-items: center; min-width: 26px; height: 26px; border: 2px solid currentColor; border-radius: 8px; }
  font: 700 12px/1 var(--hd-font-family-base, inherit);
  &:hover { background: rgba(255, 255, 255, .12); }
}
@media (max-width: 599px) {
  .mm-toolrow { height: 45px; }
  .mm-tool.q-btn { height: 44px; }
  .mm-tool.q-btn:not(.mm-tool--text) { width: 44px; min-width: 44px; }
}
.mm-menu-header { padding: 10px 16px 4px !important; font-weight: 700; font-size: 12px; }
</style>
