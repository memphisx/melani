<template>
  <div ref="host" class="mm-source fit" :class="{ 'mm-typewriter': settings.s.typewriter }" />
</template>

<script setup lang="ts">
import { useUiStore } from '@/stores/ui';
import { useDocumentsStore } from '@/stores/documents';
import { referenceChanges } from "@/services/references";
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { useQuasar } from 'quasar';
import { Decoration, type DecorationSet, EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, rectangularSelection, crosshairCursor, highlightActiveLineGutter } from '@codemirror/view';
import { Compartment, EditorSelection as CMSel, EditorState, StateEffect, StateField } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import { syntaxHighlighting, defaultHighlightStyle, bracketMatching, foldGutter } from '@codemirror/language';
import type { EditorHandle, FormatCmd } from './format';

export interface Mark { id: string; start: number; end: number; focused?: boolean }
const props = defineProps<{ modelValue: string; externalRev: number; fontSize: number; marks?: Mark[] }>();
const emit = defineEmits<{
  'update:modelValue': [string];
  cursor: [{ line: number; col: number }];
  scroll: [number];
}>();

const settings = useSettingsStore();
const $q = useQuasar();
const host = ref<HTMLElement>();
const ui = useUiStore();
const docs = useDocumentsStore();
let view: EditorView | null = null;
function followJump() {
  const target = ui.destination;
  if (!view || !target || target.id !== docs.activeId) return;
  ui.destination = undefined;
  const start = props.modelValue.slice(0, target.range.start).replace(/\r\n/g, '\n').length;
  revealRange(start, start);
}
watch(() => ui.destination, followJump, { flush: 'post' });
const themeComp = new Compartment();

// ---- annotation highlights ----
const setMarks = StateEffect.define<Mark[]>();
const markField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    deco = deco.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setMarks)) {
        const len = tr.state.doc.length;
        deco = Decoration.set(
          e.value
            .filter((m) => m.end > m.start && m.end <= len)
            .sort((a, b) => a.start - b.start)
            .map((m) =>
              Decoration.mark({
                class: m.focused ? 'mm-anno mm-anno--focused' : 'mm-anno',
                attributes: { 'data-anno': m.id },
              }).range(m.start, m.end),
            ),
        );
      }
    }
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});
function pushMarks() {
  view?.dispatch({ effects: setMarks.of(props.marks ?? []) });
}

function theme() {
  return EditorView.theme(
    {
      '&': {
        height: '100%',
        fontSize: `${props.fontSize}px`,
        ...($q.dark.isActive ? { backgroundColor: '#000', color: '#e6e6e6' } : {}),
      },
      '.cm-activeLine': { backgroundColor: $q.dark.isActive ? '#0c0c0c' : 'rgba(43, 87, 154, 0.05)' },
      '.cm-activeLineGutter': { backgroundColor: 'transparent' },
      '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
        backgroundColor: $q.dark.isActive ? '#1d3557' : '#cfe0f7',
      },
      '.cm-cursor': { borderLeftColor: $q.dark.isActive ? '#fff' : '#000' },
      '.cm-scroller': { fontFamily: 'var(--mm-mono)', lineHeight: '1.6' },
      '.cm-content': { padding: '16px 0' },
      '.cm-gutters': { background: 'transparent', border: 'none' },
    },
    { dark: $q.dark.isActive },
  );
}

onMounted(() => {
  view = new EditorView({
    parent: host.value!,
    state: EditorState.create({
      doc: props.modelValue,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        foldGutter(),
        history(),
        drawSelection(),
        EditorState.allowMultipleSelections.of(true),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        bracketMatching(),
        EditorView.lineWrapping,
        markdown({ base: markdownLanguage, codeLanguages: languages }),
        syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        themeComp.of(theme()),
        markField,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) {
            const text = u.state.doc.toString();
            if (text !== props.modelValue.replace(/\r\n?/g, '\n')) {
              emit('update:modelValue', props.modelValue.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text);
            }
          }
          if (u.selectionSet || u.docChanged) {
            const pos = u.state.selection.main.head;
            if (settings.s.typewriter && u.view.hasFocus) centre();
            const line = u.state.doc.lineAt(pos);
            emit('cursor', { line: line.number, col: pos - line.from + 1 });
          }
        }),
        EditorView.domEventHandlers({
          focus: () => { if (settings.s.typewriter) centre(); },
          scroll: (_e, v) => {
            const s = v.scrollDOM;
            emit('scroll', s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight));
          },
        }),
      ],
    }),
  });
  pushMarks();
  followJump();
});
watch(() => props.marks, pushMarks, { deep: true });

let frame = 0;
function centre() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    if (view && settings.s.typewriter) {
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'center' }) });
    }
  });
}
watch(() => settings.s.typewriter, on => { if (on) centre(); });
onBeforeUnmount(() => { cancelAnimationFrame(frame); view?.destroy(); });

