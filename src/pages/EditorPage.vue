<template>
  <q-page class="column no-wrap overflow-hidden" :style-fn="pageStyle">
    <template v-if="docs.docs.length">
      <WritingTools @jump="jump" />
      <FormatToolbar v-if="!ui.focusMode"
        :disabled="!doc"
        :count="docs.docs.length"
        :extra-groups="aiGroups"
        @exec="exec"
        @picker="ui.pickerOpen = !ui.pickerOpen"
      />

      <q-banner v-if="doc?.deletedOnDisk" dense class="bg-warning text-dark">
        This file was deleted on disk. Save to recreate it, or restore it from History.
        <template #action>
          <q-btn dense :label="$t('Save now')" @click="docs.save()" />
        </template>
      </q-banner>

      <div class="col row no-wrap overflow-hidden">
        <template v-if="doc && settings.s.outlinePinned && !ui.focusMode && $q.screen.width >= 900">
          <DocumentOutline pinned style="width: min(240px, 28%)" @jump="jump" />
          <q-separator vertical />
        </template>
        <div class="col relative-position" style="min-width:0" @contextmenu="editorMenu">
        <template v-if="!doc" />
        <template v-else-if="settings.s.viewMode === 'source'">
          <SourceEditor
            :key="doc.id + ':src'"
            ref="source"
            v-model="model"
            :external-rev="doc.externalRev"
            :font-size="settings.s.fontSize"
            :marks="sourceMarks"
            @cursor="(c) => (ui.cursor = c)"
          />
        </template>
        <template v-else-if="settings.s.viewMode === 'wysiwyg'">
          <WysiwygEditor
            :key="doc.id + ':wys'"
            ref="wysiwyg"
            v-model="model"
            :external-rev="doc.externalRev"
            :font-size="settings.s.fontSize"
            :base-dir="docDir"
            :marks="wysiwygMarks"
          />
        </template>
        <q-splitter v-else v-model="split" class="fit" :limits="[20, 80]">
          <template #before>
            <SourceEditor
              :key="doc.id + ':src'"
              ref="source"
              v-model="model"
              :external-rev="doc.externalRev"
              :font-size="settings.s.fontSize"
              :marks="sourceMarks"
              @cursor="(c) => (ui.cursor = c)"
              @scroll="(r) => wysiwyg?.scrollToRatio(r)"
            />
          </template>
          <template #after>
            <WysiwygEditor
              :key="doc.id + ':wys'"
              ref="wysiwyg"
              :model-value="model"
              :external-rev="doc.externalRev"
              :font-size="settings.s.fontSize"
            :base-dir="docDir"
              :marks="wysiwygMarks"
              readonly
            />
          </template>
        </q-splitter>
        <DocPicker @close="closeDoc" />
        </div>
      </div>
    </template>

    <div v-else class="col scroll q-pa-md">
      <div class="flex flex-center" style="min-height: 100%">
      <div class="column items-center text-center full-width" style="max-width: 600px; gap: 14px">
        <img :src="$q.dark.isActive ? night : day" class="full-width rounded-borders" style="aspect-ratio: 3; max-height: 30vh; object-fit: cover" alt="" />
        <div class="text-h5">Melani</div>
        <div class="text-subtitle1">{{ $t('Write with clarity.') }}</div>
        <div class="mm-text-2">{{ $t(browserMode ? 'Import a copy or start writing. Saves stay in ' + storageLabel + '.' : 'Open a file or a folder to get started.') }}</div>
        <div class="row justify-center q-gutter-sm">
          <q-btn color="primary" icon="description" :label="$t(browserMode ? 'Import file' : 'Open file')"  @click="openFile" />
          <q-btn v-if="!browserMode" icon="file_open" :label="$t('Import Office file')" @click="pickOffice" />
          <q-btn v-if="!browserMode" icon="folder_open" :label="$t('Open folder')" @click="ws.openFolder()" />
          <q-btn :icon="browserMode ? 'library_books' : 'restore'" :label="$t(browserMode ? libraryLabel : 'Recover drafts')" @click="ui.libraryOpen = true" />
          <q-btn icon="add" :label="$t('New file')" @click="docs.newUntitled()" />
        </div>
        <q-btn v-if="androidMode" flat dense icon="code" :label="$t('Source code')" @click="saveSource" />
        <q-btn v-else-if="browserMode && production" flat dense icon="code" :label="$t('Source code')" href="./source.zip" download />
        <q-list v-if="!browserMode && settings.s.recentProjects.length" dense bordered class="rounded-borders full-width text-left">
          <q-item-label header>{{ $t('Recent folders') }}</q-item-label>
          <q-item v-for="p in settings.s.recentProjects" :key="p" clickable @click="ws.openFolder(p)">
            <q-item-section avatar><q-icon name="folder" class="mm-accent-text" /></q-item-section>
            <q-item-section><q-item-label class="ellipsis">{{ p }}</q-item-label></q-item-section>
          </q-item>
        </q-list>
      </div>
      </div>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { pickOffice } from '@/composables/office';
