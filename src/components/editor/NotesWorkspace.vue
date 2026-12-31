<template>
  <q-dialog v-model="opened" maximized :persistent="pending > 0 || !!error" @before-show="load" @show="focusInitial">
    <q-card class="column no-wrap">
      <q-toolbar>
        <q-btn v-if="small" flat round icon="list" :aria-label="$t('Show notes')" @click="listing = !listing" />
        <q-toolbar-title>{{ $t('Notes') }}</q-toolbar-title>
        <q-btn flat dense icon="today" :label="small ? '' : 'Today'" :aria-label="$t('Today\'s note')" :disable="blocked" @click="today">
          <q-tooltip>{{ $t('Today\'s note') }}</q-tooltip>
        </q-btn>
        <q-btn flat dense icon="add" :label="$t('New note')" :disable="blocked" @click="select(null)" />
        <q-btn flat round icon="close" :aria-label="$t('Close notes')" :disable="pending > 0" @click="close" />
      </q-toolbar>
      <q-separator />
      <q-banner v-if="error" class="bg-warning text-dark">{{ error }}</q-banner>
      <div class="col row no-wrap overflow-hidden">
        <aside v-show="!small || listing" class="column no-wrap mm-side" :style="{ width: small ? '100%' : '300px' }">
          <div class="q-pa-sm">
            <q-input v-model="search" outlined dense :placeholder="$t('Search notes or #tags')" :aria-label="$t('Search notes')">
              <template #prepend><q-icon name="search" /></template>
              <template v-if="search" #append><q-btn flat dense round icon="close" :aria-label="$t('Clear search')" @click="search = ''" /></template>
            </q-input>
          </div>
          <q-list class="col scroll">
            <q-item v-for="n in filtered" :key="n.id" clickable :active="n.id === current?.id" :disable="blocked" @click="select(n)">
              <q-item-section>
                <q-item-label class="ellipsis">{{ noteTitle(n.content) }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ n.content.trim().split('\n').slice(1).join(' ').slice(0, 90) }}</q-item-label>
              </q-item-section>
              <q-item-section v-if="n.pinned" side><q-icon name="push_pin" size="xs" /></q-item-section>
            </q-item>
            <div v-if="!filtered.length" class="q-pa-md mm-text-2">{{ search ? 'No matching notes.' : 'Your notes will appear here.' }}</div>
          </q-list>
        </aside>
        <q-separator v-if="!small" vertical />
        <section v-show="!small || !listing" class="col column no-wrap q-px-md" style="min-width: 0">
          <q-toolbar class="q-px-none mm-capture-actions">
            <span class="col text-caption mm-text-2">{{ error ? 'Unsaved' : pending ? 'Saving…' : current ? 'Saved locally' : 'Quick capture' }}</span>
            <q-btn flat dense round icon="playlist_add" :aria-label="$t('Add task')" :disable="blocked" @click="addTask">
              <q-tooltip>{{ $t('Add task') }}</q-tooltip>
            </q-btn>
            <template v-if="current">
              <q-btn flat round icon="edit" class="mm-rename-note" :aria-label="$t('Rename note')" :disable="blocked" @click="beginRename">
                <q-tooltip>{{ $t('Rename note') }}</q-tooltip>
              </q-btn>
              <q-btn flat round icon="push_pin" :color="current.pinned ? 'primary' : undefined"
                :aria-label="current.pinned ? 'Unpin note' : 'Pin note'" :disable="blocked" @click="edit(current.content, !current.pinned)" />
              <q-btn flat round icon="open_in_new" :aria-label="$t('Open copy in editor')" :disable="pending > 0" @click="copy">
                <q-tooltip>{{ $t('Open copy in editor') }}</q-tooltip>
              </q-btn>
              <q-btn flat round icon="delete" :aria-label="$t('Delete note')" :disable="blocked || pending > 0" @click="remove" />
            </template>
          </q-toolbar>
          <EditorPopup v-model="renaming" target=".mm-rename-note" :label="$t('Rename note')" :persistent="savingRename">
            <q-card v-if="preview" style="width: 380px; max-width: 95vw; overflow-wrap: anywhere">
              <q-form @submit="applyRename">
                <q-card-section>
                  <div class="text-h6">{{ $t('Rename note') }}</div>
                  <div class="text-caption q-mb-sm">{{ noteTitle(preview.target.content) }}</div>
                  <q-input v-model="title" autofocus dense outlined :label="$t('New title')" :disable="savingRename"
                    :error="!!problem && title !== noteTitle(preview.target.content)" :error-message="problem" hide-bottom-space />
                  <div class="text-subtitle2 q-mt-md">Quick note links</div>
                  <div v-if="!preview.links.length" class="text-caption">No matching links in quick notes.</div>
                  <div v-else class="scroll" style="max-height: 25vh">
                    <div v-for="link in preview.links" :key="link.note.id" class="q-py-xs">
                      {{ noteTitle(link.note.content) }} · {{ link.ranges.length }} {{ link.ranges.length === 1 ? 'link' : 'links' }}
                      <div v-if="link.inTitle" class="text-caption">Links in titles stay unchanged.</div>
                    </div>
                  </div>
                  <p v-if="preview.ambiguous" class="text-caption">Several notes share this title. Links will stay unchanged.</p>
                  <q-checkbox v-else-if="preview.links.some(link => link.ranges.length)" v-model="updateLinks"
                    :disable="savingRename" :label="$t('Update links in quick notes')" />
                  <div class="text-caption">Project files and attached copies stay unchanged.</div>
                  <div v-if="renameError" role="alert" class="text-negative">{{ renameError }}</div>
                </q-card-section>
                <q-card-actions align="right">
                  <q-btn flat :label="$t('Cancel')" :disable="savingRename" @click="renaming = false" />
                  <q-btn color="primary" type="submit" :label="$t('Rename')" :disable="!!problem || !!renameError" :loading="savingRename" />
                </q-card-actions>
              </q-form>
            </q-card>
          </EditorPopup>
          <div :key="editorKey" class="col scroll">
            <q-input ref="editor" borderless autogrow type="textarea" :aria-label="$t('Note text')" :disable="loading || savingRename"
              :model-value="current?.content ?? ''" :placeholder="$t('Start typing. The first line becomes the title.')"
              @update:model-value="edit(String($event ?? ''))" />
          </div>
          <div class="q-py-sm scroll" style="max-height: 32%">
            <template v-if="current && tasks.length">
              <div class="text-caption mm-text-2">Checklist · {{ tasks.filter(t => t.checked).length }} of {{ tasks.length }} complete</div>
              <div v-for="task in tasks" :key="task.offset">
                <q-checkbox :model-value="task.checked" :label="task.label" :disable="blocked"
                  @update:model-value="edit(toggleTask(current.content, task))" />
              </div>
            </template>
            <q-chip v-for="tag in tags" :key="tag" clickable dense @click="search = '#' + tag; listing = true">#{{ tag }}</q-chip>
            <template v-for="group in groups" :key="group.label">
              <div v-if="group.items.length" class="text-caption mm-text-2">{{ group.label }}</div>
              <q-chip v-for="n in group.items" :key="n.id" clickable outline :disable="blocked" @click="select(n)">
                <span class="ellipsis">{{ noteTitle(n.content) }}</span>
              </q-chip>
            </template>
            <div v-if="!current" class="text-caption mm-text-2">Use #tags and [[Note title]] to connect notes. Notes stay on this device.</div>
          </div>
        </section>
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef } from 'vue';
import { Dialog, useQuasar, type QInput } from 'quasar';
import EditorPopup from './EditorPopup.vue';
import { previewRename, renameNote, renameProblem } from '@/services/renameNote';
import { db, type QuickNote } from '@/services/db';
import { checklist, toggleTask } from '@/services/markdown';
import {useSettingsStore as useJournalSettings} from '@/stores/settings';
const journalSettings=useJournalSettings();
import { dailyNote, linkedNotes, matchingNotes, noteTags, noteTitle, writeNote } from '@/services/notes';
import { useDocumentsStore } from '@/stores/documents';

