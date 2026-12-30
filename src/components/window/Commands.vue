<template>
  <EditorPopup v-model="open" label="Command palette" target=".mm-winbar__actions" @hide="finish" @show="reset">
    <q-card class="column no-wrap" style="width:440px;max-width:95vw;max-height:75vh">
      <q-toolbar>
        <q-toolbar-title>Commands</q-toolbar-title>
        <q-btn flat dense round icon="keyboard" aria-label="Customise shortcuts" :class="{ 'mm-accent-text': edit }" @click="edit = !edit; recording = ''" />
        <q-btn flat dense round icon="close" aria-label="Close commands" v-close-popup />
      </q-toolbar>
      <q-input ref="input" dense autofocus class="q-mx-md" v-model="query" aria-label="Find a command" placeholder="Find a command"
        @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="pick(list[index])" />
      <div v-if="edit" class="q-pa-sm text-caption" role="status">{{ message || (recording ? 'Press a shortcut now' : 'Select a command to assign keys. Reset restores its default.') }}</div>
      <q-list dense class="scroll col q-py-sm" ref="results" style="min-height:100px;flex:1 1 auto">
        <q-item v-for="(a,i) in list" :key="a.id" clickable :active="index === i" active-class="mm-active" @click="pick(a)">
          <q-item-section avatar><q-icon :name="a.icon" size="18px" /></q-item-section>
          <q-item-section>{{ a.label }}</q-item-section>
          <q-item-section side>{{ display(keys[a.id]) }}</q-item-section>
          <q-item-section v-if="edit && custom[a.id]" side>
            <q-btn flat dense round icon="restart_alt" :aria-label="'Reset ' + a.label" @click.stop="resetKey(a.id)" />
          </q-item-section>
        </q-item>
        <div v-if="!list.length" class="q-pa-md mm-text-2">No matching commands</div>
      </q-list>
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
function reset() {
  edit.value = false;
  query.value = recording.value = message.value = '';
  index.value = 0;
  input.value?.focus();
}
function move(by: number) {
  if (!list.value.length) return;
  index.value = (index.value + by + list.value.length) % list.value.length;
  void nextTick(() => results.value?.$el.querySelector('.mm-active')?.scrollIntoView({block:'nearest'}));
}
let pending: WinAction | undefined;
function pick(a?: WinAction) {
  if (!a) return;
  if (edit.value) { recording.value = a.id; message.value = ''; return; }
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
}
function capture(e: KeyboardEvent) {
  if (!recording.value || !edit.value || !open.value || ['Shift','Meta','Control','Alt','Escape'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const key = chord(e, props.mac);
  const error = shortcutError(key, recording.value, keys.value) || shortcutError(key, recording.value, props.defaults);
  if (error) { message.value = error; return; }
  save({ ...custom.value, [recording.value]: key });
}
defineExpose({ capture });
</script>
