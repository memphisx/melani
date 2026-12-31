<template>
  <EditorPopup v-model="open" :label="$t('Table tools')"
    target=".mm-toolrow [data-tool=table], .mm-toolrow [data-tool=more]" @hide="finish">
    <q-card style="width: min(330px, 94vw); max-height: 85vh" class="scroll">
      <q-toolbar>
        <q-toolbar-title class="text-subtitle1">{{ $t('Table tools') }}</q-toolbar-title>
        <q-btn flat round dense icon="close" :aria-label="$t('Close table tools')" v-close-popup />
      </q-toolbar>
      <q-list v-if="cell" class="q-pb-sm">
        <q-item-label header class="mm-menu-header">Row {{ cell.top + 1 }} of {{ cell.map.height }}</q-item-label>
        <q-item>
          <q-item-section>
            <div class="row justify-between">
              <q-btn v-for="item in rowTools" :key="item.label" flat dense :icon="item.icon" no-caps
                :label="item.short" :round="!item.short"
                :aria-label="item.label" :disable="item.disabled" @click="choose(item.command)">
                <q-tooltip>{{ item.label }}</q-tooltip>
              </q-btn>
            </div>
          </q-item-section>
        </q-item>
        <q-separator />
        <q-item-label header class="mm-menu-header">Column {{ cell.left + 1 }} of {{ cell.map.width }}</q-item-label>
        <q-item>
          <q-item-section>
            <div class="row justify-between">
              <q-btn v-for="item in columnTools" :key="item.label" flat dense :icon="item.icon" no-caps
                :label="item.short" :round="!item.short"
                :aria-label="item.label" :disable="item.disabled" @click="choose(item.command)">
                <q-tooltip>{{ item.label }}</q-tooltip>
              </q-btn>
            </div>
          </q-item-section>
        </q-item>
        <q-item>
          <q-item-section>Align column</q-item-section>
          <q-item-section side>
            <div class="row no-wrap">
              <q-btn v-for="align in ['left', 'center', 'right']" :key="align" flat round dense
                :icon="'format_align_' + align" :aria-label="'Align column ' + align" @click="choose(alignment(align))" />
            </div>
          </q-item-section>
        </q-item>
      </q-list>
    </q-card>
  </EditorPopup>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { Command } from '@milkdown/kit/prose/state';
import {
  isInTable, selectedRect, addColumnBefore, addColumnAfter, deleteColumn, deleteRow,
  moveTableColumn, moveTableRow, type TableRect,
} from '@milkdown/kit/prose/tables';
import EditorPopup from './EditorPopup.vue';

const open = ref(false);
const cell = shallowRef<TableRect>();
let pending: Command | undefined;
let view: EditorView | undefined;
let addRow: (before: boolean) => void;

function show(editor: EditorView, insert: typeof addRow) {
  if (!isInTable(editor.state)) return false;
  cell.value = selectedRect(editor.state);
  view = editor;
  addRow = insert;
  open.value = true;
  return true;
}
defineExpose({ show });

function choose(command: Command) {
  pending = command;
  open.value = false;
}
function finish() {
  const command = pending;
  pending = undefined;
  if (!view || view.isDestroyed || !cell.value || !isInTable(view.state)) return;
  const now = selectedRect(view.state);
  if (cell.value.table !== now.table || now.top !== cell.value.top || now.left !== cell.value.left) return;
  command?.(view.state, view.dispatch, view);
  view.focus();
}

// GFM has a single header row and at least one body row. Preserve both.
const rowTools = computed(() => {
  const { top, bottom, map } = cell.value!;
  const multiple = bottom !== top + 1;
  return [
    { label: 'Insert row above', short: 'Above', icon: 'add', disabled: !top, command: () => { addRow(true); return true; } },
    { label: 'Insert row below', short: 'Below', icon: 'add', disabled: false, command: () => { addRow(false); return true; } },
    { label: 'Move row up', icon: 'arrow_upward', disabled: multiple || top < 2, command: moveTableRow({ from: top, to: top - 1 }) },
    { label: 'Move row down', icon: 'arrow_downward', disabled: multiple || !top || bottom === map.height, command: moveTableRow({ from: top, to: top + 1 }) },
    { label: 'Delete row', icon: 'delete_outline', disabled: multiple || !top || map.height <= 2, command: deleteRow },
  ];
});
const columnTools = computed(() => {
  const { left, right, map } = cell.value!;
  const multiple = right !== left + 1;
  return [
    { label: 'Insert column before', short: 'Before', icon: 'add', disabled: false, command: addColumnBefore },
    { label: 'Insert column after', short: 'After', icon: 'add', disabled: false, command: addColumnAfter },
    { label: 'Move column left', icon: 'arrow_back', disabled: multiple || !left, command: moveTableColumn({ from: left, to: left - 1 }) },
    { label: 'Move column right', icon: 'arrow_forward', disabled: multiple || right === map.width, command: moveTableColumn({ from: left, to: left + 1 }) },
    { label: 'Delete column', icon: 'delete_outline', disabled: multiple || map.width <= 1, command: deleteColumn },
  ];
});

function alignment(align: string): Command {
  return (state, dispatch) => {
    const { map, tableStart, left, right } = selectedRect(state);
    const tr = state.tr;
    for (let row = 0; row < map.height; row++) {
      for (let col = left; col < right; col++) {
        tr.setNodeAttribute(tableStart + map.map[row * map.width + col]!, 'alignment', align);
      }
    }
    dispatch?.(tr);
    return true;
  };
}
</script>
