<template>
  <q-dialog v-if="compact" v-model="open" :maximized="maximized" :persistent="persistent"
    :aria-label="label" @show="emit('show')" @hide="emit('hide')">
    <slot />
  </q-dialog>
  <q-menu v-else v-model="open" :target="anchor" no-parent-event :persistent="persistent"
    class="mm-overlay-menu" anchor="bottom right" self="top right" :aria-label="label"
    @show="emit('show')" @hide="emit('hide')">
    <slot />
  </q-menu>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import { useQuasar } from 'quasar';

const open = defineModel<boolean>({ required: true });
const props = defineProps<{ target: string; label: string; maximized?: boolean; persistent?: boolean }>();
const emit = defineEmits<{ show: []; hide: [] }>();
const $q = useQuasar();
const compact = computed(() => $q.screen.lt.sm);
const anchor = shallowRef<HTMLElement | false>(false);

// Resolve on each opening. Window actions can move into More when the window shrinks.
watch(open, (value) => {
  if (value && !compact.value) anchor.value = document.querySelector<HTMLElement>(props.target) ?? false;
}, { flush: 'sync' });
watch(compact, () => { if (!props.persistent) open.value = false; });
</script>