const props = defineProps<{ initialId: string; initialOffset: number }>();
const opened = defineModel<boolean>({ required: true });
const docs = useDocumentsStore();
const $q = useQuasar();
const small = computed(() => $q.screen.width < 700);
const listing = ref(false);
const search = ref('');
const editor = ref<QInput>();
const editorKey = ref(0);
const notes = shallowRef<QuickNote[]>([]);
const current = shallowRef<QuickNote | null>(null);
const filtered = computed(() => matchingNotes(notes.value, search.value));
const tasks = computed(() => checklist(current.value?.content ?? ''));
const tags = computed(() => noteTags(current.value?.content ?? ''));
const groups = computed(() => {
  if (!current.value) return [];
  const links = linkedNotes(notes.value, current.value);
  return [{ label: 'Links', items: links.outgoing }, { label: 'Backlinks', items: links.incoming }];
});
const loading = ref(false);
const pending = ref(0);
const error = ref('');
const blocked = computed(() => loading.value || !!error.value || pending.value > 0);

function select(note: QuickNote | null) {
  editorKey.value++;
  current.value = note;
  listing.value = false;
  void nextTick(() => editor.value?.focus());
}
async function today() {
  loading.value = true;
  try {
    const note = await dailyNote(new Date(),journalSettings.s.journalTemplate);
    notes.value = [note, ...notes.value.filter(n => n.id !== note.id)];
    search.value = '';
    select(note);
  } catch (e) { $q.notify({ type: 'negative', message: String(e) }); }
  finally { loading.value = false; }
}
const renaming = ref(false);
const savingRename = ref(false);
const preview = shallowRef<ReturnType<typeof previewRename>>();
const title = ref('');
const renameError = ref('');
const updateLinks = ref(false);
const problem = computed(() => preview.value ? renameProblem(notes.value, preview.value.target, title.value) : '');

