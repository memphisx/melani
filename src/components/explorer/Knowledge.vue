<template>
  <q-dialog v-model="opened" :persistent="working" :maximized="$q.screen.lt.sm" @before-show="load">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '880px', maxWidth: '100vw', height: '82vh' }">
      <q-toolbar>
        <q-toolbar-title>Workspace</q-toolbar-title>
        <q-btn flat dense round icon="close" aria-label="Close workspace" :disable="working" v-close-popup />
      </q-toolbar>
      <q-tabs v-model="tab" dense no-caps align="left" active-class="mm-active">
        <q-tab v-for="name in ['Search', 'Replace', 'Collections', 'Links', 'Graph', 'Tasks', 'Templates']" :key="name" :disable="working" :name="name" :label="name" />
      </q-tabs>
      <q-separator />
      <q-linear-progress v-if="busy" indeterminate />
      <div v-if="error" class="q-pa-sm text-negative">{{ error }}</div>
      <Collections v-if="tab === 'Collections'" :pages="pages" :location="location" :busy="busy"
        :root="ws.root || ''" :browser="browserMode" @open="open" />
      <WorkspaceReplace v-else-if="tab === 'Replace'" v-model:working="working" v-model:batch="batch"
        :pages="pages" :busy="busy" :location="location" @open="open" @refresh="refresh" />
      <div v-else-if="tab === 'Templates'" class="col scroll q-pa-md">
        <div class="text-caption mm-text-2">Start a new Markdown draft or a quick note. Your current file stays open. Save a Markdown file as <code>name.template.md</code> to add your own.</div>
        <q-list separator>
          <q-item v-for="t in availableTemplates" :key="t.key" class="q-px-none">
            <q-item-section style="overflow-wrap: anywhere">
              <q-item-label>{{ t.name }}</q-item-label>
              <q-item-label v-if="t.origin" caption>{{ t.origin }}</q-item-label>
            </q-item-section>
            <q-item-section side class="row">
              <div>
                <q-btn flat dense no-caps label="Document" :aria-label="'New document from ' + t.name" @click="create(t.text, false)" />
                <q-btn flat dense no-caps label="Note" :aria-label="'New note from ' + t.name" @click="create(t.text, true)" />
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
      <template v-else-if="tab === 'Tasks'">
        <div class="q-px-md q-pt-md">
          <div class="row items-center justify-between">
            <div class="text-subtitle2">{{ done }} of {{ tasks.length }} complete</div>
            <q-select v-model="taskView" dense borderless :disable="working" aria-label="Task view" :options="['List', 'Board', 'Calendar']" />
            <q-toggle v-if="taskView !== 'Board'" v-model="showDone" label="Show completed" dense />
          </div>
          <q-linear-progress rounded class="q-mt-sm" size="5px" :value="tasks.length ? done / tasks.length : 0" />
          <q-input v-model="taskQuery" dense aria-label="Filter tasks" placeholder="Filter by task or source" />
        </div>
        <TaskPlanner v-if="taskView !== 'List'" v-model:working="working" :tasks="visibleTasks" :calendar="taskView === 'Calendar'"
          @open="open" @refresh="refresh" @journal="id => { emit('note', id); opened = false; }" />
        <div v-else class="col scroll q-pa-md">
          <p v-if="!busy && !tasks.length" class="mm-text-2">Start a checklist in a document or note with <code>- [ ] Write a draft</code>.</p>
          <p v-else-if="!busy && !visibleTasks.length" class="mm-text-2">No tasks match these filters.</p>
          <div v-else class="text-caption mm-text-2">Select a task to open its source and update the checklist.</div>
          <q-list separator>
            <q-item v-for="{ page, task } in visibleTasks.slice(0, taskLimit)" :key="page.id + ':' + task.offset"
              clickable @click="open(page)">
              <q-item-section avatar>
                <q-icon :name="task.checked ? 'check_circle' : 'radio_button_unchecked'" :class="task.checked ? 'mm-accent-text' : 'mm-text-2'"
                  :aria-label="task.checked ? 'Completed' : 'Open task'" />
              </q-item-section>
              <q-item-section>
                <q-item-label :class="{ 'text-strike': task.checked }">{{ task.label || 'Untitled task' }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ page.name }} · {{ location(page) }}</q-item-label>
              </q-item-section>
              <q-item-section side><q-icon name="chevron_right" /></q-item-section>
            </q-item>
          </q-list>
          <q-btn v-if="visibleTasks.length > taskLimit" flat no-caps label="Show more tasks" @click="taskLimit += 60" />
        </div>
      </template>
      <template v-else-if="tab === 'Search'">
        <q-input v-model="query" dense class="q-mx-md" placeholder="Search files, notes or #tags" aria-label="Search workspace" />
        <div class="col scroll q-pa-md">
          <q-btn v-for="[tag, count] in tags" :key="tag" flat dense no-caps class="q-mr-sm mm-accent-text"
            :label="'#' + tag + ' · ' + count" @click="query = '#' + tag" />
          <div class="text-caption mm-text-2 q-my-sm">{{ results.length }} results · {{ browserMode ? 'Library' : 'Project' }}, open tabs and quick notes</div>
          <q-list separator>
            <q-item v-for="p in results.slice(0, limit)" :key="p.id" :active="selected === p.id" active-class="mm-active" clickable @click="open(p)">
              <q-item-section>
                <q-item-label>{{ p.name }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ location(p) }}</q-item-label>
                <q-item-label caption class="ellipsis">{{ excerpt(p) }}</q-item-label>
              </q-item-section>
              <q-item-section side><q-btn flat dense round icon="hub" :aria-label="'Explore ' + p.name" @click.stop="explore(p)" /></q-item-section>
            </q-item>
          </q-list>
          <q-btn v-if="results.length > limit" flat no-caps label="Show more" @click="limit += 60" />
        </div>
      </template>
      <div v-else-if="current && links" class="col scroll q-pa-md">
        <q-expansion-item v-if="tab === 'Links' && !busy" class="q-mb-md" icon="link" :label="'Check workspace links · ' + issues.length"
          :caption="issues.length ? 'Review missing or ambiguous destinations' : 'No issues found in indexed files'">
          <div class="text-caption mm-text-2 q-px-md">Select a source to edit the reference. Only indexed files and notes are checked.</div>
          <q-list separator>
            <q-item v-for="(issue, i) in issues.slice(0, issueLimit)" :key="i">
              <q-item-section>
                <q-item-label class="text-weight-medium">[[{{ issue.label }}]] · {{ issue.candidates.length ? 'Multiple matches' : 'Missing' }}</q-item-label>
                <q-item-label caption>{{ location(issue.source) }}</q-item-label>
                <div>
                  <q-btn flat dense no-caps class="mm-accent-text" icon="edit" :label="issue.source.name" @click="open(issue.source)" />
                </div>
                <q-item-label v-for="candidate in issue.candidates" :key="candidate.id" caption>
                  {{ candidate.name }} · {{ location(candidate) }}
                </q-item-label>
              </q-item-section>
            </q-item>
          </q-list>
          <q-btn v-if="issues.length > issueLimit" flat no-caps label="Show more references" @click="issueLimit += 50" />
        </q-expansion-item>
        <q-item clickable class="mm-active rounded-borders" @click="open(current)">
          <q-item-section><q-item-label>{{ current.name }}</q-item-label><q-item-label caption>{{ location(current) }}</q-item-label></q-item-section>
          <q-item-section side><q-icon name="open_in_new" /></q-item-section>
        </q-item>
        <div v-if="tab === 'Graph' && nodes.length">
          <svg viewBox="0 0 400 310" class="graph">
            <line v-for="n in nodes" :key="n.page.id" x1="200" y1="155" :x2="n.x" :y2="n.y" stroke="currentColor" opacity=".35" />
            <g v-for="n in nodes" :key="n.page.id" :transform="'translate(' + n.x + ',' + n.y + ')'" role="button" tabindex="0"
              :aria-label="'Centre on ' + n.page.name" @click="selected = n.page.id" @keydown.enter="selected = n.page.id">
              <title>{{ n.page.name }}</title><circle r="12" fill="var(--hd-c-accent-text)" />
              <text y="28">{{ short(n.page.name) }}</text>
            </g>
            <circle cx="200" cy="155" r="18" fill="var(--hd-accent)" />
            <text x="200" y="190">{{ short(current.name) }}</text>
          </svg>
          <q-pagination v-if="links.neighbours.length > 8" v-model="slice" :max="Math.ceil(links.neighbours.length / 8)" :max-pages="5" />
        </div>
        <p class="text-caption mm-text-2 q-mt-sm">Link by filename or heading with [[Document name]]. Select a title to open it or the graph icon to explore its links.</p>
        <template v-for="group in groups" :key="group.label">
          <div class="text-subtitle2 q-mt-md">{{ group.label }} · {{ group.items.length }}</div>
          <q-item v-for="p in group.items" :key="p.id" clickable @click="open(p)">
            <q-item-section>{{ p.name }}<q-item-label caption>{{ location(p) }}</q-item-label></q-item-section>
            <q-item-section side><q-btn flat dense round icon="hub" :aria-label="'Explore ' + p.name" @click.stop="selected = p.id" /></q-item-section>
          </q-item>
        </template>
      </div>
      <div v-else class="q-pa-md">Open a document or create a note to explore links.</div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import TaskPlanner from './TaskPlanner.vue';