// Content replaced from outside (reload / agent / restore / other editor)
watch(
  () => [props.externalRev, props.modelValue] as const,
  ([, v]) => {
    if (view && v.replace(/\r\n?/g, '\n') !== view.state.doc.toString()) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v } });
    }
  },
);
watch(() => [$q.dark.isActive, props.fontSize], () => view?.dispatch({ effects: themeComp.reconfigure(theme()) }));

// ---- formatting helpers (markdown text transforms) ----
function wrap(before: string, after = before, placeholder = 'text') {
  if (!view) return;
  view.dispatch(
    view.state.changeByRange((r) => {
      const sel = view!.state.sliceDoc(r.from, r.to) || placeholder;
      const insert = before + sel + after;
      return {
        changes: { from: r.from, to: r.to, insert },
        range: CMSel.range(r.from + before.length, r.from + before.length + sel.length),
      };
    }),
  );
}

function linePrefix(prefix: string, strip = /^(#{1,6}\s|>\s|[-*+]\s(\[[ x]\]\s)?|\d+\.\s)/) {
  if (!view) return;
  const { state } = view;
  const changes = [];
  const seen = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let pos = r.from; pos <= r.to; ) {
      const line = state.doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const m = strip.exec(line.text);
        changes.push({ from: line.from, to: line.from + (m?.[0].length ?? 0), insert: prefix });
      }
      pos = line.to + 1;
    }
  }
  view.dispatch({ changes });
}

function insertBlock(md: string) {
  if (!view) return;
  const doc = view.state.doc;
  const line = doc.lineAt(view.state.selection.main.to);
  const before = line.length ? '\n\n' : line.number > 1 ? '\n' : '';
  const after = line.to < doc.length ? '\n' : '';
  const insert = before + md + after;
  view.dispatch({ changes: { from: line.to, insert }, selection: { anchor: line.to + insert.length } });
  view.focus();
}

const handle: EditorHandle = {
  insertReference(label, body) {
    if (!view) return false;
    const at = view.state.selection.main.to;
    const changes = referenceChanges(view.state.doc.toString(), at, label, body);
    if (!changes) return false;
    view.dispatch({ changes, selection: { anchor: at + changes[0]!.insert.length } });
    return true;
  },
  insertImage(md) {
    if (view) view.dispatch(view.state.replaceSelection(md));
  },
  insertBlock,
  insertAt(md, at) {
    if (!view) return;
    const pos = (at && view.posAtCoords(at)) ?? view.state.selection.main.head;
    view.dispatch({ changes: { from: pos, insert: md }, selection: { anchor: pos + md.length } });
    view.focus();
  },
  exec(cmd: FormatCmd, arg?: string) {
    if (!view) return;
    switch (cmd) {
      case 'bold': return wrap('**');
      case 'italic': return wrap('_');
      case 'strike': return wrap('~~');
      case 'code': return wrap('`');
      case 'h1': return linePrefix('# ');
      case 'h2': return linePrefix('## ');
      case 'h3': return linePrefix('### ');
      case 'paragraph': return linePrefix('');
      case 'bulletList': return linePrefix('- ');
      case 'orderedList': return linePrefix('1. ');
      case 'taskList': return linePrefix('- [ ] ');
      case 'quote': return linePrefix('> ');
      case 'codeBlock': return wrap('```\n', '\n```', 'code');
      case 'hr': return insertBlock('---');
      case 'table': return insertBlock('| Column | Column |\n| --- | --- |\n| | |');
      case 'link': return wrap('[', `](${arg ?? 'https://'})`, 'link');
      case 'image': return wrap('![', `](${arg ?? ''})`, 'alt');
      case 'undo': undo(view); return;
      case 'redo': redo(view); return;
    }
  },
  focus: () => view?.focus(),
  getSelection() {
    if (!view) return null;
    const r = view.state.selection.main;
    return { text: view.state.sliceDoc(r.from, r.to), start: r.from, end: r.to };
  },
};

function scrollToRatio(ratio: number) {
  const s = view?.scrollDOM;
  if (s) s.scrollTop = ratio * (s.scrollHeight - s.clientHeight);
}

function revealRange(start: number, end: number) {
  view?.dispatch({ selection: { anchor: start, head: end }, scrollIntoView: true });
  view?.focus();
  if (settings.s.typewriter) centre();
}

defineExpose({ ...handle, scrollToRatio, revealRange, getView: () => view });
</script>

<style lang="scss">
.mm-anno {
  background: rgba($warning, 0.35);
  border-bottom: 2px solid $warning;
  border-radius: 2px;
  &--focused { background: rgba($warning, 0.7); }
}
.mm-source {
  overflow: hidden;
  &.mm-typewriter .cm-editor .cm-content { padding-bottom: 50vh; }
  .cm-editor { height: 100%; }
  .cm-editor.cm-focused { outline: none; }
}
</style>
