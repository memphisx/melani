<template>
  <div class="mm-wysiwyg fit scroll" :class="{ 'mm-typewriter': settings.s.typewriter && !readonly }" ref="scroller" @scroll="onScroll">
    <TableTools v-if="!readonly" ref="tableTools" />
    <div ref="host" @click="focusPaper" class="mm-wysiwyg__page" :lang="settings.s.language" :class="{ 'mm-drop':settings.s.customStyle&&settings.s.documentStyle.dropCap,'mm-caps':settings.s.customStyle&&settings.s.documentStyle.smallCaps,'is-full': settings.s.pageLayout === 'full' }" :style="pageStyle" />
  </div>
</template>

<script setup lang="ts">
import {usePageMargins} from '@/composables/pageMargins';
import { useWikiEditor } from '@/composables/wikiEditor';
import { useUiStore } from '@/stores/ui';
import { useDocumentsStore } from '@/stores/documents';
import { frontMatter } from '@/services/markdown';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { documentStyle } from '@/services/documentStyle';
import { PAPER } from '@/services/export';
import { Editor, remarkStringifyOptionsCtx, parserCtx, rootCtx, defaultValueCtx, editorViewOptionsCtx, editorViewCtx } from '@milkdown/kit/core';
import {
  commonmark,
  toggleStrongCommand, toggleEmphasisCommand, toggleInlineCodeCommand, wrapInHeadingCommand,
  turnIntoTextCommand, wrapInBulletListCommand, wrapInOrderedListCommand, wrapInBlockquoteCommand,
  createCodeBlockCommand, insertHrCommand, toggleLinkCommand, insertImageCommand,
} from '@milkdown/kit/preset/commonmark';
import TableTools from './TableTools.vue';
import { gfm, toggleStrikethroughCommand, insertTableCommand, addRowBeforeCommand, addRowAfterCommand } from '@milkdown/kit/preset/gfm';
import { history, undoCommand, redoCommand } from '@milkdown/kit/plugin/history';
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/kit/plugin/listener';
import { clipboard } from '@milkdown/kit/plugin/clipboard';
import { $prose, callCommand, insertPos, replaceAll } from '@milkdown/kit/utils';
import { imageSchema } from '@milkdown/kit/preset/commonmark';
import { documentImages, imageCss, imageStyle, imageTitle } from '@/services/images';
import { resolveImageSrc } from '@/services/drop';
import { Plugin, PluginKey, Selection, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { renderedBlocks } from '@/composables/renderedBlocks';
import type { Node as PMNode } from '@milkdown/kit/prose/model';
import type { EditorHandle, FormatCmd } from './format';

const props = defineProps<{
  modelValue: string;
  externalRev: number;
  readonly?: boolean;
  isolated?: boolean;
  fontSize: number;
  /** folder of the document, for relative image paths */
  baseDir?: string | null | undefined;
  /** annotation highlights, matched by visible text */
  marks?: { id: string; text: string; focused?: boolean }[];
}>();
const emit = defineEmits<{ 'update:modelValue': [string]; scroll: [number] }>();

const ui = useUiStore();
const docs = useDocumentsStore();
const wiki = props.isolated ? undefined : useWikiEditor(refreshMarks);
const settings = useSettingsStore();
// Page view: a sheet the width of the chosen paper (at 96 dpi), at least one page tall. Full width: the window's width.
const pageStyle = computed(() => {
  const p = PAPER[settings.s.paperSize];
  const style = documentStyle(settings.s.customStyle ? settings.s.documentStyle : undefined);
  const typography = style ? {
    ...(style.hyphenate?{hyphens:'auto' as const}:{}),
    fontSize: style.size + 'pt', fontFamily: style.font, lineHeight: style.line,
    '--mm-paragraph-gap': style.gap + 'pt',
    '--mm-page-margin': style.margin + 'mm',
  } : { fontSize: props.fontSize + 'px' };
  if (settings.s.pageLayout === 'full') return typography;
  const ratio = parseFloat(p.h) / parseFloat(p.w);
  return { ...typography, width: `${p.px}px`, minHeight: `${Math.round(p.px * ratio)}px` };
});
const tableTools = ref<InstanceType<typeof TableTools>>();
const host = ref<HTMLElement>();
const scroller = ref<HTMLElement>();
const pagesReady=usePageMargins(host,()=>props.modelValue);
let editor: Editor | null = null;
/** last markdown we emitted or loaded — avoids feedback loops */
let header = frontMatter(props.modelValue);
let lastMd = props.modelValue.slice(header.length);
let disposed = false;
let replacing = false;

// ---- annotation highlights (match visible text inside text blocks) ----
const markKey = new PluginKey<DecorationSet>('mm-annotations');
const stripMd = (t: string) => t.replace(/[*_`~]|^#{1,6}\s|^>\s|^[-+*]\s|\[|\]\([^)]*\)/gm, '').trim();
function buildDecos(doc: PMNode): DecorationSet {
  const decos = props.isolated ? [] : renderedBlocks(doc);
  for (const m of props.marks ?? []) {
    const needle = stripMd(m.text);
    if (!needle) continue;
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      const text = node.textContent;
      const i = text.indexOf(needle.split('\n')[0] ?? needle);
      if (i >= 0) {
        const len = Math.min(needle.length, text.length - i);
        decos.push(
          Decoration.inline(pos + 1 + i, pos + 1 + i + len, {
            class: m.focused ? 'mm-anno mm-anno--focused' : 'mm-anno',
            'data-anno': m.id,
          }),
        );
        return false;
      }
      return false;
    });
  }
  wiki?.decorate(doc, decos);
  return DecorationSet.create(doc, decos);
}
const annotationPlugin = $prose(
  () =>
    new Plugin<DecorationSet>({
      key: markKey,
      state: {
        init: (_c, state) => buildDecos(state.doc),
        apply: (tr, old) => (tr.getMeta(markKey) || tr.docChanged ? buildDecos(tr.doc) : old),
      },
      props: { handleDOMEvents: { click: (_view, e) => wiki?.activate(e) ?? false, keydown: (_view, e) => wiki?.activate(e) ?? false }, decorations: (state) => markKey.getState(state) },
    }),
);
function refreshMarks() {
  editor?.action((ctx) => {
    const view = ctx.get(editorViewCtx);
    view.dispatch(view.state.tr.setMeta(markKey, true));
  });
}
watch(() => props.marks, refreshMarks, { deep: true });

onMounted(async () => {
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, host.value!);
      ctx.update(remarkStringifyOptionsCtx, options => {
        const text = options.handlers!.text!;
        return { ...options, handlers: { ...options.handlers, text: (node, parent, state, info) =>
          text(node, parent, state, info).replace(/\\\[\\\[(?=[^\[\]\r\n]+\]\])/g, '[[') } };
      });
      header = frontMatter(props.modelValue);
      lastMd = props.modelValue.slice(header.length);
      ctx.set(defaultValueCtx, lastMd);
      // Publish edits before a shortcut, tab switch or unmount can read the old buffer.
      ctx.set(listenerConfigCtx, { debounce: 0 });
      ctx.update(editorViewOptionsCtx, (prev) => ({ ...prev, editable: () => !props.readonly }));
      ctx.get(listenerCtx).markdownUpdated((_c, md) => {
        if (disposed || replacing || props.readonly || md === lastMd) return;
        lastMd = md;
        emit('update:modelValue', header + (header && !header.endsWith('\n') && md ? '\n' : '') + md);
      });
    })
    .use(commonmark)
    // Show local images (relative to the document, or absolute) through the host's image scheme; the Markdown keeps the path.
    .use(imageSchema.extendSchema((prev) => (ctx) => {
      const base = prev(ctx);
      return {
        ...base,
        // The DOM shows the resolved URL; the node (and so the Markdown) keeps the original in data-src.
        toDOM: (node) => {
          const out = base.toDOM!(node) as [string, Record<string, string>];
          const src = String(node.attrs.src ?? '');
          const title = String(node.attrs.title ?? '');
          const style = imageStyle(title);
          const css = imageCss(style);
          const image = ['img', { ...out[1], src: props.isolated && !/^data:image\/(png|jpeg|gif|webp);base64,/i.test(src) ? 'data:,' : resolveImageSrc(src, props.baseDir ?? null), 'data-src': src,
            title: style.title, 'data-md-title': title, style: css.image }] as const;
          if (!css.block) return image;
          return ['span', { style: css.wrapper, 'data-mm-figure': '' }, image,
            ...(style.caption ? [['span', { style: 'display:block;font-size:0.9em' }, style.caption] as const] : [])];
        },
        parseDOM: [{
          tag: 'span[data-mm-figure]',
          getAttrs: (dom) => {
            const el = (dom as HTMLElement).querySelector('img');
            return el ? { src: el.dataset.src ?? el.src, alt: el.alt, title: el.dataset.mdTitle ?? el.title } : false;
          },
        }, {
          tag: 'img[src]',
          getAttrs: (dom) => {
            const el = dom as HTMLImageElement;
            return { src: el.getAttribute('data-src') ?? el.getAttribute('src') ?? '', alt: el.getAttribute('alt') ?? '', title: el.dataset.mdTitle ?? el.title };
          },
        }],
      };
    }))
    .use(gfm)
    .use(history)
    .use(listener)
    .use(clipboard)
    .use(annotationPlugin)
    .create();
  if (disposed) await editor.destroy();
  else {
    if(props.isolated) editor.action(ctx=>ctx.get(editorViewCtx).dom.setAttribute('spellcheck','false'));
    syncContent(props.modelValue); pagesReady(); followJump();
  }
});

onBeforeUnmount(() => {
  disposed = true;
  wiki?.dispose();
  void editor?.destroy();
});

function syncContent(v: string) {
  header = frontMatter(v);
  v = v.slice(header.length);
  if (!editor || v === lastMd) return;
  lastMd = v;
  replacing = true;
  try {
    editor.action(replaceAll(v, true));
  } finally {
    replacing = false;
  }
}

watch(
  () => [props.externalRev, props.modelValue] as const,
  ([, v]) => syncContent(v),
);

function onScroll() {
  const s = scroller.value;
  if (s) emit('scroll', s.scrollTop / Math.max(1, s.scrollHeight - s.clientHeight));
}

const handle: EditorHandle = {
  insertReference(label, body) {
    if (!editor || props.readonly) return false;
    return editor.action(ctx => {
      const view = ctx.get(editorViewCtx);
      const { schema, selection, tr } = view.state;
      const type = schema.nodes.footnote_reference!;
      const pos = selection.$to;
      if (!pos.parent.canReplaceWith(pos.index(), pos.index(), type)) return false;
      tr.insert(pos.pos, type.create({ label }));
      if (body) {
        const definition = ctx.get(parserCtx)('[^' + label + ']: ' + body)?.firstChild;
        if (definition?.type.name !== 'footnote_definition') return false;
        tr.insert(tr.doc.content.size, definition);
      }
      view.dispatch(tr);
      return true;
    });
  },
  insertImage(md) {
    if (!editor || props.readonly) return;
    const item = documentImages(md)[0];
    if (item) editor.action(callCommand(insertImageCommand.key, {
      src: item.url, alt: item.alt, title: imageTitle(item.style),
    }));
  },
  insertBlock(md) {
    if (!editor || props.readonly) return;
    editor.action(ctx => {
      const view = ctx.get(editorViewCtx);
      insertPos(md, view.state.selection.head, false)(ctx);
      view.focus();
    });
  },
  insertAt(md, at) {
    if (!editor || props.readonly) return;
    editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const pos = (at && view.posAtCoords({ left: at.x, top: at.y })?.pos) ?? view.state.selection.head;
      insertPos(md, pos, true)(ctx);
      view.focus();
    });
  },
  exec(cmd: FormatCmd, arg?: string) {
    if (!editor || props.readonly) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const run = (key: any, payload?: unknown) => editor!.action(callCommand(key, payload as never));
    switch (cmd) {
      case 'bold': return run(toggleStrongCommand.key);
      case 'italic': return run(toggleEmphasisCommand.key);
      case 'strike': return run(toggleStrikethroughCommand.key);
      case 'code': return run(toggleInlineCodeCommand.key);
      case 'h1': return run(wrapInHeadingCommand.key, 1);
      case 'h2': return run(wrapInHeadingCommand.key, 2);
      case 'h3': return run(wrapInHeadingCommand.key, 3);
      case 'paragraph': return run(turnIntoTextCommand.key);
      case 'bulletList': return run(wrapInBulletListCommand.key);
      case 'orderedList': return run(wrapInOrderedListCommand.key);
      case 'taskList': return run(wrapInBulletListCommand.key);
      case 'quote': return run(wrapInBlockquoteCommand.key);
      case 'codeBlock': return run(createCodeBlockCommand.key);
      case 'hr': return run(insertHrCommand.key);
      case 'table': {
        const opened = editor.action(ctx => tableTools.value?.show(ctx.get(editorViewCtx),
          before => run(before ? addRowBeforeCommand.key : addRowAfterCommand.key)));
        if (!opened) return run(insertTableCommand.key);
        return;
      }
      case 'link': return run(toggleLinkCommand.key, { href: arg ?? 'https://' });
      case 'image': return run(insertImageCommand.key, { src: arg ?? '' });
      case 'undo': return run(undoCommand.key);
      case 'redo': return run(redoCommand.key);
    }
  },
  focus() {
    editor?.action((ctx) => ctx.get(editorViewCtx).focus());
  },
  getSelection() {
    if (!editor) return null;
    return editor.action((ctx) => {
      const view = ctx.get(editorViewCtx);
      const { from, to } = view.state.selection;
      const text = view.state.doc.textBetween(from, to, '\n');
      // Offsets in markdown are resolved by the caller via text-quote matching.
      return { text, start: -1, end: -1 };
    });
  },
};

function scrollToRatio(ratio: number) {
  const s = scroller.value;
  if (s) s.scrollTop = ratio * (s.scrollHeight - s.clientHeight);
}

function followJump() {
  const target = ui.destination;
  if (props.isolated || !editor || props.readonly || !target || target.id !== docs.activeId) return;
  ui.destination = undefined;
  const { heading, block } = target.range;
  if (heading !== undefined) return revealHeading(heading);
  editor.action(ctx => {
    const view = ctx.get(editorViewCtx);
    let found = false;
    view.state.doc.descendants((node, pos) => {
      if (found || !node.isTextblock || node.type.spec.code) return;
      if (block) {
        const last = node.lastChild;
        if (node.type.name !== 'paragraph' || !last?.isText || last.marks.length) return;
        const id = /(?:^|\s)\^([\p{L}\p{N}_-]+)\s*$/u.exec(last.text!)?.[1];
        if (id !== block) return;
      }
      found = true;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)).scrollIntoView());
      view.focus();
      (view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'center' });
    });
  });
}
watch(() => ui.destination, followJump, { flush: 'post' });

// The sheet is taller and wider than the contenteditable. Let ProseMirror
// own native text selection and controls, including clicks in tables.
function focusPaper(event: MouseEvent) {
  const sheet = host.value;
  if (!sheet || props.readonly || event.defaultPrevented || event.button !== 0 ||
      (event.target !== sheet && event.target !== sheet.querySelector('.milkdown'))) return;
  editor?.action(ctx => {
    const view = ctx.get(editorViewCtx);
    if (!view.editable) return;
    const { doc, tr } = view.state;
    const box = view.dom.getBoundingClientRect();
    const point = view.posAtCoords({
      left: Math.max(box.left + 1, Math.min(box.right - 1, event.clientX)),
      top: event.clientY,
    });
    const selection = event.clientY < box.top ? Selection.atStart(doc)
      : event.clientY >= box.bottom ? Selection.atEnd(doc)
      : Selection.near(doc.resolve(point?.pos ?? 0));
    view.dispatch(tr.setSelection(selection).scrollIntoView());
    view.focus();
  });
}

function revealHeading(index: number) {
  editor?.action(ctx => {
    const view = ctx.get(editorViewCtx);
    let count = 0;
    view.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && count++ === index) {
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)).scrollIntoView());
        view.focus();
        (view.nodeDOM(pos) as HTMLElement | null)?.scrollIntoView({ block: 'center' });
      }
    });
  });
}

let frame = 0;
function centre() {
  if (!settings.s.typewriter || props.readonly) return;
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const pane = scroller.value;
    if (!pane || !settings.s.typewriter) return;
    editor?.action(ctx => {
      const view = ctx.get(editorViewCtx);
      if (!view.hasFocus() || !view.state.selection.empty) return;
      const caret = view.coordsAtPos(view.state.selection.head);
      pane.scrollTop += (caret.top + caret.bottom - pane.clientHeight) / 2 - pane.getBoundingClientRect().top;
    });
  });
}
onMounted(() => {
  document.addEventListener('selectionchange', centre);
  host.value?.addEventListener('focusin', centre);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(frame);
  document.removeEventListener('selectionchange', centre);
  host.value?.removeEventListener('focusin', centre);
});
defineExpose({ ...handle, scrollToRatio, revealHeading });
</script>

<style lang="scss">
.mm-wysiwyg {
  background: var(--hd-c-bg);
  &.mm-typewriter .mm-wysiwyg__page { padding-bottom: 50vh; }

  .mm-page-decoration { pointer-events:none; user-select:none;  }
  .mm-page-decoration > div {position:absolute;left:8%;right:8%;height:18px;line-height:18px;font-size:12px;color:var(--hd-c-fg-2,currentColor);white-space:nowrap;text-overflow:ellipsis;overflow:hidden;}
  .mm-page-decoration .mm-page-gap {left:-1px;right:-1px;background:var(--hd-c-bg);border-block:1px solid var(--hd-c-divider);}
  .mm-page-decoration .mm-page-number {text-align:right;}
  .mm-page-decoration .mm-page-foot {right:17%;}
  &__page {
    position: relative;
    cursor: text;
    &[style*="--mm-sheets"] {min-height:var(--mm-sheets)!important;padding-block:max(var(--mm-page-margin,56px),22px);}
    max-width: calc(100% - 48px);
    box-sizing: border-box;
    box-shadow: 0 1px 3px rgba(0, 0, 0, .12);
    margin: 24px auto;
    padding: var(--mm-page-margin, 56px) min(var(--mm-page-margin, 72px), 15%);
    background: var(--hd-c-surface);
    color: var(--hd-c-fg);
    border-radius: $generic-border-radius;
    border: 1px solid var(--hd-c-divider);
    @media (max-width: 600px) { margin: 8px; padding: 24px 20px; max-width: calc(100% - 16px); }
    // Full width (Word's Web Layout): no sheet, the text spans the window.
    &.is-full { max-width: none; width: auto; margin: 0; min-height: 100%; border: 0; border-radius: 0; box-shadow: none; padding: 32px 48px; }
    line-height: 1.7;
      }

  .ProseMirror {
    outline: none;
    caret-color: currentColor;
    white-space: pre-wrap;
    word-wrap: break-word;
    h1 { font-size: 2em; font-weight: 600; line-height: 1.25; margin: 0.67em 0; letter-spacing: normal; }
    h2 { font-size: 1.5em; font-weight: 600; line-height: 1.3; margin: 0.8em 0 0.5em; letter-spacing: normal; }
    h3 { font-size: 1.25em; font-weight: 600; line-height: 1.4; margin: 0.8em 0 0.4em; letter-spacing: normal; }
    h4, h5, h6 { font-size: 1em; font-weight: 600; margin: 0.8em 0 0.4em; letter-spacing: normal; }
    p { margin: 0 0 var(--mm-paragraph-gap, 0.8em); }
    a { color: var(--hd-c-link); }
    blockquote {
      margin: 0 0 0.8em;
      padding: 0 1em;
      border-left: 4px solid var(--hd-accent);
      color: var(--hd-c-fg-secondary);
    }
    code {
      font-family: var(--mm-mono);
      font-size: 0.9em;
      padding: 0.1em 0.35em;
      border-radius: 4px;
      background: var(--hd-c-surface-raised);
    }
    pre {
      padding: 12px 16px;
      border-radius: $generic-border-radius;
      background: var(--hd-c-surface-raised);
      border: 1px solid var(--hd-c-divider);
      overflow-x: auto;
      code { background: none; padding: 0; }
    }
    hr {
      border: none; border-top: 1px solid var(--hd-c-divider); margin: 1.5em 0;
    }
    table { border-collapse: collapse; margin: 0 0 0.8em; }
    th, td {
      border: 1px solid var(--hd-c-divider); padding: 6px 12px;
    }
    th { background: var(--hd-c-surface-raised); }
    img { max-width: 100%; }
    ul, ol { padding-left: 1.6em; margin: 0 0 0.8em; }
    li > p { margin: 0; }
  }
}
.mm-wiki { color: var(--hd-c-accent-text); text-decoration: underline; cursor: pointer; }
.mm-embed {
  display: block; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 18em; overflow: auto;
  margin: .5em 0; padding: .6em 1em; border-inline-start: 3px solid var(--hd-accent);
  background: var(--hd-c-surface-raised); color: var(--hd-c-fg-secondary);
}
</style>

<style>
.mm-drop .ProseMirror > p:first-of-type::first-letter {float:left;font-size:3em;line-height:.9;margin-inline-end:.1em}
.mm-caps .ProseMirror :is(h1,h2,h3,h4,h5,h6){font-variant-caps:small-caps}
</style>
