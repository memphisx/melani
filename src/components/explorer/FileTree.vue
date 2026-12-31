<template>
  <div class="column no-wrap fit">
    <RenameFile ref="renameFile" />
    <AppHeader :title="rootName" :subtitle="root">
      <q-btn flat dense round size="sm" icon="note_add" :aria-label="$t('New file')" @click="newFile()">
        <q-tooltip>{{ $t('New file') }}</q-tooltip>
      </q-btn>
      <q-btn flat dense round size="sm" icon="refresh" :aria-label="$t('Refresh')" @click="reload">
        <q-tooltip>{{ $t('Refresh') }}</q-tooltip>
      </q-btn>
      <q-btn flat dense round size="sm" icon="close" :aria-label="$t('Close folder')" @click="ws.closeFolder()">
        <q-tooltip>{{ $t('Close folder') }}</q-tooltip>
      </q-btn>
    </AppHeader>
    <!-- Tabs in the sidebar (setting): switch between the project's files and the open documents. -->
    <div v-if="sideTabs" class="row justify-center q-pt-sm">
      <q-tabs v-model="ui.sidePane" dense class="mm-neutral-seg">
        <q-tab name="files" :label="$t('Files')" />
        <q-tab name="open" :label="`Open (${docs.docs.length})`" />
      </q-tabs>
    </div>
    <template v-if="!sideTabs || ui.sidePane === 'files'">
    <q-input v-model="filter" dense clearable :placeholder="$t('Filter files')" class="q-pa-sm">
      <template #prepend><q-icon name="search" size="xs" /></template>
    </q-input>
    <q-scroll-area class="col" @contextmenu="(e: MouseEvent) => ui.showContextMenu(e, rootMenu())">
      <q-tree
        :key="treeKey"
        v-model:selected="selected"
        v-model:expanded="expanded"
        :nodes="nodes"
        node-key="path"
        label-key="name"
        :filter="filter ?? ''"
        dense
        no-transition
        no-nodes-label="Empty folder"
        class="q-pa-xs mm-tree"
        @lazy-load="onLazyLoad"
        @update:selected="onSelect"
      >
        <template #default-header="{ node }">
          <div class="row no-wrap items-center full-width" @contextmenu="(e: MouseEvent) => ui.showContextMenu(e, nodeMenu(node, e.currentTarget as HTMLElement))">
          <q-icon :name="iconFor(node)" size="18px" class="q-mr-sm" :class="node.isDir ? 'mm-accent-text' : 'mm-text-3'" />
          <span class="ellipsis">{{ node.name }}</span>
          </div>
        </template>
      </q-tree>
    </q-scroll-area>
    </template>
    <DocTabs v-else vertical class="col" />
  </div>
</template>

<script setup lang="ts">
import { useBookmarks } from '@/composables/bookmarks';
import RenameFile from './RenameFile.vue';
import AppHeader from '@/components/AppHeader.vue';
import DocTabs from '@/components/editor/DocTabs.vue';
import { useSettingsStore } from '@/stores/settings';
import { NARROW_AT } from '@/components/window/types';
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import type { QTreeLazyLoadParams, QTreeNode } from 'quasar';
import type { FileNode } from 'src-shared/host-api';
import { useWorkspaceStore, MD_EXT } from '@/stores/workspace';
import { useDocumentsStore } from '@/stores/documents';
import { host } from '@/boot/host';
import { renamePath } from '@/services/history';
import { useUiStore, type MenuItem } from '@/stores/ui';

type Node = FileNode & QTreeNode & { lazy?: boolean };

const $q = useQuasar();
const ws = useWorkspaceStore();
const docs = useDocumentsStore();
const ui = useUiStore();
const settings = useSettingsStore();
// Narrow windows keep the files only: there the document count opens the picker.
const sideTabs = computed(() => settings.s.tabsAt === 'side' && $q.screen.width >= NARROW_AT);
const root = computed(() => ws.root ?? '');
const { items: folders, toggle: toggleFolder } = useBookmarks(() => 'folders:' + root.value);
const rootName = computed(() => root.value.split(/[\\/]/).pop() ?? '');
const nodes = ref<Node[]>([]);
const expanded = ref<string[]>([]);
const selected = ref<string | null>(null);
const filter = ref<string | null>('');
const treeKey = ref(0);
const renameFile = ref<InstanceType<typeof RenameFile>>();

const toNodes = (list: FileNode[]): Node[] =>
  list
    .filter((f) => f.isDir || MD_EXT.test(f.name))
    .sort((a, b) => Number(b.isDir && folders.value.includes(b.path)) - Number(a.isDir && folders.value.includes(a.path)))
    .map((f) => ({ ...f, lazy: f.isDir, selectable: !f.isDir }));

async function reload() {
  if (!ws.root) return (nodes.value = []);
  nodes.value = toNodes(await ws.readDir(ws.root));
  treeKey.value++; // re-trigger lazy loading of expanded folders
}

