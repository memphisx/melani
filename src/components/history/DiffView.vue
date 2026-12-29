<template>
  <pre class="mm-diff mm-mono q-ma-none"><span
    v-for="(d, i) in parts" :key="i" :class="d[0] === 1 ? 'mm-diff--add' : d[0] === -1 ? 'mm-diff--del' : ''"
  >{{ d[1] }}</span></pre>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { diff_match_patch } from 'diff-match-patch';

const props = defineProps<{ before: string; after: string }>();
const dmp = new diff_match_patch();
const parts = computed(() => {
  const d = dmp.diff_main(props.before, props.after);
  dmp.diff_cleanupSemantic(d);
  return d;
});
</script>

<style lang="scss">
.mm-diff {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 13px;
  line-height: 1.55;
  &--add { background: rgba($positive, 0.22); }
  &--del { background: rgba($negative, 0.18); text-decoration: line-through; }
}
</style>