import Collections from './Collections.vue';
import WorkspaceReplace, { type Batch } from './WorkspaceReplace.vue';
import type { Edit } from '@/services/replacements';
import { computed, ref, shallowRef, watch } from 'vue';
import { browserMode, host } from '@/boot/host';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { db } from '@/services/db';
import { baseName } from '@/services/drop';
import { noteTitle, writeNote } from '@/services/notes';
import { connections, indexEntry, linkIssues, matches, templates, type Page } from '@/services/knowledge';

const opened = defineModel<boolean>({ required: true });
const emit = defineEmits<{ note: [id: string] }>();
const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const tab = ref('Search');
const pages = shallowRef<Page[]>([]);
const availableTemplates = computed(() => [
  ...pages.value.filter(p => p.template).map(p => ({
    key: p.id, name: p.name.slice(0, -'.template.md'.length), text: p.content, origin: location(p),
  })),
  ...templates.map(t => ({ ...t, key: 'builtin:' + t.name, origin: '' })),
]);
const working = ref(false);
const batch = shallowRef<Batch>();
watch(() => ws.root, () => { batch.value = undefined; });
function refresh(edits: Edit[]) {
  const changes = new Map(edits.map(edit => [edit.id, edit.after]));
  pages.value = pages.value.map(page => {
    const content = changes.get(page.id);
    if (content === undefined) return page;
    const name = page.note ? noteTitle(content) : page.name;
    return indexEntry({ ...page, name, content });
  });
}
const selected = ref('');
const current = computed(() => pages.value.find(p => p.id === selected.value));
const query = ref('');
const limit = ref(60);
const issueLimit = ref(50);
const taskView = ref('List');
const showDone = ref(false);
const taskQuery = ref('');
const taskLimit = ref(60);
const tasks = computed(() => pages.value.flatMap(page => page.tasks.map(task => ({ page, task }))));
const done = computed(() => tasks.value.filter(item => item.task.checked).length);
const visibleTasks = computed(() => {
  const needle = taskQuery.value.trim().normalize().toLowerCase();
  return tasks.value.filter(({ task, page }) => (taskView.value === 'Board' || showDone.value || !task.checked) &&
    (task.label + ' ' + page.name).normalize().toLowerCase().includes(needle));
});
watch([taskQuery, showDone], () => { taskLimit.value = 60; });
const issues = computed(() => linkIssues(pages.value));
const busy = ref(false);
const error = ref('');
const slice = ref(1);
watch(selected, () => { slice.value = 1; });
watch(query, () => { limit.value = 60; });
const results = computed(() => pages.value.filter(p => matches(p, query.value)));
const links = computed(() => current.value && connections(pages.value, current.value));
const groups = computed(() => links.value ? [
  { label: 'Outgoing links', items: links.value.outgoing },
  { label: 'Backlinks', items: links.value.incoming },
  { label: 'Unlinked mentions', items: links.value.mentions },
] : []);
const tags = computed(() => {
  const counts = new Map<string, number>();
  for (const p of pages.value) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a,b) => b[1] - a[1]);
});
const nodes = computed(() => {
  const items = links.value?.neighbours.slice(8 * (slice.value - 1), 8 * slice.value) ?? [];
  return items.map((page,i) => {
    const angle = i * 2 * Math.PI / items.length - Math.PI / 2;
    return { page, x: 200 + 138 * Math.cos(angle), y: 155 + 118 * Math.sin(angle) };
  });
});
const short = (name: string) => name.length > 14 ? name.slice(0, 13) + '…' : name;
const location = (p: Page) => p.note ? 'Quick note' : p.id.startsWith('untitled:') ? 'Open draft' : browserMode ? 'Library · ' + p.id.split('/')[1]?.slice(0,6) : p.id;
function excerpt(p: Page) {
  const at = p.content.toLowerCase().indexOf(query.value.trim().toLowerCase().split(/\s+/)[0]!);
  return p.content.slice(Math.max(0, at - 35), Math.max(0, at) + 100);
}
let generation = 0;
watch(opened, value => { if (!value) { generation++; pages.value = []; } });
async function load() {
  const run = ++generation;
  busy.value = true;
  error.value = query.value = '';
  tab.value = 'Search';
  issueLimit.value = 50;
  taskQuery.value = '';
  showDone.value = false;
  taskView.value = 'List';
  const index = new Map<string, Page>();
  try {
    for (const d of docs.docs) index.set(d.id, indexEntry(d));
    for (const note of await db.notes.toArray()) {
      const id = 'note:' + note.id;
      index.set(id, indexEntry({ id, note: true, name: noteTitle(note.content), content: note.content }));
    }
    if (browserMode) {
      for (const { path, content } of await db.library.toArray()) {
        if (!index.has(path)) index.set(path, indexEntry({ id: path, name: baseName(path), content }));
      }
    } else {
      for (const path of await ws.listFiles()) {
        if (run !== generation) return;
        if (index.has(path)) continue;
        try {
          const content = await host.call('fs:readFile', { path });
          index.set(path, indexEntry({ id: path, name: baseName(path), content }));
        } catch { if (run === generation) error.value = 'Some project files could not be read.'; }
      }
    }
    if (run !== generation) return;
    pages.value = [...index.values()];
    selected.value = docs.activeId ?? pages.value[0]?.id ?? '';
  } catch (e) { if (run === generation) error.value = String(e); }
  finally { if (run === generation) busy.value = false; }
}
function explore(p: Page) { selected.value = p.id; tab.value = 'Links'; }
async function open(p: Page) {
  try {
    if (p.note) emit('note', p.id.slice(5));
    else await docs.open(p.id);
    opened.value = false;
  } catch (e) { error.value = String(e); }
}
async function create(content: string, note: boolean) {
  if (note) {
    const id = crypto.randomUUID();
    try { await writeNote(null, { id, content, pinned: false, updatedAt: Date.now() }); }
    catch (e) { error.value = String(e); return; }
    emit('note', id);
  } else {
    docs.newUntitled();
    docs.update(docs.activeId!, content);
  }
  opened.value = false;
}
</script>

<style scoped>
.graph { display: block; max-width: 560px; width: 100%; margin: auto; }
.graph text { fill: currentColor; text-anchor: middle; font-size: 12px; }
.graph g { cursor: pointer; }
.graph g:hover circle, .graph g:focus circle { stroke: currentColor; stroke-width: 3px; }
</style>