async function onLazyLoad({ node, done, fail }: QTreeLazyLoadParams) {
  try {
    done(toNodes(await ws.readDir((node as Node).path)));
  } catch {
    fail();
  }
}

function onSelect(p: string | null) {
  if (p) void docs.open(p);
}

function iconFor(n: Node) {
  if (n.isDir && folders.value.includes(n.path)) return 'push_pin';
  if (n.isDir) return expanded.value.includes(n.path) ? 'folder_open' : 'folder';
  return 'description';
}

function newFile(dir = ws.root) {
  $q.dialog({
    title: 'New file',
    prompt: { model: 'untitled.md', type: 'text' },
    cancel: true,
  }).onOk(async (name: string) => {
    const p = `${dir}/${name.endsWith('.md') ? name : name + '.md'}`;
    try {
      await host.call('fs:writeFile', { path: p, content: '', expected: null });
    } catch (error) {
      $q.notify({ type: 'negative', message: String(error) });
      return;
    }
    await reload();
    void docs.open(p);
  });
}

function newFolder(dir = ws.root) {
  $q.dialog({ title: 'New folder', prompt: { model: 'New folder', type: 'text' }, cancel: true })
    .onOk(async (name: string) => {
      if (!name.trim()) return;
      await host.call('fs:mkdir', { path: `${dir}/${name.trim()}` });
      await reload();
    });
}

const parentOf = (p: string) => p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')));

function rename(n: Node) {
  $q.dialog({ title: `Rename ${n.isDir ? 'folder' : 'file'}`, prompt: { model: n.name, type: 'text' }, cancel: true, ok: { label: 'Rename', color: 'primary' } })
    .onOk(async (name: string) => {
      name = name.trim();
      if (!name || name === n.name) return;
      const to = `${parentOf(n.path)}/${name}`;
      try {
        await host.call('fs:rename', { from: n.path, to });
        await renamePath(n.path, to);
        docs.renamed(n.path, to);
        await reload();
      } catch (e) {
        $q.notify({ type: 'negative', message: (e as Error).message });
      }
    });
}

// Etesian QueryDialog: title = question, message = consequence, accept = verb.
function trash(n: Node) {
  $q.dialog({
    title: `Move ${n.name} to the trash?`,
    message: n.isDir ? 'The folder and everything in it go to the system trash.' : 'It goes to the system trash. Its history stays, so you can recover it here too.',
    cancel: true,
    ok: { label: 'Move to trash', color: 'negative' },
  }).onOk(async () => {
    await host.call('fs:trash', { path: n.path });
    await reload();
  });
}

function nodeMenu(n: Node, target: HTMLElement): MenuItem[] {
  const copyPath: MenuItem = { id: 'path', label: 'Copy path', icon: 'content_copy', run: () => navigator.clipboard.writeText(n.path) };
  const common: MenuItem[] = [
    { id: 'rename', label: 'Rename…', icon: 'drive_file_rename_outline', divider: true, run: () => n.isDir ? rename(n) : renameFile.value?.open(n.path, target) },
    copyPath,
    { id: 'trash', label: 'Move to trash', icon: 'delete', destructive: true, divider: true, run: () => trash(n) },
  ];
  if (n.isDir) {
    return [
      { id: 'pin', label: folders.value.includes(n.path) ? 'Unpin folder' : 'Pin folder', icon: 'push_pin',
        run: () => { toggleFolder(n.path); return reload(); } },
      { id: 'newFile', label: 'New file here…', icon: 'note_add', run: () => newFile(n.path) },
      { id: 'newFolder', label: 'New folder here…', icon: 'create_new_folder', run: () => newFolder(n.path) },
      ...common,
    ];
  }
  return [
    { id: 'open', label: 'Open', icon: 'description', run: () => docs.open(n.path) },
    { id: 'history', label: 'File history…', icon: 'history', run: async () => { await docs.open(n.path); ui.historyOpen = true; } },
    ...common,
  ];
}

function rootMenu(): MenuItem[] {
  return [
    { id: 'newFile', label: 'New file…', icon: 'note_add', run: () => newFile() },
    { id: 'newFolder', label: 'New folder…', icon: 'create_new_folder', run: () => newFolder() },
    { id: 'refresh', label: 'Refresh', icon: 'refresh', divider: true, run: reload },
    { id: 'path', label: 'Copy folder path', icon: 'content_copy', run: () => navigator.clipboard.writeText(ws.root ?? '') },
  ];
}

watch(() => ws.root, reload, { immediate: true });
let t: ReturnType<typeof setTimeout> | undefined;
watch(() => ws.treeRev, () => {
  clearTimeout(t);
  t = setTimeout(() => void reload(), 200);
});
watch(() => docs.activeId, (id) => (selected.value = id));
</script>

<style lang="scss">
.mm-tree .q-tree__node-header { padding: 2px 4px; border-radius: 4px; }
</style>
