<template>
  <EditorPopup v-model="ui.writingOpen" :label="$t('Writing tools')" maximized @hide="finishJump"
    target=".mm-winbar__actions [data-action=writing], .mm-winbar__actions [data-overflow]">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '430px', maxWidth: '100%', maxHeight: '80vh' }">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Writing tools') }}</q-toolbar-title>
        <q-btn flat dense round icon="close" :aria-label="$t('Close writing tools')" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="scroll q-pa-md">
        <div class="text-subtitle1">{{ stats.words }} words · {{ stats.minutes }} min read</div>
        <div class="text-caption mm-text-2">{{ stats.characters }} characters · {{ stats.paragraphs }} paragraphs</div>
        <q-expansion-item v-model="expanded" dense :label="$t('Writing insights')" header-class="q-px-none">
          <div class="text-caption q-pb-sm">
            <div>{{ insights.average }} words per sentence</div>
            <div v-if="insights.grade">Estimated reading grade for English (ARI) · {{ insights.grade }}</div>
            <div v-if="activity">{{ activity.revisions }} user revisions over {{ activity.days }} active days in the last week</div>
            <div v-else-if="!docs.active?.path" class="mm-text-2">Save this document to start a revision history.</div>
            <div v-if="insights.frequent.length" class="q-mt-xs text-weight-medium">Repeated words</div>
            <div v-for="[word, count] in insights.frequent" :key="word" class="row no-wrap">
              <span class="ellipsis col">{{ word }}</span><span>{{ count }}×</span>
            </div>
          </div>
        </q-expansion-item>
        <DocumentProperties v-if="docs.active" />
        <SpellCheck v-if="docs.active" />
        <GrammarCheck v-if="docs.active" />
        <Sections v-if="docs.active" />
        <ReferenceTools v-if="docs.active" />
        <q-input type="number" min="0" max="10000000" dense :label="$t('Word goal per document')" :model-value="s.wordGoal || ''"
          hint="Applies to all documents. Clear to turn off." @update:model-value="goal" />
        <div v-if="s.wordGoal" class="q-my-md">
          <q-linear-progress rounded size="6px" :value="Math.min(1, stats.words / s.wordGoal)" />
          <div class="text-caption q-mt-xs">{{ stats.words >= s.wordGoal ? 'Goal reached' : (s.wordGoal - stats.words) + ' words to go' }}</div>
        </div>
        <div class="row items-center justify-between q-my-md">
          <q-toggle v-model="s.typewriter" :label="$t('Typewriter mode')" />
          <q-btn flat no-caps class="mm-accent-text" icon="center_focus_strong" :label="$t('Focus mode')"
            @click="startFocus" />
        </div>
        <q-expansion-item dense :label="$t('Writing session')" header-class="q-px-none">
          <div class="row q-gutter-sm">
            <q-input class="col" dense type="number" min="1" max="240" v-model.number="s.focusMinutes" :label="$t('Minutes')" />
            <q-input class="col" dense type="number" min="0" max="50000" v-model.number="s.focusWords" :label="$t('New words')" />
          </div>
          <q-btn dense flat no-caps :label="$t('Start writing session')" :disable="!docs.active || !(s.focusMinutes>=1&&s.focusMinutes<=240&&s.focusWords>=0&&s.focusWords<=50000)" @click="timed=true;startFocus()" />
        </q-expansion-item>
        <q-separator />
        <DocumentOutline v-if="!s.outlinePinned || $q.screen.width < 900" @jump="queueJump" />
        <q-toggle v-else v-model="s.outlinePinned" :label="$t('Pinned outline')" />
      </div>
    </q-card>
  </EditorPopup>
</template>

<script setup lang="ts">
import DocumentProperties from './DocumentProperties.vue';
import SpellCheck from './SpellCheck.vue';
import GrammarCheck from "./GrammarCheck.vue";
import Sections from './Sections.vue';
import ReferenceTools from "./ReferenceTools.vue";
import DocumentOutline from './DocumentOutline.vue';
import EditorPopup from './EditorPopup.vue';
import { computed, ref, watch } from 'vue';
import { writingActivity } from '@/services/history';
import { useUiStore } from '@/stores/ui';
import { useSettingsStore } from '@/stores/settings';
import { useDocumentsStore } from '@/stores/documents';
import { writingStats } from '@/services/writing';
const emit = defineEmits<{ jump: [offset: number, index: number] }>();
const ui = useUiStore();
const s = useSettingsStore().s;
const docs = useDocumentsStore();
const stats = computed(() => writingStats(ui.writingOpen ? docs.active?.content ?? '' : ''));
const expanded = ref(false);
const insights = computed(() => stats.value.insights());
const activity = ref<Awaited<ReturnType<typeof writingActivity>>>();
watch(() => expanded.value && ui.writingOpen && docs.active?.path, async (path, _, cleanup) => {
  activity.value = undefined;
  if (!path) return;
  let current = true;
  cleanup(() => { current = false; });
  const result = await writingActivity(path).catch(() => undefined);
  if (current) activity.value = result;
});
// Wait for Quasar to restore focus before moving the caret.
import {session} from '@/services/writingSession';
let timed=false;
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
    if(timed&&docs.active){
      session.value={until:Date.now()+s.focusMinutes*60000,initial:writingStats(docs.active.content).words,goal:s.focusWords,id:docs.active.id};
    }
    timed=false;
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
