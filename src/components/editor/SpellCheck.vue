<template>
  <q-expansion-item dense :label="'Spelling · '+mode" header-class="q-px-none" @before-show="load">
    <q-select dense v-model="mode" :label="$t('Spelling language')" :options="['Automatic','English (US)','Ελληνικά']" />
    <div v-if="error" class="text-negative">{{ error }}</div>
    <q-linear-progress v-else-if="!checker || loading" indeterminate />
    <template v-else-if="issue">
      <div class="text-caption">Possible misspellings · {{ issues.length }}{{ issues.length === 100 ? '+' : '' }}</div>
      <div class="q-my-sm">{{ source.slice(Math.max(0,issue.start-32),issue.start) }}<strong class="text-negative">{{ issue.word }}</strong>{{ source.slice(issue.start+issue.word.length,issue.start+issue.word.length+32) }}</div>
      <q-btn v-for="word in options" :key="word" dense flat no-caps class="mm-accent-text q-mr-sm" :label="word" @click="replace(word)" />
      <div>
        <q-btn flat dense no-caps :label="$t('Ignore once')" @click="index++" />
        <q-btn flat dense no-caps :label="$t('Add to dictionary')" @click="save([...personal,issue.word])" />
      </div>
    </template>
    <div v-else class="text-caption">Spelling check finished. <q-btn dense flat no-caps :label="$t('Restart')" @click="index=0" /></div>
    <q-expansion-item dense :label="$t('Personal dictionary')" header-class="q-px-none">
      <div v-for="word in personal" :key="word">{{ word }}
        <q-btn dense flat round icon="close" :aria-label="'Remove '+word" @click="save(personal.filter(w => w !== word))" />
      </div>
    </q-expansion-item>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useDocumentsStore } from '@/stores/documents';
import { greekWords } from '@/services/greek';
const mode = ref(localStorage.getItem('melani.spelling') ?? 'Automatic');
const greek = shallowRef<Set<string>>();
const loading = ref(false);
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
watch(mode,v => localStorage.setItem('melani.spelling',v));
watch([checker,mode,source],async () => {
  if (!checker.value || mode.value === 'English (US)' || greek.value || loading.value || !/\p{Script=Greek}/u.test(source.value)) return;
  loading.value = true;
  try { greek.value = await greekWords(); }
  catch { error.value = 'Could not load the Greek dictionary.'; }
  finally { loading.value = false; }
});
const issues = computed(() => checker.value?.spelling(source.value,personal.value,mode.value,greek.value) ?? []);
watch([source,personal,mode,() => docs.activeId], () => { index.value = 0; });
const issue = computed(() => issues.value[index.value]);
const options = computed(() => issue.value ? checker.value!.suggestions(issue.value.word,greek.value) : []);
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
