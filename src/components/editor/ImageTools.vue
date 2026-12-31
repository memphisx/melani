<template>
  <EditorPopup v-model="open" :label="$t('Document images')" target=".mm-toolrow [data-tool=image], .mm-toolrow [data-tool=more]">
    <q-card class="column no-wrap" style="width: min(390px, 94vw); max-height: 85vh">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Document images') }}</q-toolbar-title>
        <q-btn flat dense round icon="close" :aria-label="$t('Close images')" v-close-popup />
      </q-toolbar>
      <q-separator />
      <div class="scroll q-pa-md q-gutter-y-sm">
        <q-select v-if="images.length" dense outlined emit-value map-options :label="$t('Image')" :options="options"
          :model-value="selected" @update:model-value="select" />
        <div v-if="images[selected]?.reference" class="text-caption mm-text-2">
          Editing this occurrence creates an inline image link. Other uses of the reference stay unchanged.
        </div>
        <input ref="picker" type="file" hidden accept="image/png,image/jpeg,image/gif" @change="embed" />
        <template v-if="embedded">
          <img :src="url" alt="" style="width:100%; height:110px; object-fit:contain" />
          <q-btn flat dense no-caps :label="$t('Use a URL or path')" @click="url = ''" />
        </template>
        <q-input v-else v-model="url" dense outlined :label="$t('Image URL or path')" />
        <q-btn flat dense no-caps icon="attach_file" :label="embedded ? 'Replace embedded image' : 'Embed image file'"
          :disable="loading" @click="picker?.click()" />
        <q-input v-model="alt" dense outlined :label="$t('Alternative text')" />
        <q-input v-if="images[selected]?.style.title" v-model="style.title" dense outlined :label="$t('Image title')" />
        <q-input v-model="style.caption" dense outlined :label="$t('Caption')" />
        <q-select v-model="style.align" dense outlined :label="$t('Alignment')" :options="alignments" map-options emit-value />
        <div class="row items-center">
          <span class="text-caption">Width</span>
          <q-slider v-model="style.width" class="col q-mx-md" :aria-label="$t('Image width')" :min="5" :max="100" :step="5" />
          <span>{{ style.width === 100 ? 'Auto' : style.width + '%' }}</span>
        </div>
        <div v-if="error" class="mm-error text-caption">{{ error }}</div>
      </div>
      <q-separator />
      <q-card-actions align="right">
        <q-btn v-if="selected >= 0" flat dense round icon="delete_outline" :aria-label="$t('Remove image from document')"
          @click="remove = !remove"><q-tooltip>Remove from document</q-tooltip></q-btn>
        <q-space />
        <q-btn flat :label="$t('Cancel')" v-close-popup />
        <q-btn v-if="remove" color="negative" :label="$t('Remove image')" @click="apply(true)" />
        <q-btn v-else color="primary" :label="selected < 0 ? 'Insert image' : 'Apply changes'"
          :disable="loading || !url.trim()" @click="apply(false)" />
      </q-card-actions>
    </q-card>
  </EditorPopup>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { useQuasar } from 'quasar';
import { computed, ref, watch } from 'vue';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';
import { baseName } from '@/services/drop';
import { documentImages, imageMarkdown, imageStyle } from '@/services/images';
import EditorPopup from './EditorPopup.vue';

const open = defineModel<boolean>({ required: true });
const $q = useQuasar();
const docs = useDocumentsStore();
const ui = useUiStore();
const picker = ref<HTMLInputElement>();
const selected = ref(-1);
const url = ref('');
const alt = ref('');
const style = ref(imageStyle());
const error = ref('');
const loading = ref(false);
const remove = ref(false);
const source = ref('');
const images = computed(() => documentImages(source.value));
const alignments = [{ label: 'Inline', value: 'inline' }, { label: 'Left', value: 'left' },
  { label: 'Centre', value: 'center' }, { label: 'Right', value: 'right' }];
const embedded = computed(() => /^data:image\//i.test(url.value));
const options = computed(() => [{ label: 'New image', value: -1 }, ...images.value.map((item, i) => ({
  label: (i + 1) + ' · ' + (item.alt || (/^data:/i.test(item.url) ? 'Embedded image' : baseName(item.url))).slice(0, 64), value: i,
}))]);
let revision = 0;
watch(open, shown => {
  source.value = shown ? docs.active?.content ?? '' : '';
  select(-1);
});
watch(() => docs.activeId, () => { open.value = false; });
function select(i: number) {
  revision++;
  selected.value = i;
  loading.value = remove.value = false;
  const image = images.value[i];
  url.value = image?.url ?? '';
  alt.value = image?.alt ?? (ui.activeEditor?.getSelection()?.text ?? '').split(/\r?\n/)[0]!.slice(0, 200);
  style.value = image ? { ...image.style } : imageStyle();
  error.value = '';
}
async function embed() {
  const file = picker.value?.files?.[0];
  if (!file) return;
  picker.value!.value = '';
  const id = ++revision;
  loading.value = true;
  try {
    if (!/^image\/(png|jpeg|gif)$/.test(file.type) || file.size > 8 * 1024 * 1024) throw new Error();
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const image = new Image();
    image.src = data;
    await image.decode();
    if (id !== revision) return;
    url.value = data;
    if (!alt.value) alt.value = file.name.replace(/\.[^.]+$/, '');
    error.value = '';
  } catch {
    if (id === revision) error.value = 'Choose a valid PNG, JPEG or GIF up to 8 MiB.';
  } finally { if (id === revision) loading.value = false; }
}
function apply(deleting: boolean) {
  const doc = docs.active;
  if (!doc || source.value !== doc.content) {
    error.value = 'The document changed. Reopen Images to review the latest version.';
    return;
  }
  const item = images.value[selected.value];
  const md = deleting ? '' : imageMarkdown(url.value.trim(), alt.value, style.value);
  if (item) {
    const before = source.value;
    const after = before.slice(0, item.start) + md + before.slice(item.end);
    docs.update(doc.id, after);
    if (before !== after) $q.notify({
      message: deleting ? 'Image removed from the document' : 'Image updated',
      actions: [{ label: 'Undo', handler: () => {
        if (docs.get(doc.id) === doc && doc.content === after) docs.update(doc.id, before);
        else $q.notify({ message: translateNotice('The document has changed since this edit.') });
      } }],
    });
  } else ui.activeEditor?.insertImage(md);
  open.value = false;
}
</script>
