<template>
  <EditorPopup v-model="open" :label="$t('Export EPUB')" maximized
    target=".mm-winbar__actions [data-action=export], .mm-winbar__actions [data-overflow]">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '410px', maxWidth: '100%', maxHeight: '85vh' }">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Export EPUB') }}</q-toolbar-title>
        <q-btn flat round dense icon="close" :aria-label="$t('Close EPUB options')" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="scroll q-pa-md q-gutter-y-sm">
        <q-input dense v-model="book.title" :label="$t('Book title')" />
        <q-input dense v-model="book.author" :label="$t('Author')" />
        <q-input dense v-model="book.language" :label="$t('Language code')" hint="For example, en or el"
          :error="!valid" error-message="Enter a language code." />
        <q-file dense clearable v-model="cover" accept="image/png,image/jpeg" :label="$t('Cover image')" hint="Optional PNG or JPEG up to 8 MiB" />
        <q-toggle v-model="book.titlePage" :label="$t('Include a title page')" />
        <q-select dense emit-value map-options v-model="book.depth" :label="$t('Contents headings')"
          :options="levels" />
        <q-toggle v-model="book.showContents" :label="$t('Show contents before the text')" />
        <div class="text-caption mm-text-2">Reader navigation stays available. Linked images use alt text. Embed images in the document to include them.</div>
      </div>
      <q-card-actions align="right">
        <q-btn flat no-caps :label="$t('Cancel')" v-close-popup />
        <q-btn flat no-caps class="mm-accent-text" :label="$t('Export book')" icon="ios_share"
          :disable="!valid || !book.title.trim()" @click="submit" />
      </q-card-actions>
    </q-card>
  </EditorPopup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import EditorPopup from './EditorPopup.vue';
import type { BookOptions } from '@/services/epub';

const open = defineModel<boolean>({ required: true });
const props = defineProps<{ name: string }>();
const emit = defineEmits<{ export: [options: BookOptions] }>();
const levels = Array.from({ length: 6 }, (_, i) => ({ value: i + 1, label: i ? 'H1 through H' + (i + 1) : 'H1 only' }));
const cover = ref<File | null>(null);
const book = ref({ title: '', author: '', language: navigator.language, titlePage: true, depth: 2, showContents: true });
const valid = computed(() => {
  try { return !!new Intl.Locale(book.value.language.trim()).language; } catch { return false; }
});
watch(open, value => {
  if (value) book.value.title = props.name.replace(/\.(md|markdown|mdx|txt)$/i, '');
  else { cover.value = null; book.value.author = ''; }
});
watch(() => props.name, () => { open.value = false; });
function submit() {
  emit('export', { ...book.value, ...(cover.value ? { cover: cover.value } : {}) });
  open.value = false;
}
</script>
