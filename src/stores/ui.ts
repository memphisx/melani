import { defineStore } from 'pinia';
import { ref, shallowRef } from 'vue';
import type { Destination } from '@/services/wiki';
import type { EditorHandle } from '@/components/editor/format';

/** A context/overflow menu row. `divider` draws a hairline before the item. */
export interface MenuItem {
  id: string;
  label: string;
  icon?: string | undefined;
  keys?: string;
  disabled?: boolean;
  destructive?: boolean;
  divider?: boolean;
  run: () => unknown;
}

export const useUiStore = defineStore('ui', () => {
  const leftOpen = ref(true);
  /** sidebar pane when tabs live in the sidebar */
  const sidePane = ref<'files' | 'open'>('files');
  const rightOpen = ref(false);
  const cursor = ref({ line: 1, col: 1 });
  /** the editor that currently accepts formatting commands */
  const reviewThreads = shallowRef<import("@/services/review").Thread[]>([]);
  const activeEditor = shallowRef<EditorHandle | null>(null);
  const destination = shallowRef<{ id: string; range: Destination }>();
  const linkedNote = shallowRef<{ id: string; offset: number }>();
  const wikiRevision = ref(0);
  const writingOpen = ref(false);
  const focusMode = ref(false);
  const historyOpen = ref(false);
  const libraryOpen = ref(false);
  const trashOpen = ref(false);
  const settingsOpen = ref(false);
  /** the settings page to open on (e.g. 'drop'); the dialog clears it once shown */
  const settingsPage = ref<string | null>(null);
  const quickOpen = ref(false);
  const wizardOpen = ref(false);
  /** document picker (tab previews), the multitasking view */
  const pickerOpen = ref(false);
  /** the one context menu (Etesian XContextMenu) */
  const contextMenu = ref<{ open: boolean; x: number; y: number; items: MenuItem[] }>({ open: false, x: 0, y: 0, items: [] });
  function showContextMenu(e: MouseEvent, items: MenuItem[]) {
    e.preventDefault();
    e.stopPropagation();
    if (!items.length) return;
    let { clientX: x, clientY: y } = e;
    // Keyboard-activated (no pointer position): open under the element that was pressed.
    if (!x && !y && e.currentTarget instanceof Element) {
      const r = e.currentTarget.getBoundingClientRect();
      x = r.left; y = r.bottom;
    }
    contextMenu.value = { open: true, x, y, items };
  }
  /** set by the editor page */
  const addNote = shallowRef<() => void>(() => undefined);
  return { reviewThreads, destination, linkedNote, wikiRevision, writingOpen, focusMode, settingsPage, sidePane, addNote, pickerOpen, contextMenu, showContextMenu, leftOpen, rightOpen, cursor, activeEditor, historyOpen, libraryOpen, trashOpen, settingsOpen, quickOpen, wizardOpen };
});
