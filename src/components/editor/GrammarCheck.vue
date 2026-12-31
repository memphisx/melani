<template>
  <q-expansion-item dense :label="$t('Grammar')" header-class="q-px-none" @hide="clear">
    <p class="text-caption">
      Check sends the entire Markdown draft to your local LanguageTool server on 127.0.0.1:8081. Review suggestions
      before applying them.
    </p>
    <q-btn
      dense
      flat
      no-caps
      class="mm-accent-text"
      :label="request ? 'Cancel' : 'Check grammar'"
      @click="request ? clear() : run()"
    />
    <div role="status">{{ status }}</div>
    <div v-if="issue" class="q-my-sm">
      <div>{{ issue.message }}</div>
      <div class="text-caption">
        {{ text.slice(Math.max(0, issue.offset - 30), issue.offset)
        }}<strong>{{ text.slice(issue.offset, issue.offset + issue.length) }}</strong
        >{{ text.slice(issue.offset + issue.length, issue.offset + issue.length + 30) }}
      </div>
      <q-btn
        v-for="(word, i) in issue.replacements"
        :key="i"
        dense
        flat
        no-caps
        class="mm-accent-text"
        :label="word || 'Delete'"
        @click="apply(word)"
      />
      <q-btn dense flat no-caps :label="$t('Skip')" @click="issues.shift()" />
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { checkGrammar, type Correction } from '@/services/grammar';
import { useDocumentsStore } from '@/stores/documents';
const docs = useDocumentsStore();
const issues = ref<Correction[]>([]);
const issue = computed(() => issues.value[0]);
const status = ref('');
const request = shallowRef<AbortController>();
const text = computed(() => docs.active?.content ?? '');
function clear() {
  request.value?.abort();
  request.value = undefined;
  issues.value = [];
  status.value = '';
}
watch([text, () => docs.activeId], clear, { flush: 'sync' });
onBeforeUnmount(clear);
async function run() {
  clear();
  const controller = new AbortController();
  request.value = controller;
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const matches = await checkGrammar(text.value, controller.signal);
    if (request.value !== controller) return;
    issues.value = matches;
    status.value = matches.length ? 'Review suggestions. Check again after editing.' : 'No suggestions.';
  } catch (e) {
    if (request.value === controller) status.value = 'Check local LanguageTool and browser permissions. ' + String(e);
  } finally {
    clearTimeout(timer);
    if (request.value === controller) request.value = undefined;
  }
}
function apply(word: string) {
  if (!docs.active || !issue.value) return;
  const { offset, length } = issue.value;
  docs.update(docs.active.id, text.value.slice(0, offset) + word + text.value.slice(offset + length));
  clear();
}
</script>
