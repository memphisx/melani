<template>
  <q-expansion-item dense :label="$t('Document properties')" header-class="q-px-none">
    <div class="q-pb-md">
      <div v-if="data.error" class="text-caption">{{ data.error }}</div>
      <template v-else>
        <q-list dense separator>
          <q-item v-for="field in data.fields" :key="field.key" class="q-px-none"
            :clickable="field.editable" @click="edit(field)">
            <q-item-section>
              <q-item-label class="ellipsis">{{ field.key }}</q-item-label>
              <q-item-label caption class="ellipsis">{{ field.editable ? field.type + ' · ' + field.value : 'Edit in Source view' }}</q-item-label>
            </q-item-section>
            <q-item-section v-if="field.editable" side><q-icon name="edit" size="xs" /></q-item-section>
          </q-item>
        </q-list>
        <div class="row no-wrap q-gutter-x-sm">
          <q-input dense class="col" v-model="key" :label="$t('Property name')" placeholder="author.name" :readonly="editing" />
          <q-select dense class="col" v-model="type" :options="types" :label="$t('Property type')" @update:model-value="value = ''" />
        </div>
        <q-toggle v-if="type === 'Boolean'" :label="$t('Property value')" v-model="value" true-value="true" false-value="false" />
        <q-input v-else dense v-model="value" :label="$t('Property value')"
          :type="type === 'Date' ? 'date' : type === 'Number' ? 'number' : 'text'"
          :hint="type==='Relation'?'Document name without brackets':type === 'Tags' ? 'Separate tags with commas' : 'Stored in YAML at the top of this document'" />
        <div v-if="error" role="alert" class="text-negative text-caption">{{ error }}</div>
        <div class="row items-center justify-end q-mt-sm">
          <q-btn v-if="editing" flat dense round icon="delete" :aria-label="$t('Remove property')" @click="apply(true)" />
          <q-space />
          <q-btn v-if="editing" flat no-caps :label="$t('Cancel')" @click="reset" />
          <q-btn flat no-caps class="mm-accent-text" :label="editing ? 'Update property' : 'Add property'"
            :disable="!key.trim()" @click="apply(false)" />
        </div>
      </template>
    </div>
  </q-expansion-item>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useDocumentsStore } from '@/stores/documents';
import { properties, setProperty, removeProperty, type Property, type PropertyType } from '@/services/properties';
const docs = useDocumentsStore();
const $q = useQuasar();
const data = computed(() => properties(docs.active?.content ?? '',true));
const types: PropertyType[] = ['Text', 'Number', 'Boolean', 'Date', 'Tags', 'Relation'];
const type = ref<PropertyType>('Text');
const key = ref(''), value = ref(''), error = ref('');
const editing = ref(false);
function edit(field: Property) {
  if (!field.editable) return;
  editing.value = true;
  key.value = field.key;
  type.value = field.type;
  value.value = field.value;
  error.value = '';
}
function reset() {
  editing.value = false;
  key.value = value.value = error.value = '';
  type.value = 'Text';
}
watch([() => docs.activeId, () => docs.active?.content], reset);
function apply(remove: boolean) {
  const doc = docs.active;
  if (!doc) return;
  const before = doc.content;
  try {
    const after = remove ? removeProperty(before, key.value) : setProperty(before, key.value, type.value, value.value, editing.value);
    docs.update(doc.id, after);
    reset();
    if (after !== before) $q.notify({ message: remove ? 'Property removed' : 'Property applied', actions: [
      { label: 'Undo', handler: () => {
        if (docs.get(doc.id) === doc && doc.content === after) docs.update(doc.id, before);
        else $q.notify({ message: translateNotice('The document has changed since this edit.') });
      } },
    ] });
  } catch (e) { error.value = (e as Error).message; }
}
</script>
