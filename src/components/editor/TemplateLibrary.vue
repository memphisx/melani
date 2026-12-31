<template>
  <q-expansion-item dense :label="$t('Manage templates')">
    <div class="text-caption">
      Templates are saved locally. Use a project kit to download selected templates as a Markdown folder.
    </div>
    <q-input dense :label="$t('Template name')" v-model="name" maxlength="80" />
    <q-input dense type="textarea" rows="5" :label="$t('Template Markdown')" v-model="text" maxlength="100000" />
    <div class="row q-gutter-xs">
      <q-btn
        dense
        flat
        no-caps
        :label="$t('Copy active draft')"
        :disable="!docs.active"
        @click="text = docs.active!.content"
      />
      <q-btn
        dense
        flat
        no-caps
        :label="editing ? 'Update template' : 'Save template'"
        :disable="!name.trim() || !text.trim()"
        @click="save"
      />
      <q-btn v-if="editing" dense flat no-caps :label="$t('Cancel')" @click="reset" />
    </div>
    <q-list dense>
      <q-item v-for="(t, i) in saved" :key="t.name" dense>
        <q-item-section><q-checkbox dense v-model="selected" :val="t.name" :label="t.name" /></q-item-section>
        <q-item-section side
          ><div>
            <q-btn
              dense
              flat
              round
              icon="edit"
              :aria-label="'Edit ' + t.name"
              @click="
                name = editing = t.name;
                text = t.text;
              "
            />
            <q-btn dense flat round icon="delete" :aria-label="'Delete ' + t.name" @click="remove(i)" /></div
        ></q-item-section>
      </q-item>
    </q-list>
    <q-btn
      dense
      flat
      no-caps
      icon="download"
      :label="$t('Download project kit')"
      :disable="!selected.length"
      @click="kit"
    />
    <q-btn dense flat no-caps :label="$t('Book project kit')" @click="book" />
    <div role="alert" class="text-negative">{{ error }}</div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { tr as translateNotice } from '@/services/locale';
import { ref } from 'vue';
import { download } from '@/services/browser';
import { zipSync, strToU8 } from 'fflate';
import { templates } from '@/services/knowledge';
import { useDocumentsStore } from '@/stores/documents';
const docs = useDocumentsStore(),
  saved = defineModel<{ name: string; text: string }[]>({ required: true });
const name = ref(''),
  editing = ref(''),
  text = ref(''),
  error = ref(''),
  selected = ref<string[]>([]);
function reset() {
  name.value = editing.value = text.value = error.value = '';
}
function save() {
  const key = name.value.trim();
  if (/[\\/:*?"<>|\x00-\x1f]/.test(key) || key === '.' || key === '..' || text.value.length > 100000) {
    error.value = 'Use a filename and up to 100,000 characters.';
    return;
  }
  if (saved.value.some((t) => t.name !== editing.value && t.name.toLowerCase() === key.toLowerCase())) {
    error.value = translateNotice('Choose a unique name.');
    return;
  }
  saved.value = [...saved.value.filter((t) => t.name !== editing.value), { name: key, text: text.value }];
  selected.value = [];
  reset();
}
function remove(index: number) {
  saved.value = saved.value.filter((_, i) => i !== index);
  selected.value = [];
  reset();
}
function kit() {
  const files = saved.value.filter((t) => selected.value.includes(t.name));
  const entries = files.flatMap((t, i) => [
    ['Templates/' + t.name + '.template.md', strToU8(t.text)],
    ['Drafts/' + (i + 1) + ' ' + t.name + '.md', strToU8(t.text)],
  ]);
  download('project.zip', zipSync(Object.fromEntries(entries)));
}
function book() {
  const items = templates
    .filter((t) => t.name.endsWith('sheet'))
    .map((t) => ['Templates/' + t.name + '.template.md', strToU8(t.text)]);
  download(
    'book.zip',
    zipSync({
      ...Object.fromEntries(items),
      'Cover.md': strToU8('# Book title'),
      'Chapters/01.md': strToU8('# Chapter one'),
      'Chapters/01.research.md': strToU8('---\npublish: false\n---\n# Research'),
    }),
  );
}
</script>
