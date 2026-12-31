<template>
  <router-view />
</template>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import { useDocumentsStore } from '@/stores/documents';

import { useDrafts } from '@/composables/drafts';

import {scheduleJournal} from '@/composables/journal';
scheduleJournal();
useDrafts();
import {scheduleCopies} from "@/composables/localCopies";
scheduleCopies();
const docs = useDocumentsStore();
function guardClose(event: BeforeUnloadEvent) {
  if (docs.docs.some(docs.isDirty)) event.preventDefault();
}
window.addEventListener('beforeunload', guardClose);
onBeforeUnmount(() => window.removeEventListener('beforeunload', guardClose));

defineOptions({ name: 'App' });
</script>
