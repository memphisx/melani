<template>
  <q-dialog v-model="opened" :persistent="working" :maximized="$q.screen.lt.sm" @before-show="load" @hide="finishJump">
    <q-card class="column no-wrap" :style="$q.screen.lt.sm ? {} : { width: '880px', maxWidth: '100vw', height: '82vh' }">
      <q-toolbar>
        <q-toolbar-title>{{ $t('Workspace') }}</q-toolbar-title>
        <q-btn flat dense round icon="close" :aria-label="$t('Close workspace')" :disable="working" v-close-popup />
      </q-toolbar>
      <q-tabs v-model="tab" dense no-caps align="left" active-class="mm-active">
        <q-tab v-if="viewCommand" name="Extension" :label="viewCommand.label" />
        <q-tab v-for="name in ['Search', 'Replace', 'Collections', 'Links', 'Graph', 'Tasks', 'Templates', 'Book', 'Compare', 'Home', 'Studio', 'Transfer']" :key="name" :disable="working" :name="name" :label="$t(name)" />
      </q-tabs>
      <q-separator />
      <q-linear-progress v-if="busy" indeterminate />
      <div v-if="error" class="q-pa-sm text-negative">{{ error }}</div>
      <div v-if="viewCommand&&tab==='Extension'" class="col scroll q-pa-md">
        <q-input v-model="viewFilter" dense clearable label="Filter by filename" />
        <p class="text-caption">Showing up to 100 matching pages</p>
        <q-list separator><q-item v-for="p in viewPages" :key="p.id" clickable @click="open(p)">
          <q-item-section><q-item-label>{{location(p)}}</q-item-label><pre style="white-space:pre-wrap;overflow-wrap:anywhere">{{viewText(p)}}</pre></q-item-section>
        </q-item></q-list>
      </div>
      <ProjectStudio v-else-if="tab==='Home'||tab==='Studio'||tab==='Transfer'" :key="scope()" :scope="scope()" :tab="tab" :pages="pages" :stars="starred" :review-active="!!batch" @preview-rule="previewRule" @open="open" @close="opened=false" />
      <ComparePanel v-else-if="tab === 'Compare' && !busy" :pages="pages" @close="opened = false" />
      <div v-else-if="tab === 'Compare'" />
      <PublicationPanel v-else-if="tab === 'Book' && !busy" :pages="pages" :root="browserMode ? '' : ws.root || ''"
        v-model:working="working" @publish="value => emit('publish', value)" />
      <div v-else-if="tab === 'Book'" />
      <Collections v-else-if="tab === 'Collections'" :pages="pages" :location="location" :busy="busy"
        :root="ws.root || ''" :browser="browserMode" @open="open" />
      <WorkspaceReplace v-else-if="tab === 'Replace'" v-model:working="working" v-model:batch="batch" :rule="rule"
        :pages="pages" :busy="busy" :location="location" @open="open" @refresh="refresh" />
      <div v-else-if="tab === 'Templates'" class="col scroll q-pa-md">
        <TemplateLibrary v-model="personal" />
        <div class="text-caption mm-text-2">Start a new Markdown draft or a quick note. Your current file stays open. Save a Markdown file as <code>name.template.md</code> to add your own.</div>
        <q-list separator>
          <q-item v-for="t in availableTemplates" :key="t.key" class="q-px-none">
            <q-item-section style="overflow-wrap: anywhere">
              <q-item-label>{{ t.name }}</q-item-label>
              <q-item-label v-if="t.origin" caption>{{ t.origin }}</q-item-label>
            </q-item-section>
            <q-item-section side class="row">
              <div>
                <q-btn v-if="docs.active && ui.activeEditor" flat dense no-caps :label="$t('Insert')" :aria-label="'Insert block from '+t.name" @click="insertBlock(t.text)" />
                <q-btn flat dense no-caps :label="$t('Document')"  :aria-label="'New document from ' + t.name" @click="create(t.text, false)" />
                <q-btn flat dense no-caps :label="$t('Note')" :aria-label="'New note from ' + t.name" @click="create(t.text, true)" />
              </div>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
      <template v-else-if="tab === 'Tasks'">
        <div class="q-px-md q-pt-md">
          <div class="row items-center justify-between">
            <div class="text-subtitle2">{{ done }} of {{ tasks.length }} complete</div>
            <q-select v-model="taskView" dense borderless :disable="working" :aria-label="$t('Task view')" :options="['List', 'Board', 'Calendar', 'Timeline', 'Gantt']" />
            <q-toggle v-if="taskView !== 'Board'" v-model="showDone" :label="$t('Show completed')" dense />
          </div>
          <q-toggle dense v-model="remind" :label="$t('Daily reminders in Melani')" />
          <div v-if="remind" class="text-caption mm-text-2">Reads this workspace on opening and at the start of each day while Melani is running.</div>
          <q-linear-progress rounded class="q-mt-sm"  size="5px" :value="tasks.length ? done / tasks.length : 0" />
          <q-input v-model="taskQuery" dense :aria-label="$t('Filter tasks')" :placeholder="$t('Filter by task or source')" />
        </div>
        <TaskPlanner v-if="taskView !== 'List'" v-model:working="working" :tasks="visibleTasks" :all-tasks="tasks" :view="taskView" :calendar="taskView === 'Calendar'"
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
          <q-btn v-if="visibleTasks.length > taskLimit" flat no-caps :label="$t('Show more tasks')" @click="taskLimit += 60" />
        </div>
      </template>
      <template v-else-if="tab === 'Search'">
        <q-input v-model="query" dense class="q-mx-md" :placeholder="$t('Search files, notes or #tags')" :aria-label="$t('Search workspace')">
          <template v-if="query.trim()" #append>
            <q-btn dense flat round :icon="savedQueries.includes(query.trim()) ? 'bookmark' : 'bookmark_border'"
              :aria-label="savedQueries.includes(query.trim()) ? 'Remove saved search' : 'Save search'" @click="toggleQuery(query.trim())" />
          </template>
        </q-input>
        <div class="col scroll q-pa-md">
          <div v-if="savedQueries.length" class="row items-center q-mb-sm">
            <q-btn v-for="term in savedQueries" :key="term" flat dense no-caps icon="bookmark" :label="term"
              :aria-label="'Run search ' + term" @click="query = term" />
          </div>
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
              <q-item-section side class="q-pl-none">
                <div class="row no-wrap">
                  <q-btn v-if="!p.id.startsWith('untitled:')" flat dense round
                    :icon="favourites.has(p.id) ? 'star' : 'star_border'"
                    :aria-label="(favourites.has(p.id) ? 'Unstar ' : 'Star ') + p.name" @click.stop="toggleFavourite(p.id)" />
                  <q-btn flat dense round icon="hub" :aria-label="'Explore ' + p.name" @click.stop="explore(p)" />
                </div>
              </q-item-section>
            </q-item>
          </q-list>
          <q-btn v-if="results.length > limit" flat no-caps :label="$t('Show more')" @click="limit += 60" />
        </div>
      </template>
      <div v-else-if="current && links" class="col scroll q-pa-md">
        <q-expansion-item v-if="tab === 'Links' && !busy" class="q-mb-md" icon="link" :label="'Check workspace links · ' + issues.length"
          :caption="issues.length ? 'Review missing or ambiguous destinations' : 'No issues found in indexed files'">
          <div class="text-caption mm-text-2 q-px-md">Select a source to edit the reference. Only indexed files and notes are checked.</div>
          <q-list separator>
            <q-item v-for="(issue, i) in issues.slice(0, issueLimit)" :key="i">
              <q-item-section>
                <q-item-label class="text-weight-medium">[[{{ issue.label }}]] · {{ issue.anchorProblem ?? (issue.candidates.length ? 'Multiple matches' : 'Missing') }}</q-item-label>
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
          <q-btn v-if="issues.length > issueLimit" flat no-caps :label="$t('Show more references')" @click="issueLimit += 50" />
        </q-expansion-item>
        <q-item clickable class="mm-active rounded-borders" @click="open(current)">
          <q-item-section><q-item-label>{{ current.name }}</q-item-label><q-item-label caption>{{ location(current) }}</q-item-label></q-item-section>
          <q-item-section side><q-icon name="open_in_new" /></q-item-section>
        </q-item>
        <q-list v-if="tab === 'Links' && fragments.length" dense separator>
          <q-item v-for="item in fragments" :key="item.label" clickable :disable="!item.target"
            @click="item.target && go(item.target)">
            <q-item-section avatar><q-icon :name="item.embed ? 'article' : 'link'" /></q-item-section>
            <q-item-section>
              <q-item-label>{{ item.label }}</q-item-label>
              <q-item-label v-if="item.problem" caption>{{ item.problem }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
        <div v-if="tab === 'Graph'" class="row items-center q-col-gutter-sm q-my-sm">
          <div>
            <q-btn flat dense round icon="arrow_back" :aria-label="$t('Previous graph centre')" :disable="!past.length" @click="travel(past, future)" />
            <q-btn flat dense round icon="arrow_forward" :aria-label="$t('Next graph centre')" :disable="!future.length" @click="travel(future, past)" />
          </div>
          <q-select dense class="col" v-model="relation" :aria-label="$t('Graph relationship')" :options="relations" />
          <q-input dense class="col-12 col-sm" v-model="graphQuery" :aria-label="$t('Filter graph')" :placeholder="$t('Filter by text or #tag')" />
          <div v-if="!nodes.length && !busy" class="col-12 text-caption mm-text-2">No connections match this view.</div>
        </div>
        <div v-if="tab === 'Graph' && nodes.length">
          <svg viewBox="0 0 400 310" class="graph">
            <line v-for="n in nodes" :key="n.page.id" x1="200" y1="155" :x2="n.x" :y2="n.y" stroke="currentColor" opacity=".35"
              :stroke-dasharray="links.neighbours.includes(n.page) ? undefined : '4 4'" />
            <line v-for="[a,b] in crossLinks" :key="a.page.id+'-'+b.page.id" :x1="a.x" :y1="a.y" :x2="b.x" :y2="b.y"
              stroke="var(--hd-c-accent-text)" opacity=".65" />
            <g v-for="n in nodes"  :key="n.page.id" :transform="'translate(' + n.x + ',' + n.y + ')'" role="button" tabindex="0"
              :aria-label="'Centre on ' + n.page.name" @click="centre(n.page)" @keydown.enter.prevent="centre(n.page)" @keydown.space.prevent="centre(n.page)">
              <title>{{ n.page.name }}</title><circle r="12" fill="var(--hd-c-accent-text)" />
              <text y="28">{{ short(n.page.name) }}</text>
            </g>
            <circle cx="200" cy="155" r="18" fill="var(--hd-accent)" />
            <text x="200" y="190">{{ short(current.name) }}</text>
          </svg>
          <div v-if="crossLinks.length" class="text-caption mm-text-2">Accent lines connect linked neighbours.</div>
          <div v-if="nodes.some(n => !links?.neighbours.includes(n.page))" class="text-caption mm-text-2">Dashed lines show mentions without links.</div>
          <q-pagination v-if="neighbours.length > 8" v-model="slice" :max="Math.ceil(neighbours.length / 8)" :max-pages="5" />
        </div>
        <p class="text-caption mm-text-2 q-mt-sm">Link by filename or heading with [[Document name]]. Select a title to open it or the graph icon to explore its links.</p>
        <template v-for="group in groups" :key="group.label">
          <div class="text-subtitle2 q-mt-md">{{ group.label }} · {{ group.items.length }}</div>
          <q-item v-for="p in group.items" :key="p.id" clickable @click="open(p)">
            <q-item-section>{{ p.name }}<q-item-label caption>{{ location(p) }}</q-item-label></q-item-section>
            <q-item-section side><q-btn flat dense round icon="hub" :aria-label="'Explore ' + p.name" @click.stop="centre(p)" /></q-item-section>
          </q-item>
        </template>
      </div>
      <div v-else class="q-pa-md">Open a document or create a note to explore links.</div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { useUiStore } from '@/stores/ui';
import { useBookmarks } from '@/composables/bookmarks';
import TaskPlanner from './TaskPlanner.vue';
import ComparePanel from './ComparePanel.vue';
import PublicationPanel from './Publication.vue';
import type { Publication } from '@/services/publication';
import Collections from './Collections.vue';
import WorkspaceReplace, { type Batch } from './WorkspaceReplace.vue';
import type { Edit } from '@/services/replacements';
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { date, LocalStorage, Notify } from 'quasar';
import { taskPlan } from '@/services/taskBoard';
import { browserMode } from '@/boot/host';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { followReference, workspacePages } from '@/composables/wiki';
import { destinations } from '@/services/wiki';
import { noteTitle, writeNote } from '@/services/notes';
import { connections, indexEntry, linkIssues, matches, templates, type Page } from '@/services/knowledge';

const opened = defineModel<boolean>({ required: true });
const emit = defineEmits<{ note: [id: string]; publish: [value: Publication] }>();
const docs = useDocumentsStore();
const ui = useUiStore();
function insertBlock(text:string){
  if(!docs.active || !ui.activeEditor)return;
  ui.activeEditor.insertAt('\n\n'+text.trim()+'\n\n');
  opened.value=false;
}
const ws = useWorkspaceStore();
import {createDraft,type DraftCommand} from '@/services/extensions';
const props=defineProps<{viewCommand?:DraftCommand|undefined}>();
const viewFilter=ref('');
const viewPages=computed(()=>pages.value.filter(p=>p.name.toLowerCase().includes((viewFilter.value||'').toLowerCase())).slice(0,100));
function viewText(p:Page){
  try {return createDraft(props.viewCommand!,p,'').slice(0,4000);}
  catch(e){return String(e);}
}
const tab = ref('Search');
const reminderKey=computed(()=>'melani.reminders.'+(browserMode?'browser':'desktop:'+(ws.root ?? 'loose')));
const remind=ref(false);
const day=ref(date.formatDate(Date.now(),'YYYY-MM-DD'));
const timer=window.setInterval(()=>{day.value=date.formatDate(Date.now(),'YYYY-MM-DD');},60000);
onBeforeUnmount(()=>window.clearInterval(timer));
watch(reminderKey,k=>{remind.value=LocalStorage.getItem(k)===true;},{immediate:true});
watch(remind,v=>LocalStorage.set(reminderKey.value,v));
let jumpToTasks=false;
watch([remind,reminderKey,day], async ([enabled,,today],_,onCleanup)=>{
  if(!enabled)return;
  let stale=false;
  onCleanup(()=>{stale=true;});
  try {
    const {pages:items}=await workspacePages(()=>stale);
    if(stale)return;
    let count=0;
    for(const p of items)for(const task of p.tasks) {
      const {scheduled,due}=taskPlan(task);
      if(!task.checked && (scheduled===today || (due && due<=today)))count++;
    }
    if(count)Notify.create({message:count+' tasks scheduled today or due',timeout:10000,
      actions:[{label:'Tasks',handler:()=>{
        if(stale)return;
        if(opened.value)tab.value='Tasks';
        else {jumpToTasks=true;opened.value=true;}
      }}]});
  } catch {if(!stale)Notify.create({message:translateNotice('Could not check task reminders.'),type:'warning'});}
},{immediate:true});
const pages = shallowRef<Page[]>([]);
import ProjectStudio from './ProjectStudio.vue';
import TemplateLibrary from '@/components/editor/TemplateLibrary.vue';
const personal=ref(LocalStorage.getItem<{name:string;text:string}[]>('melani.personal.templates')??[]);
watch(personal,(items)=>{
  try{LocalStorage.set('melani.personal.templates',items);}
  catch{Notify.create({type:'negative',message:translateNotice('Device storage is full. Changes are only available until the workspace closes.')});}
});
const availableTemplates = computed(() => [
  ...personal.value.map(t=>({...t,key:'personal:'+t.name,origin:'On this device'})),
  ...pages.value.filter(p => p.template).map(p => ({
    key: p.id, name: p.name.slice(0, -'.template.md'.length), text: p.content, origin: location(p),
  })),
  ...templates.map(t => ({ ...t, key: 'builtin:' + t.name, origin: '' })),
]);
const working = ref(false);
const batch = shallowRef<Batch>();
const rule = shallowRef<{ find: string; replacement: string }>();
function previewRule(value: { find: string; replacement: string }) {
  if (batch.value) return;
  rule.value = value;
  tab.value = 'Replace';
}
watch(tab, value => { if (value !== 'Replace') rule.value = undefined; });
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
const fragments = computed(() => {
  const source = current.value;
  if (!source) return [];
  const resolve = destinations(pages.value);
  return [...source.references].filter(([key]) => key.includes('#') || source.embeds.has(key))
    .map(([key, label]) => ({ label, embed: source.embeds.has(key), ...resolve(source, label) }));
});
let pending: Parameters<typeof followReference>[0] | undefined;
function go(target: Parameters<typeof followReference>[0]) {
  pending = target;
  opened.value = false;
}
function finishJump() {
  if (pending) void followReference(pending);
  pending = undefined;
}
const issues = computed(() => linkIssues(pages.value));
const busy = ref(false);
const error = ref('');
const slice = ref(1);
const graphQuery = ref('');
const relations = ['All connections', 'Outgoing links', 'Backlinks', 'Unlinked mentions'];
const relation = ref('All connections');
interface Visit { id: string; query: string; relation: string; slice: number }
const past = ref<Visit[]>([]), future = ref<Visit[]>([]);
watch([graphQuery, relation], () => { slice.value = 1; }, { flush: 'sync' });
function visit(): Visit {
  return { id: selected.value, query: graphQuery.value, relation: relation.value, slice: slice.value };
}
function restore(place: Visit) {
  selected.value = place.id;
  graphQuery.value = place.query;
  relation.value = place.relation;
  slice.value = place.slice;
}
function travel(from: Visit[], to: Visit[]) {
  const place = from.pop();
  if (!place) return;
  to.push(visit());
  restore(place);
}
function centre(page: Page) {
  if (selected.value === page.id) return;
  if (selected.value) past.value.push(visit());
  future.value = [];
  restore({ id: page.id, query: '', relation: 'All connections', slice: 1 });
}
watch(query, () => { limit.value = 60; });
const scope = () => browserMode ? 'library' : 'project:' + (ws.root ?? '');
const { items: savedQueries, toggle: toggleQuery } = useBookmarks(() => 'queries:' + scope());
const { items: starred, toggle: toggleFavourite } = useBookmarks(() => 'stars:' + scope());
const favourites = computed(() => new Set(starred.value));
const results = computed(() => {
  const matched = pages.value.filter(p => matches(p, query.value));
  if (!favourites.value.size) return matched;
  return matched.sort((a, b) => Number(favourites.value.has(b.id)) - Number(favourites.value.has(a.id)));
});
const links = computed(() => current.value && connections(pages.value, current.value));
const connectionsByType = computed(() => links.value ? [
  { label: 'Outgoing links', items: links.value.outgoing },
  { label: 'Backlinks', items: links.value.incoming },
  { label: 'Unlinked mentions', items: links.value.mentions },
] : []);
const groups = computed(() => {
  if (tab.value !== 'Graph') return connectionsByType.value;
  return connectionsByType.value.filter(g => relation.value === 'All connections' || g.label === relation.value)
    .map(g => ({ ...g, items: g.items.filter(page => matches(page, graphQuery.value)) }));
});
const neighbours = computed(() => [...new Set(groups.value.flatMap(g => g.items))]);
const tags = computed(() => {
  const counts = new Map<string, number>();
  for (const p of pages.value) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a,b) => b[1] - a[1]);
});
const nodes = computed(() => {
  const items = neighbours.value.slice(8 * (slice.value - 1), 8 * slice.value);
  return items.map((page,i) => {
    const angle = i * 2 * Math.PI / items.length - Math.PI / 2;
    return { page, x: 200 + 138 * Math.cos(angle), y: 155 + 118 * Math.sin(angle) };
  });
});
const crossLinks=computed(()=>nodes.value.flatMap((a,i)=>nodes.value.slice(i+1)
  .filter(b=>a.page.links.some(n=>b.page.names.includes(n)) || b.page.links.some(n=>a.page.names.includes(n)))
  .map(b=>[a,b] as const)));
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
  viewFilter.value='';
  tab.value = props.viewCommand?'Extension':jumpToTasks ? 'Tasks' : 'Search';
  jumpToTasks=false;
  past.value = [];
  future.value = [];
  graphQuery.value = '';
  relation.value = 'All connections';
  slice.value = 1;
  issueLimit.value = 50;
  taskQuery.value = '';
  showDone.value = false;
  taskView.value = 'List';
  try {
    const data = await workspacePages(() => run !== generation);
    if (run !== generation) return;
    if (data.partial) error.value = 'Some project files could not be read.';
    pages.value = data.pages;
    selected.value = docs.activeId ?? pages.value[0]?.id ?? '';
  } catch (e) { if (run === generation) error.value = String(e); }
  finally { if (run === generation) busy.value = false; }
}
function explore(p: Page) { centre(p); tab.value = 'Links'; }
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
