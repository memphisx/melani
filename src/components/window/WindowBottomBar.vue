<template>
  <!-- Narrow windows (phone pattern): the first three actions in the N9 bottom toolbar, the rest in its ⋯. -->
  <q-toolbar class="mm-bottombar">
    <q-btn
      v-for="a in below" :key="a.id" flat round :icon="a.icon" :aria-label="a.label" :disable="a.disable"
      :class="{ 'mm-on': a.active }" @click="(e: Event) => a.run(e as MouseEvent)"
    >
      <q-tooltip>{{ a.label }}</q-tooltip>
    </q-btn>
    <q-btn v-if="folded.length" flat round icon="more_vert" :aria-label="$t('More')">
      <WindowMoreMenu :actions="folded" />
    </q-btn>
  </q-toolbar>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import WindowMoreMenu from './WindowMoreMenu.vue';
import { BOTTOM_COUNT, type WinAction } from './types';

const props = defineProps<{ actions: WinAction[] }>();
const below = computed(() => props.actions.slice(0, BOTTOM_COUNT));
const folded = computed(() => props.actions.slice(BOTTOM_COUNT));
</script>

<style lang="scss">
.mm-bottombar {
  .q-btn { color: inherit; }
  .q-btn.mm-on { color: var(--hd-c-accent-text, #7FB0FF); }
}
</style>
