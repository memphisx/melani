<template>
  <!-- No folder open: the sidebar lists the open documents (Etesian vertical tabs). -->
  <div class="column no-wrap fit">
    <AppHeader :title="$t('Open documents')" :subtitle="`${docs.docs.length} open · no folder`" />
    <DocTabs vertical class="col" />
    <div v-if="!browserMode" class="q-pa-md">
      <q-btn icon="folder_open" :label="$t('Open folder')" class="full-width" @click="ws.openFolder()" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { browserMode } from '@/boot/host';
import AppHeader from '@/components/AppHeader.vue';
import DocTabs from '@/components/editor/DocTabs.vue';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';

const docs = useDocumentsStore();
const ws = useWorkspaceStore();
</script>
