<template>
  <div class="column no-wrap fit">
    <q-toolbar class="q-px-sm" style="min-height: 40px">
      <q-btn-toggle v-model="filter" dense size="sm"
        :options="[{ label: 'Open', value: 'open' }, { label: 'Resolved', value: 'resolved' }]" />
      <q-space />
      <q-btn v-if="annos.open.length && docs.active" dense color="primary" icon="auto_awesome" :label="$t('Preview request')" @click="applyAll" />
    </q-toolbar>
    <q-separator />
    <q-scroll-area class="col">
      <q-list separator>
        <q-item
          v-for="a in list" :key="a.id" clickable
          :active="a.id === annos.focusedId" active-class="mm-active-note"
          @mouseenter="annos.focusedId = a.id" @mouseleave="annos.focusedId = null"
        >
          <q-item-section>
            <q-item-label caption class="mm-quote ellipsis-2-lines" :class="{ 'text-strike': !a.range }">“{{ a.exact }}”</q-item-label>
            <q-item-label class="q-mt-xs">{{ a.note }}</q-item-label>
            <q-item-label v-if="!a.range" caption class="text-negative">Text no longer found</q-item-label>
          </q-item-section>
          <q-item-section side top>
            <div class="row no-wrap">
              <q-btn v-if="a.status === 'open'" flat dense round size="sm" icon="check" @click.stop="annos.patch(a.id, { status: 'resolved' })">
                <q-tooltip>Mark resolved</q-tooltip>
              </q-btn>
              <q-btn v-else flat dense round size="sm" icon="undo" @click.stop="annos.patch(a.id, { status: 'open' })">
                <q-tooltip>Reopen</q-tooltip>
              </q-btn>
              <q-btn flat dense round size="sm" icon="delete_outline" @click.stop="annos.remove(a.id)" />
            </div>
          </q-item-section>
        </q-item>
        <q-item v-if="!list.length">
          <q-item-section class="mm-text-2 text-center q-pa-lg">
            {{ filter === 'open' ? 'No open notes. Select text in the editor and click “Note for assistant”.' : 'No resolved notes.' }}
          </q-item-section>
        </q-item>
      </q-list>
    </q-scroll-area>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useAnnotationsStore } from '@/stores/annotations';
import { useDocumentsStore } from '@/stores/documents';
import { useChatStore } from '@/stores/chat';
import { annotationPrompt } from '@/services/agents/prompts';

import { useSettingsStore } from '@/stores/settings';
const settings = useSettingsStore();
const annos = useAnnotationsStore();
const docs = useDocumentsStore();
const chat = useChatStore();
const filter = ref<'open' | 'resolved'>('open');
const list = computed(() => annos.resolved.filter((a) => a.status === filter.value));

function applyAll() {
  if (docs.active) chat.preview(annotationPrompt(docs.active, annos.open, settings.s.readOnlyTools));
}
</script>

<style lang="scss">
.mm-quote { border-left: 3px solid $warning; padding-left: 6px; font-style: italic; }
</style>