import { androidMode, download, libraryLabel, storageLabel } from '@/services/browser';
import day from '@/assets/aegean-day.webp';
import night from '@/assets/aegean-night.webp';
import { browserMode } from '@/boot/host';
import { computed, ref, watch, watchEffect } from 'vue';
import { useQuasar } from 'quasar';
import DocumentOutline from '@/components/editor/DocumentOutline.vue';
import WritingTools from '@/components/editor/WritingTools.vue';
import SourceEditor from '@/components/editor/SourceEditor.vue';
import WysiwygEditor from '@/components/editor/WysiwygEditor.vue';
import FormatToolbar, { type ToolGroup } from '@/components/editor/FormatToolbar.vue';
import DocPicker from '@/components/editor/DocPicker.vue';
import { closeDoc } from '@/composables/closeDoc';
import { dirOf } from '@/services/drop';
import type { MenuItem } from '@/stores/ui';
import type { FormatCmd } from '@/components/editor/format';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { host } from '@/boot/host';
import { useAnnotationsStore } from '@/stores/annotations';
import { useChatStore } from '@/stores/chat';
import { annotationPrompt } from '@/services/agents/prompts';

const production = import.meta.env.QUASAR_PROD;
const $q = useQuasar();
const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const settings = useSettingsStore();
const ui = useUiStore();

const source = ref<InstanceType<typeof SourceEditor> | null>(null);
const wysiwyg = ref<InstanceType<typeof WysiwygEditor> | null>(null);
const split = ref(50);
const annos = useAnnotationsStore();
const chat = useChatStore();

import { resolveQuote } from '@/services/anchor';
const sourceMarks = computed(() => [
  ...ui.reviewThreads.flatMap(t => {
    const text = docs.active?.content ?? '';
    const range = resolveQuote(text, t);
    const offset = (n: number) => text.slice(0,n).replaceAll('\r\n','\n').length;
    return range ? [{ id: t.id, start: offset(range.start), end: offset(range.end), focused: false }] : [];
  }),
  ...(
  !settings.s.aiEnabled ? [] : annos.open.flatMap((a) => (a.range ? [{ id: a.id, ...a.range, focused: a.id === annos.focusedId }] : []))),
]);
const wysiwygMarks = computed(() => [
  ...ui.reviewThreads.map(t => ({ id: t.id, text: t.exact, focused: false })),
  ...(
  !settings.s.aiEnabled ? [] : annos.open.map((a) => ({ id: a.id, text: a.exact, focused: a.id === annos.focusedId }))),
]);

function addNote() {
  const sel = ui.activeEditor?.getSelection();
  if (!sel?.text.trim()) {
    $q.notify({ type: 'info', message: 'Select some text first, then add a note.' });
    return;
  }
  $q.dialog({
    title: 'Note for assistant',
    message: `“${sel.text.length > 140 ? sel.text.slice(0, 140) + '…' : sel.text}”`,
    prompt: { model: '', type: 'textarea', autogrow: true, outlined: true, placeholder: 'e.g. make this more concise' },
    cancel: true,
    ok: { label: 'Add note', color: 'primary' },
  }).onOk(async (note: string) => {
    if (!note.trim()) return;
    try {
      await annos.add(sel, note.trim());
    } catch (e) {
      $q.notify({ type: 'negative', message: (e as Error).message });
    }
  });
}

