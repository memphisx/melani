<template>
  <div ref="pane" class="col scroll q-pa-md">
    <div class="text-caption mm-text-2 q-mb-sm">Select a task to change its status or dates. Documents open as unsaved drafts. Quick notes save immediately.</div>
    <div v-if="error" role="alert" class="text-negative">{{ error }}</div>
    <div v-if="current" class="q-mb-md">
      <div class="text-subtitle2" style="overflow-wrap:anywhere">{{ current.plan.title || 'Untitled task' }}</div>
      <div class="text-caption ellipsis">{{ current.page.name }}</div>
      <div class="row q-col-gutter-sm">
        <q-input dense class="col-6" :label="$t('Task ID')" maxlength="48" v-model.trim="draft.key"/>
        <q-select dense class="col-6" :label="$t('Parent task')" clearable :options="keys" v-model="draft.parent"/>
        <q-select dense class="col-8" :label="$t('Depends on')" multiple :options="keys" :model-value="draft.after??[]" @update:model-value="draft.after=$event"/>
        <q-toggle class="col-4" dense :label="$t('Milestone')" v-model="draft.milestone"/>
        <q-select v-model="draft.column" class="col-12 col-sm-6 col-md-3" dense :label="$t('Task status')" :options="columns" />
        <q-select dense clearable v-model="draft.repeat" class="col-12 col-sm-6 col-md-3" :label="$t('Repeat')" :options="['daily','weekly','monthly']" />
        <q-input v-model="draft.scheduled"  class="col-6 col-md-3" dense stack-label type="date" :label="$t('Scheduled')" />
        <q-input v-model="draft.due" class="col-6 col-md-3" dense stack-label type="date" :label="$t('Due date')" />
      </div>
      <div v-if="draft.repeat" class="text-caption">Marking this task Done here moves it to its next date.</div>
      <div class="row items-center justify-end q-mt-sm">
        <q-btn flat no-caps :label="$t('Open source')" :disable="working" @click="emit('open', current.page)" />
        <q-space />
        <q-btn flat no-caps :label="$t('Cancel')" :disable="working" @click="current = null" />
        <q-btn flat no-caps class="mm-accent-text" :label="$t('Apply task')" :disable="working" @click="apply(current, draft)" />
      </div>
      <q-separator class="q-mt-sm" />
    </div>
    <div v-if="view==='Timeline'||view==='Gantt'" class="q-py-sm">
      <p v-if="!dated.length">Add a scheduled date or deadline to see tasks here.</p>
      <q-list separator>
        <q-item v-for="entry in dated" :key="entry.card.id" clickable :disable="working" @click="edit(entry.card)">
          <q-item-section>
            <q-item-label>{{entry.card.plan.milestone?'◆ ':''}}{{entry.card.plan.parent?entry.card.plan.parent+' › ':''}}{{entry.card.plan.title}} {{critical.has(entry.card.plan)?' · Critical path':''}}</q-item-label>
            <q-item-label caption>{{entry.start}} – {{entry.end}} · {{entry.card.page.name}}</q-item-label>
            <div v-if="entry.card.plan.after?.length" class="text-caption">After {{entry.card.plan.after.join(', ')}}</div>
            <div v-if="view==='Gantt'" @click.stop>
              <q-btn round dense flat icon="chevron_left" :aria-label="$t('Move one day earlier')" @click="apply(entry.card,moveDates(entry.card.plan,-1))"/>
              <q-btn round dense flat icon="chevron_right" :aria-label="$t('Move one day later')" @click="apply(entry.card,moveDates(entry.card.plan,1))"/>
            </div>
            <div v-if="view==='Gantt'" style="height:16px;touch-action:none;cursor:ew-resize" @pointerdown="startMove" @pointerup="dropDate(entry.card,$event)" @click.stop class="q-mt-sm">
              <div class="bg-primary rounded-borders" :style="{height:'100%',minWidth:'3px',marginLeft:(entry.a-range.start)/range.duration*100+'%',width:(entry.b-entry.a+1)/range.duration*100+'%',opacity:entry.card.task.checked?.4:1}"/>
            </div>
          </q-item-section>
        </q-item>
      </q-list>
    </div>
    <div v-else-if="calendar" class="row q-col-gutter-md">
      <div class="col-12 col-sm-auto">
        <q-expansion-item dense :label="$t('Daily note settings')">
          <q-input type="textarea" dense :label="$t('Daily note template')" maxlength="8000" v-model="settings.s.journalTemplate" />
          <div v-pre class="text-caption">Use {{date}} and {{weekday}}. Existing notes stay unchanged. Scheduled notes are created while Melani is open.</div>
          <q-select dense :label="$t('Create automatically')" v-model="settings.s.journalFrequency" :options="['Off','Daily','Weekdays','Mondays','Monthly']" />
        </q-expansion-item>
        <q-date v-model="day" minimal flat mask="YYYY-MM-DD" :events="events" no-unset
          style="max-width:100%;min-width:0" />
      </div>
      <div class="col-12 col-sm">
        <div class="row items-center justify-between">
          <div class="text-subtitle2">{{ day }}</div>
          <q-btn flat no-caps class="mm-accent-text" :label="$t('Daily note')" icon="edit_note" :disable="working" @click="journal" />
        </div>
        <p v-if="!agenda.length" class="mm-text-2">No scheduled tasks or deadlines for this day.</p>
        <q-list separator>
          <q-item v-for="item in agenda" :key="item.id" clickable :disable="working" @click="edit(item)">
            <q-item-section>
              <q-item-label>{{ item.plan.title || 'Untitled task' }}</q-item-label>
              <q-item-label caption>{{ dates(item.plan) }} · {{ item.page.name }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
      </div>
    </div>
    <div v-else class="row q-col-gutter-md">
      <section v-for="column in columns" :key="column" class="col-12 col-sm" :aria-label="column"
        @dragover.prevent @drop.prevent="drop(column)">
        <div class="text-subtitle2 q-mb-sm">{{ column }} · {{ groups[column].length }}</div>
        <q-list bordered separator class="rounded-borders" style="min-height:64px">
          <q-item v-for="item in groups[column].slice(0, limit)" :key="item.id" clickable :disable="working"
            draggable="true" @dragstart="drag($event, item)" @dragend="dragged = null" @click="edit(item)">
            <q-item-section>
              <q-item-label style="overflow-wrap:anywhere">{{ item.plan.title || 'Untitled task' }}</q-item-label>
              <q-item-label caption class="ellipsis">{{ item.page.name }}</q-item-label>
              <q-item-label v-if="dates(item.plan)" caption>{{ dates(item.plan) }}</q-item-label>
            </q-item-section>
          </q-item>
        </q-list>
        <q-btn v-if="groups[column].length > limit" flat no-caps :label="$t('Show more')" @click="limit += 60" />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import { date } from 'quasar';
import { useDocumentsStore } from '@/stores/documents';
import {useSettingsStore} from '@/stores/settings';
const settings=useSettingsStore();
import { dailyNote, replaceNoteText } from '@/services/notes';
import { changeTask, columns, taskPlan, type Plan, type Column } from '@/services/taskBoard';
import type { Task } from '@/services/markdown';
import type { Page } from '@/services/knowledge';
import type { Edit } from '@/services/replacements';

type Card = { page: Page; task: Task; plan: Plan; id: string };
const props = defineProps<{ allTasks: {page:Page; task:Task}[]; tasks: { page: Page; task: Task }[]; calendar: boolean;view?:string }>();
const emit = defineEmits<{ open: [page: Page]; refresh: [edits: Edit[]]; journal: [id: string] }>();
const working = defineModel<boolean>('working', { required: true });
const docs = useDocumentsStore();
const pane = ref<HTMLElement>();
const limit = ref(60);
const error = ref('');
const day = ref(date.formatDate(new Date(), 'YYYY-MM-DD'));
const current = shallowRef<Card | null>(null);
const draft = ref<Plan>({ column: 'To do', scheduled: '', due: '', title: '' });
const dragged = shallowRef<Card | null>(null);
const allCards = computed(() => props.allTasks.map(({ task, page }) => ({ page, task, plan: taskPlan(task), id: page.id + ':' + task.offset })));
import {criticalTasks,moveDates,validatePlan} from '@/services/taskBoard';
// Keep hidden dependencies in the graph and share plan identities with the visible cards.
const cards = computed(() => {
  const visible=new Set(props.tasks.map(({page,task})=>page.id+':'+task.offset));
  return allCards.value.filter(card=>visible.has(card.id));
});
const keys=computed(()=>allCards.value.filter(c=>c.id!==current.value?.id).flatMap(c=>c.plan.key?[c.plan.key]:[]));
const critical=computed(()=>criticalTasks(allCards.value.map(c=>c.plan)));
let origin=0;
function startMove(e:PointerEvent){origin=e.clientX;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)}
function dropDate(card:Card,e:PointerEvent){
 const days=Math.round((e.clientX-origin)*range.value.duration/(e.currentTarget as HTMLElement).clientWidth);
 if(days)void apply(card,moveDates(card.plan,days));
}
const dated=computed(()=>cards.value.flatMap(card=>{
 const start=card.plan.scheduled||card.plan.due,end=card.plan.due||start;
 if(!start||!end)return [];
 const a=Date.parse(start)/86400000,b=Date.parse(end)/86400000;
 return Number.isFinite(a+b)?[{card,start,end,a,b:Math.max(a,b)}]:[];
}).sort((a,b)=>a.a-b.a));
const range=computed(()=>{
 const start=dated.value[0]?.a??0;
 return {start,duration:dated.value.reduce((max,r)=>Math.max(max,r.b),start)-start+1};
});
const groups = computed(() => {
  const result: Record<Column, Card[]> = { 'To do': [], 'In progress': [], Done: [] };
  for (const card of cards.value) result[card.plan.column].push(card);
  return result;
});
const events = computed(() => [...new Set(cards.value.flatMap(c => [c.plan.scheduled, c.plan.due]).filter(Boolean).map(s => s.replaceAll('-', '/')))]);
const agenda = computed(() => cards.value.filter(c => c.plan.scheduled === day.value || c.plan.due === day.value));
function dates(plan: Plan) {
  return [plan.repeat, plan.scheduled && 'Scheduled ' + plan.scheduled, plan.due && 'Due ' + plan.due].filter(Boolean).join(' · ');
}
function edit(card: Card) {
  if (pane.value) pane.value.scrollTop = 0;
  current.value = card;
  draft.value = { ...card.plan };
  error.value = '';
}
function drag(event: DragEvent, card: Card) {
  dragged.value = card;
  event.dataTransfer?.setData('text/plain', card.plan.title);
}
function drop(column: Column) {
  const card = dragged.value;
  dragged.value = null;
  if (card && card.plan.column !== column) void apply(card, { ...card.plan, column });
}
async function apply({ page, task }: Card, plan: Plan) {
  if (working.value) return;
  working.value = true;
  error.value = '';
  try {
    const plans=allCards.value.map(c=>c.page.id===page.id&&c.task.offset===task.offset?plan:c.plan);
    validatePlan(plans,plan);
    if(plan.column==='Done'&&plans.some(p=>p.key&&plan.after?.includes(p.key)&&p.column!=='Done'))throw Error('Complete dependencies first.');
    const after = changeTask(page.content, task, plan);
    if (after !== page.content) {
      const edits = [{ id: page.id, before: page.content, after }];
      if (page.note) await replaceNoteText(edits);
      else await docs.stageReplacements(edits);
      emit('refresh', edits);
    }
    current.value = null;
  } catch (e) { error.value = (e as Error).message; }
  finally { working.value = false; }
}
async function journal() {
  working.value = true;
  try {
    const note = await dailyNote(new Date(day.value + 'T12:00:00'),settings.s.journalTemplate);
    emit('journal', note.id);
  } catch (e) { error.value = (e as Error).message; }
  finally { working.value = false; }
}
</script>
