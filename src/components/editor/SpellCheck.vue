<template>
  <q-expansion-item dense label="Spelling · English (US)" header-class="q-px-none" @before-show="load">
    <div v-if="error" class="text-negative">{{ error }}</div>
    <q-linear-progress v-else-if="!checker" indeterminate />
    <template v-else-if="issue">
      <div class="text-caption">Possible misspellings · {{ issues.length }}{{ issues.length === 100 ? '+' : '' }}</div>
      <div class="q-my-sm">{{ source.slice(Math.max(0,issue.start-32),issue.start) }}<strong class="text-negative">{{ issue.word }}</strong>{{ source.slice(issue.start+issue.word.length,issue.start+issue.word.length+32) }}</div>
      <q-btn v-for="word in options" :key="word" dense flat no-caps class="mm-accent-text q-mr-sm" :label="word" @click="replace(word)" />
      <div>
        <q-btn flat dense no-caps label="Ignore once" @click="index++" />
        <q-btn flat dense no-caps label="Add to dictionary" @click="save([...personal,issue.word])" />
      </div>
    </template>
    <div v-else class="text-caption">Spelling check finished. <q-btn dense flat no-caps label="Restart" @click="index=0" /></div>
    <q-expansion-item dense label="Personal dictionary" header-class="q-px-none">
      <div v-for="word in personal" :key="word">{{ word }}
        <q-btn dense flat round icon="close" :aria-label="'Remove '+word" @click="save(personal.filter(w => w !== word))" />
      </div>
    </q-expansion-item>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useDocumentsStore } from '@/stores/documents';
const docs = useDocumentsStore();
import { db } from '@/services/db';
import { personalWords } from '@/services/personal';
const personal = ref<string[]>([]);
const checker = shallowRef<typeof import('@/services/spell')>();
const error = ref(''), index = ref(0);
async function load() {
  try { personal.value = await personalWords(); checker.value = await import('@/services/spell'); }
  catch { error.value = 'Could not load the English dictionary.'; }
}
const source = computed(() => docs.active?.content ?? '');
const issues = computed(() => checker.value?.spelling(source.value,personal.value) ?? []);
watch([source,personal,() => docs.activeId], () => { index.value = 0; });
const issue = computed(() => issues.value[index.value]);
const options = computed(() => issue.value ? checker.value!.suggestions(issue.value.word) : []);
async function save(words:string[]) {
  try {
    await db.transaction('rw',db.words,async () => {
      await db.words.bulkDelete(personal.value.filter(w => !words.includes(w)));
      await db.words.bulkPut(words.filter(w => !personal.value.includes(w)).map(word => ({word})));
    });
    personal.value = await personalWords();
  } catch { error.value = 'Could not save the personal dictionary.'; }
}
function replace(word:string) {
  if (!issue.value || !docs.active) return;
  const {start, word:old} = issue.value;
  docs.update(docs.active.id,source.value.slice(0,start)+word+source.value.slice(start+old.length));
}
</script>
