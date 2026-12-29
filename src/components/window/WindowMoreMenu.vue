<template>
  <!-- The ⋯ menu: folded actions, icon + label (+ shortcut), on the dark overlay surface. -->
  <q-menu class="mm-overlay-menu" anchor="bottom right" self="top right" :offset="[0, 2]">
    <q-list style="min-width: 240px">
      <q-item v-for="a in actions" :key="a.id" v-close-popup clickable :disable="a.disable" @click="(e: Event) => a.run(e as MouseEvent)">
        <q-item-section avatar><q-icon :name="a.icon" :class="{ 'mm-accent-text': a.active }" /></q-item-section>
        <q-item-section>{{ a.label }}</q-item-section>
        <q-item-section v-if="a.shortcut" side class="mm-text-3">{{ a.shortcut }}</q-item-section>
      </q-item>
    </q-list>
  </q-menu>
</template>

<script setup lang="ts">
import type { WinAction } from './types';

defineProps<{ actions: WinAction[] }>();
</script>
