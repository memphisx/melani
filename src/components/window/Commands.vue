<template>
  <EditorPopup v-model="open" :label="$t('Command palette')" target=".mm-winbar__actions" @hide="finish" @show="input?.focus()">
    <q-card class="column no-wrap" style="width:440px;max-width:95vw;max-height:75vh">
      <q-toolbar>
        <q-toolbar-title>Commands</q-toolbar-title>
        <q-btn flat dense round icon="keyboard" :aria-label="$t('Customise shortcuts')" :aria-pressed="edit" :class="{ 'mm-accent-text': edit }" @click="edit = !edit; recording = ''" />
        <q-btn flat dense round icon="close" :aria-label="$t('Close commands')" v-close-popup />
      </q-toolbar>
      <q-input ref="input" dense autofocus class="q-mx-md" v-model="query" :aria-label="$t('Find a command')" :placeholder="$t('Find a command')"
        role="combobox" aria-autocomplete="list" aria-controls="mm-command-results" aria-expanded="true"
        :aria-activedescendant="list[index] ? 'mm-command-'+index : undefined"
        @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="pick(list[index])" />
      <div v-if="edit" class="q-pa-sm text-caption" role="status">{{ message || (recording ? 'Press a shortcut now' : 'Select a command to assign keys. Reset restores its default.') }}</div>
      <q-btn v-if="edit && list[index] && custom[list[index]!.id]" dense flat no-caps icon="restart_alt"
        :label="'Reset '+list[index]!.label" @click="resetKey(list[index]!.id)" />
      <q-list id="mm-command-results" role="listbox" :aria-label="$t('Available commands')" dense class="scroll col q-py-sm" ref="results" style="min-height:100px;flex:1 1 auto">
        <q-item v-for="(a,i) in list" :key="a.id" role="option" :id="'mm-command-'+i" :aria-selected="index === i" tabindex="-1" clickable :active="index === i" active-class="mm-active" @click="pick(a)">
          <q-item-section avatar aria-hidden="true"><q-icon :name="a.icon" size="18px" /></q-item-section>
          <q-item-section>{{ a.label }}</q-item-section>
          <q-item-section side>{{ display(keys[a.id]) }}</q-item-section>
        </q-item>
      </q-list>
      <div v-if="!list.length" role="status" class="q-pa-md mm-text-2">No matching commands</div>
    </q-card>
  </EditorPopup>
</template>
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { LocalStorage, type QInput, type QList } from 'quasar';
import EditorPopup from '@/components/editor/EditorPopup.vue';
import type { WinAction } from './types';
import { chord, shortcutError } from '@/services/commands';
const props = defineProps<{ actions: WinAction[]; mac: boolean; defaults: Record<string,string> }>();
const open = defineModel<boolean>({ required: true });
const custom = defineModel<Record<string,string>>('custom', { required: true });
const keys = computed(() => ({ ...props.defaults, ...custom.value }));
const query = ref(''), edit = ref(false), recording = ref(''), message = ref(''), index = ref(0);
const input = ref<QInput>(), results = ref<QList>();
const list = computed(() => props.actions.filter(a => !a.disable && a.id !== 'commands' && a.label.toLowerCase().includes(query.value.toLowerCase())));
const display = (k?: string) => props.mac ? k : k?.replace('⇧','Shift+').replace('⌘','Ctrl+');
watch(query, () => { index.value = 0; recording.value = message.value = ''; });
// The menu accepts input before its opening transition finishes.
watch(open, visible => {
  if (!visible) return;
  edit.value = false;
  query.value = recording.value = message.value = '';
  index.value = 0;
});
function move(by: number) {
  if (!list.value.length) return;
  index.value = (index.value + by + list.value.length) % list.value.length;
  void nextTick(() => results.value?.$el.querySelector('.mm-active')?.scrollIntoView({block:'nearest'}));
}
let pending: WinAction | undefined;
function pick(a?: WinAction) {
  if (!a) return;
  if (edit.value) { index.value = list.value.indexOf(a); recording.value = a.id; message.value = ''; return; }
  pending = a;
  open.value = false;
}
function finish() {
  const action = pending;
  pending = undefined;
  recording.value = '';
  action?.run(new MouseEvent('click', { clientX: innerWidth - 160, clientY: 48 }));
}
function save(next: Record<string,string>) {
  LocalStorage.set('melani.shortcuts', next);
  custom.value = next;
  recording.value = '';
  message.value = 'Shortcut saved';
}
function resetKey(id: string) {
  const next = { ...custom.value };
  delete next[id];
  save(next);
  input.value?.focus();
}
function capture(e: KeyboardEvent) {
  if (!recording.value || !edit.value || !open.value || e.isComposing || ['Shift','Meta','Control','Alt'].includes(e.key)) return;
  if (e.key === 'Tab') { recording.value = message.value = ''; return; }
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    recording.value = '';
    message.value = 'Shortcut cancelled';
    input.value?.focus();
    return;
  }
  const key = chord(e, props.mac);
  const error = shortcutError(key, recording.value, keys.value) || shortcutError(key, recording.value, props.defaults);
  if (error) { message.value = error; return; }
  save({ ...custom.value, [recording.value]: key });
}
defineExpose({ capture });
</script>