function applyNotes() {
  if (!doc.value) return;
  ui.rightOpen = true;
  chat.preview(annotationPrompt(doc.value, annos.open, settings.s.readOnlyTools));
}
ui.addNote = addNote;

// The assistant's tools join the tool row as their own group (folded last but one).
const aiGroups = computed<ToolGroup[]>(() =>
  !settings.s.aiEnabled ? [] : [{
    id: 'ai', label: 'Assistant', priority: 4, tools: [
      { id: 'note', icon: 'add_comment', label: 'Note for assistant', keys: '⇧⌘M', run: addNote },
      { id: 'apply', icon: 'auto_awesome', label: 'Preview note request', disabled: !annos.open.length, ...(annos.open.length ? { badge: annos.open.length } : {}), run: applyNotes },
    ],
  }],
);

// Right-click inside the editors (Etesian context menu). The read-only preview in split view only copies.
function editorMenu(e: MouseEvent) {
  if (browserMode || !doc.value) return;
  const readonly = settings.s.viewMode === 'split' && !!(e.target as Element).closest('.mm-wysiwyg');
  const sel = readonly ? window.getSelection()?.toString() ?? '' : ui.activeEditor?.getSelection()?.text ?? window.getSelection()?.toString() ?? '';
  const has = !!sel.trim();
  const edit = (cmd: 'cut' | 'copy' | 'paste' | 'selectAll') => () => host.call('edit:command', { cmd });
  const items: MenuItem[] = [
    { id: 'cut', label: 'Cut', icon: 'content_cut', keys: '⌘X', disabled: readonly || !has, run: edit('cut') },
    { id: 'copy', label: 'Copy', icon: 'content_copy', keys: '⌘C', disabled: !has, run: edit('copy') },
    { id: 'paste', label: 'Paste', icon: 'content_paste', keys: '⌘V', disabled: readonly, run: edit('paste') },
    { id: 'all', label: 'Select all', icon: 'select_all', keys: '⌘A', run: edit('selectAll') },
  ];
  if (!readonly) {
    items.push(
      { id: 'bold', label: 'Bold', icon: 'format_bold', keys: '⌘B', divider: true, disabled: !has, run: () => exec('bold') },
      { id: 'italic', label: 'Italic', icon: 'format_italic', keys: '⌘I', disabled: !has, run: () => exec('italic') },
      { id: 'code', label: 'Inline code', icon: 'code', disabled: !has, run: () => exec('code') },
    );
    if (settings.s.aiEnabled) items.push({ id: 'note', label: 'Note for assistant…', icon: 'add_comment', keys: '⇧⌘M', divider: true, disabled: !has, run: addNote });
    items.push(
      { id: 'undo', label: 'Undo', icon: 'undo', keys: '⌘Z', divider: true, run: () => exec('undo') },
      { id: 'redo', label: 'Redo', icon: 'redo', keys: '⇧⌘Z', run: () => exec('redo') },
    );
  }
  ui.showContextMenu(e, items);
}

function jump(offset: number, index: number) {
  if (source.value) source.value.revealRange(offset, offset);
  else wysiwyg.value?.revealHeading(index);
}

const doc = computed(() => docs.active);
const docDir = computed(() => (!browserMode && doc.value?.path ? dirOf(doc.value.path) : null));
const model = computed({
  get: () => doc.value?.content ?? '',
  set: (v: string) => doc.value && docs.update(doc.value.id, v),
});

// In split mode formatting goes to the editable source pane.
watchEffect(() => {
  ui.activeEditor = settings.s.viewMode === 'wysiwyg' ? wysiwyg.value : source.value;
});

watch(
  () => doc.value?.name,
  (n) => void host.call('app:setTitle', { title: n ? `${n} — Melani` : 'Melani' }),
);

const pageStyle = (offset: number) => ({ height: offset ? `calc(100vh - ${offset}px)` : '100vh' });

function exec(cmd: FormatCmd, arg?: string) {
  ui.activeEditor?.exec(cmd, arg);
  ui.activeEditor?.focus();
}

async function saveSource() {
  const source = await fetch('./source.zip');
  download('melani-source.zip', new Uint8Array(await source.arrayBuffer()));
}

async function openFile() {
  const p = await host.call('dialog:openFile');
  if (p) await docs.open(p);
}

</script>