function beginRename() {
  if (!current.value || blocked.value) return;
  preview.value = previewRename(notes.value, current.value);
  title.value = noteTitle(current.value.content);
  renameError.value = '';
  updateLinks.value = false;
  renaming.value = true;
}
async function applyRename() {
  if (!preview.value || problem.value || blocked.value || renameError.value) return;
  const plan = preview.value;
  savingRename.value = true;
  pending.value++;
  try {
    notes.value = await renameNote(plan, title.value, updateLinks.value);
    renaming.value = false;
    search.value = '';
    select(notes.value.find(note => note.id === plan.target.id)!);
  } catch (e) { renameError.value = e instanceof Error ? e.message : String(e); }
  finally { savingRename.value = false; pending.value--; }
}
function addTask() {
  Dialog.create({
    title: 'Add task', prompt: { model: '', isValid: (s: string) => !!s.trim() },
    cancel: true, ok: 'Add',
  }).onOk((value: string) => {
    const text = current.value?.content ?? '';
    const newline = text.includes('\r\n') ? '\r\n' : '\n';
    const separator = text && !text.endsWith('\n') ? newline : '';
    edit(text + separator + '- [ ] ' + value.trim());
  });
}
function focusInitial() {
  editor.value?.focus();
  if (!props.initialOffset || current.value?.id !== props.initialId) return;
  const input = editor.value?.getNativeElement() as HTMLTextAreaElement | undefined;
  input?.setSelectionRange(props.initialOffset, props.initialOffset);
  if (input) {
    const lines = input.value.slice(0, props.initialOffset).split('\n').length - 1;
    const pane = input.closest('.scroll');
    if (pane) pane.scrollTop = Math.max(0, lines * parseFloat(getComputedStyle(input).lineHeight) - 60);
  }
}
async function load() {
  search.value = error.value = '';
  loading.value = true;
  notes.value = [];
  select(null);
  try {
    notes.value = await db.notes.toArray();
    if (props.initialId) select(notes.value.find(n => n.id === props.initialId) ?? null);
  }
  catch (e) { error.value = String(e); }
  finally {
    loading.value = false;
    void nextTick(focusInitial);
  }
}

function edit(content: string, pinned = current.value?.pinned ?? false) {
  const previous = current.value;
  if (!previous && !content) return;
  const next = { id: previous?.id ?? crypto.randomUUID(), content, pinned, updatedAt: Date.now() };
  current.value = next;
  notes.value = [next, ...notes.value.filter(n => n.id !== next.id)];
  if (!previous) search.value = '';
  if (error.value) return;
  pending.value++;
  void writeNote(previous, next).catch(e => { error.value = String(e); }).finally(() => pending.value--);
}
function close() {
  if (!error.value || !current.value) opened.value = false;
  else Dialog.create({ title: 'Discard unsaved changes?', cancel: true, ok: 'Discard' })
    .onOk(() => { opened.value = false; });
}
function copy() {
  if (!current.value) return;
  docs.newUntitled();
  const doc = docs.active!;
  doc.name = noteTitle(current.value.content).replace(/[\\/:*?"<>|]/g, '-').slice(0, 100) + '.md';
  docs.update(doc.id, current.value.content);
  opened.value = false;
}
function remove() {
  const note = current.value;
  if (!note) return;
  Dialog.create({ title: 'Delete this note?', message: noteTitle(note.content), cancel: true, ok: 'Delete' })
    .onOk(async () => {
      pending.value++;
      try {
        await writeNote(note, null);
        notes.value = notes.value.filter(n => n.id !== note.id);
        select(null);
      } catch (e) { error.value = String(e); }
      finally { pending.value--; }
    });
}
</script>

<style scoped lang="scss">
@media (max-width: 599px) {
  .mm-capture-actions .q-btn { min-width: 44px; min-height: 44px; }
}
</style>
