<template>
  <EditorPopup v-model="ui.writingOpen" label="Writing tools" maximized @hide="finishJump"
    target=".mm-winbar__actions [data-action=writing], .mm-winbar__actions [aria-label=More]">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '430px', maxWidth: '100%', maxHeight: '80vh' }">
      <q-toolbar>
        <q-toolbar-title>Writing tools</q-toolbar-title>
        <q-btn flat dense round icon="close" aria-label="Close writing tools" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="scroll q-pa-md">
        <div class="text-subtitle1">{{ stats.words }} words · {{ stats.minutes }} min read</div>
        <div class="text-caption mm-text-2">{{ stats.characters }} characters · {{ stats.paragraphs }} paragraphs</div>
        <q-input type="number" min="0" max="10000000" dense label="Word goal per document" :model-value="s.wordGoal || ''"
          hint="Applies to all documents. Clear to turn off." @update:model-value="goal" />
        <div v-if="s.wordGoal" class="q-my-md">
          <q-linear-progress rounded size="6px" :value="Math.min(1, stats.words / s.wordGoal)" />
          <div class="text-caption q-mt-xs">{{ stats.words >= s.wordGoal ? 'Goal reached' : (s.wordGoal - stats.words) + ' words to go' }}</div>
        </div>
        <div class="row items-center justify-between q-my-md">
          <q-toggle v-model="s.typewriter" label="Typewriter mode" />
          <q-btn flat no-caps class="mm-accent-text" icon="center_focus_strong" label="Focus mode"
            @click="startFocus" />
        </div>
        <q-separator />
        <div class="text-subtitle2 q-mt-md">Outline</div>
        <p v-if="!stats.outline.length" class="text-caption mm-text-2">Add headings to navigate this document.</p>
        <q-list>
          <q-item v-for="(h, index) in stats.outline" :key="h.offset" clickable v-close-popup
            :style="{ paddingLeft: (h.depth - 1) * 14 + 'px' }" @click="queueJump(h.offset, index)">
            <q-item-section side class="mm-accent-text">H{{ h.depth }}</q-item-section>
            <q-item-section>{{ h.label }}</q-item-section>
          </q-item>
        </q-list>
      </div>
    </q-card>
  </EditorPopup>
</template>

<script setup lang="ts">
import EditorPopup from './EditorPopup.vue';
import { computed } from 'vue';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import { useDocumentsStore } from '@/stores/documents';
import { writingStats } from '@/services/writing';
const emit = defineEmits<{ jump: [offset: number, index: number] }>();
const ui = useUiStore();
const s = useSettingsStore().s;
const docs = useDocumentsStore();
const stats = computed(() => writingStats(ui.writingOpen ? docs.active?.content ?? '' : ''));
// Wait for Quasar to restore focus before moving the caret.
let focusing = false;
function startFocus() {
  focusing = true;
  ui.writingOpen = false;
}
let pending: { offset: number; index: number; id: string | null } | null = null;
function queueJump(offset: number, index: number) {
  pending = { offset, index, id: docs.activeId };
}
function finishJump() {
  if (focusing) {
    focusing = false;
    ui.focusMode = true;
    ui.activeEditor?.focus();
  }
  if (pending && docs.activeId === pending.id) emit('jump', pending.offset, pending.index);
  pending = null;
}
function goal(value: string | number | null) {
  s.wordGoal = Math.min(10000000, Math.max(0, Math.floor(Number(value) || 0)));
}
</script>
