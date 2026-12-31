<template>
  <nav :aria-label="$t('Document outline')" class="column no-wrap">
    <q-toolbar class="q-px-sm">
      <q-toolbar-title class="text-subtitle2">{{ $t('Outline') }}</q-toolbar-title>
      <q-btn v-if="hasMarks" flat dense round :icon="onlyMarks ? 'format_list_bulleted' : 'bookmark'"
        :aria-label="onlyMarks ? 'Show all headings' : 'Show bookmarked headings'" @click="onlyMarks = !onlyMarks" />
      <q-btn v-if="pinned" flat dense round icon="close" :aria-label="$t('Unpin outline')" @click="settings.s.outlinePinned = false" />
      <q-btn v-else-if="$q.screen.width >= 900" flat dense round icon="push_pin" :aria-label="$t('Pin outline')"
        @click="settings.s.outlinePinned = true; ui.writingOpen = false">
        <q-tooltip>Pin outline beside the editor</q-tooltip>
      </q-btn>
    </q-toolbar>
    <div v-if="!rows.length" class="text-caption mm-text-2 q-pa-sm">Add headings to navigate this document.</div>
    <q-list v-else dense :class="pinned ? 'col scroll' : ''">
      <q-item v-for="{ row, i } in visible" :key="row.key" clickable :draggable="movable(i)"
        :style="{ paddingLeft: 6 + (row.depth - 1) * 12 + 'px' }"
        @click="jump(i)" @dragstart="begin(i)" @dragend="drag = undefined"
        @dragover.prevent @drop.stop.prevent="drop(i)"
        @keydown.alt.up.prevent="move(i, row.previous)" @keydown.alt.down.prevent="move(i, row.next)">
        <q-item-section side class="q-pr-xs">
          <q-btn v-if="row.branch && !onlyMarks" dense flat round size="sm" :icon="folded.has(row.key) ? 'chevron_right' : 'expand_more'"
            :aria-expanded="!folded.has(row.key)" :aria-label="'Toggle ' + row.label" @click.stop="toggle(row.key)" />
          <span v-else class="mm-accent-text text-caption">H{{ row.depth }}</span>
        </q-item-section>
        <q-item-section style="overflow-wrap:anywhere">{{ row.label }}</q-item-section>
        <q-item-section v-if="movable(i) || docs.active?.path" side>
          <q-btn dense flat round size="sm" :icon="marked(i) ? 'bookmark' : 'more_vert'" :aria-label="'Section options for ' + row.label" @click.stop>
            <q-menu class="mm-overlay-menu">
              <q-list>
                <q-item v-if="docs.active?.path" clickable v-close-popup="1" @click="toggleMark(keys[i]!)">
                  <q-item-section>{{ marked(i) ? 'Remove bookmark' : 'Bookmark section' }}</q-item-section>
                </q-item>
                <q-item v-if="docs.active?.path" clickable v-close-popup="1" @click="copyLink(row.label)">
                  <q-item-section>Copy section link</q-item-section>
                </q-item>
                <q-item v-if="movable(i)" clickable v-close-popup="1" :disable="row.previous < 0" @click="move(i, row.previous)">
                  <q-item-section>Move section up</q-item-section>
                </q-item>
                <q-item v-if="movable(i)" clickable v-close-popup="1" :disable="row.next < 0" @click="move(i, row.next)">
                  <q-item-section>Move section down</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>
        </q-item-section>
      </q-item>
    </q-list>
    <q-btn v-if="last && last.after === content" flat dense no-caps icon="undo" :label="$t('Undo section move')" @click="undo" />
  </nav>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import { foldTitle, splitTarget } from '@/services/wiki';
import { copyToClipboard, useQuasar } from 'quasar';
import { useBookmarks } from '@/composables/bookmarks';
import { bookmarkKeys, moveSection, sections } from '@/services/outline';
import { useSettingsStore } from '@/stores/settings';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';

const props = defineProps<{ pinned?: boolean }>();
const emit = defineEmits<{ jump: [offset: number, index: number] }>();
const settings = useSettingsStore();
const docs = useDocumentsStore();
const ui = useUiStore();
const $q = useQuasar();
const content = computed(() => docs.active?.content ?? '');
const rows = computed(() => sections(content.value));
const { items: marks, toggle: toggleMark } = useBookmarks(() => 'sections:' + (docs.active?.path ?? ''));
const keys = computed(() => bookmarkKeys(rows.value));
const saved = computed(() => new Set(marks.value));
const marked = (i: number) => saved.value.has(keys.value[i]!);
const hasMarks = computed(() => keys.value.some(k => saved.value.has(k)));
const onlyMarks = ref(false);
watch(hasMarks, value => { if (!value) onlyMarks.value = false; });
const folded = ref(new Set<string>());
const last = shallowRef<{ before: string; after: string }>();
const drag = shallowRef<{ source: string; index: number }>();
watch(() => docs.activeId, () => {
  onlyMarks.value = false;
  folded.value.clear();
  last.value = drag.value = undefined;
});
const visible = computed(() => {
  const hidden = new Set<number>();
  return rows.value.flatMap((row, i) => {
    if (onlyMarks.value) return marked(i) ? [{ row, i }] : [];
    const skip = hidden.has(row.parent);
    if (skip || folded.value.has(row.key)) hidden.add(i);
    return skip ? [] : [{ row, i }];
  });
});
async function copyLink(heading: string) {
  const name = docs.active?.name.replace(/\.(md|markdown|mdx|txt)$/i, '');
  const label = name + '#' + heading;
  if (!name || splitTarget(label).name !== name || /[\[\]\r\n]/.test(label) || heading.startsWith('^') ||
      rows.value.filter(row => foldTitle(row.label) === foldTitle(heading)).length !== 1) {
    $q.notify({ message: translateNotice('Use a unique heading and a filename that can be used in wiki links.') });
    return;
  }
  try {
    await copyToClipboard('[[' + label + ']]');
    $q.notify({ message: translateNotice('Section link copied. Prefix it with ! to embed the section.') });
  } catch { $q.notify({ message: translateNotice('Could not copy the section link.') }); }
}
function toggle(key: string) {
  if (!folded.value.delete(key)) folded.value.add(key);
}
function jump(i: number) {
  const row = rows.value[i]!;
  emit('jump', row.offset, row.index);
  if (!props.pinned) ui.writingOpen = false;
}
function movable(i: number) {
  const row = rows.value[i]!;
  return !onlyMarks.value && (row.previous >= 0 || row.next >= 0);
}
function begin(index: number) {
  drag.value = { source: content.value, index };
}
function drop(i: number) {
  const item = drag.value;
  drag.value = undefined;
  if (item && item.source === content.value && item.index !== i) move(item.index, i);
}
function move(from: number, to: number) {
  if (onlyMarks.value || to < 0 || !docs.active) return;
  const before = content.value;
  const result = moveSection(before, from, to);
  if (!result) {
    $q.notify({ message: translateNotice('Move sections within one heading level and parent. Decks and unfinished blocks cannot be reordered here.') });
    return;
  }
  last.value = { before, after: result.content };
  docs.update(docs.active.id, result.content);
  if (props.pinned) void nextTick(() => jump(result.index));
}
function undo() {
  if (last.value && docs.active && last.value.after === content.value) docs.update(docs.active.id, last.value.before);
  last.value = undefined;
}
</script>
