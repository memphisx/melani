<template>
  <div class="col scroll q-pa-md">
    <div class="row items-center">
      <q-btn v-for="item in saved" :key="item.name" dense flat no-caps class="q-mr-sm mm-accent-text"
        :label="item.name" @click="choose(item)" />
      <q-btn v-if="saved.length" flat dense no-caps :label="$t('New collection')" icon="add" @click="choose(blank())" />
    </div>
    <div class="row q-col-gutter-sm">
      <q-input class="col-6 col-sm" dense v-model="filter.property" :label="$t('Property')" placeholder="status" />
      <q-input class="col-6 col-sm" dense v-model="filter.value" :label="$t('Exact value')" placeholder="draft" />
      <q-input class="col-6 col-sm" dense v-model="filter.tag" :label="$t('Tag')" placeholder="#research" />
      <q-input v-if="root && !browser" class="col-6 col-sm" dense v-model="filter.folder" :label="$t('Project folder')" :placeholder="$t('Chapters')" />
    </div>
    <div class="text-caption mm-text-2 q-mt-sm">Combine filters or leave them blank. A property without a value matches any document with that field.</div>
    <div class="row items-center q-mt-sm">
      <q-input dense class="col" v-model="filter.name" :label="$t('Collection name')" maxlength="80" />
      <q-btn flat no-caps class="mm-accent-text" :label="existing ? 'Update collection' : 'Save collection'"
        :disable="!filter.name.trim()" @click="save(false)" />
      <q-btn v-if="existing" flat dense no-caps icon="content_copy" label="Save another view" @click="copyView"/>
      <q-btn v-if="existing" flat dense round icon="delete" :aria-label="$t('Delete collection')" @click="save(true)" />
    </div>
    <div v-if="error" role="alert" class="text-negative">{{ error }}</div>
    <div class="row q-col-gutter-sm">
      <q-select dense class="col" :label="$t('Collection view')" v-model="filter.view" :options="['List','Table','Dashboard','Canvas']" />
      <q-select v-if="filter.view==='Table'" dense multiple use-chips class="col" :label="$t('Columns')" :options="fields" v-model="filter.columns" />
      <q-select dense clearable class="col" :label="$t('Sort by')" v-model="filter.sort" :options="['Filename',...fields]" />
    </div>
    <q-expansion-item v-if="filter.view==='Table'" dense :label="$t('Calculate and group')">
      <div class="text-caption">For linked documents use SUM(project -> hours), AVG, COUNT, MIN or MAX. Combine with numeric properties such as {rate}.</div>
      <q-input dense v-model="filter.formula" :label="$t('Calculated column')" maxlength="250" placeholder="{price} * {quantity}" />
      <div class="row q-col-gutter-sm">
        <q-select dense clearable class="col" v-model="filter.group" :label="$t('Group by')" :options="fields" />
        <q-select dense clearable class="col" v-model="filter.aggregate" :label="$t('Summarise')" :options="fields" />
        <q-toggle dense v-model="filter.descending" :label="$t('Descending')" />
      </div>
    </q-expansion-item>
    <div class="text-subtitle2 q-mt-md">{{ results.length }} {{ results.length === 1 ? 'result' : 'results' }}</div>
    <p v-if="!busy && !results.length" class="mm-text-2">No matches. Try removing a filter.</p>
    <ProjectCanvas v-if="filter.view==='Canvas'" :pages="results" :storage="storageKey+'.canvas.'+filter.name" @open="emit('open',$event)" />
    <q-markup-table v-else-if="filter.view==='Table'" flat dense separator="horizontal">
      <thead><tr><th class="text-left">{{ $t('Document') }}</th><th v-for="key in visible" :key="key" class="text-left">{{key}}</th></tr></thead>
      <tbody v-for="group in grouped" :key="group.name">
      <tr v-if="filter.group||filter.aggregate"><th class="text-left" :colspan="visible.length+1">{{group.name}} · {{group.total}} · {{group.summary}}</th></tr>
      <tr v-for="page in group.rows" :key="page.id">
        <td><q-btn dense flat no-caps class="mm-accent-text" :label="page.name" @click="emit('open',page)" /></td>
        <td v-for="key in visible" :key="key">
          <q-btn v-if="relation(page,key)" flat dense no-caps :label="value(page,key)" @click="emit('open',relation(page,key)!)" />
          <template v-else>{{value(page,key)}}</template>
        </td>
      </tr></tbody>
    </q-markup-table>
    <div v-else-if="filter.view==='Dashboard'">
      <div class="text-subtitle2">{{plans.length}} tasks · {{open.length}} open · {{due.length}} due or overdue</div>
      <q-linear-progress rounded :value="plans.length ? 1-open.length/plans.length : 0" />
      <q-list separator>
        <q-item v-for="item in due.slice(0,limit)" :key="item.page.id+':'+item.task.offset" clickable @click="emit('open',item.page)">
          <q-item-section>{{item.plan.title}}<q-item-label caption>{{item.page.name}} · {{item.plan.due}}</q-item-label></q-item-section>
        </q-item>
      </q-list>
      <q-btn v-for="item in saved" :key="item.name" dense flat no-caps class="mm-accent-text"
        :label="item.name+' · '+count(item)" @click="choose(item)" />
    </div>
    <q-list v-else separator>
      <q-item v-for="page in results.slice(0, limit)" :key="page.id" clickable @click="emit('open', page)">
        <q-item-section>
          <q-item-label>{{ page.name }}</q-item-label>
          <q-item-label caption class="ellipsis">{{ location(page) }}</q-item-label>
          <q-item-label v-if="page.fields.length" caption class="ellipsis">{{ summary(page) }}</q-item-label>
        </q-item-section>
        <q-item-section side><q-icon name="chevron_right" /></q-item-section>
      </q-item>
    </q-list>
    <q-btn v-if="filter.view !== 'Canvas' && (filter.view==='Dashboard' ? due.length : results.length) > limit"  flat no-caps :label="$t('Show more')" @click="limit += 60" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import ProjectCanvas from './ProjectCanvas.vue';
import { taskPlan } from '@/services/taskBoard';
import { date, LocalStorage } from 'quasar';
import { inCollection, type Page, type Collection } from '@/services/knowledge';
const props = defineProps<{ pages: Page[]; location: (p: Page) => string; root: string; browser: boolean; busy: boolean }>();
const emit = defineEmits<{ open: [page: Page] }>();
const blank = (): Collection => ({ view:'List', name: '', property: '', value: '', tag: '', folder: '' });
const filter = ref(blank());
const saved = ref<Collection[]>([]);
const error = ref('');
const limit = ref(60);
const storageKey = computed(() => 'melani.collections.' + (props.browser ? 'browser' : 'desktop:' + props.root));
import {rollupFormula,summaryValues} from '@/services/collectionMath';
function relation(page:Page,key:string){
  const field=page.fields.find(f=>f.type==='Relation'&&f.key===key);
  if(field){
    const matches=props.pages.filter(p=>p.names.includes(field.value.toLowerCase()));
    if(matches.length===1)return matches[0];
  }
}
const value = (p:Page,key:string) => key==='Calculated'&&filter.value.formula?rollupFormula(p,props.pages,filter.value.formula): p.fields.find(f=>f.key===key)?.value ?? '';
const count = (c:Collection) => props.pages.filter(p=>inCollection(p,c,props.root)).length;
const results = computed(() => {
  const rows = props.pages.filter(p => inCollection(p, filter.value, props.root));
  const key = filter.value.sort;
  const get = (p:Page) => key && key!=='Filename' ? value(p,key) : p.name;
  if(key)rows.sort((a,b)=>get(a).localeCompare(get(b),undefined,{numeric:true}));
  return filter.value.descending?rows.reverse():rows;
});
const grouped=computed(()=>{
  const groups=new Map<string,Page[]>();
  for(const page of results.value){
    const name=filter.value.group?value(page,filter.value.group)||'Unset':'All documents';
    if(!groups.has(name))groups.set(name,[]);
    groups.get(name)!.push(page);
  }
  let remaining=limit.value;
  return [...groups].map(([name,pages])=>{
    const rows=pages.slice(0,remaining);remaining-=rows.length;
    return {name,rows,total:pages.length,summary:filter.value.aggregate?summaryValues(pages.map(p=>value(p,filter.value.aggregate!))):''};
  }).filter(g=>g.rows.length);
});
const fields=computed(()=>[...new Set([...(filter.value.formula?['Calculated']:[]),...results.value.flatMap(p=>p.fields.map(f=>f.key))])]);
const visible = computed(()=>filter.value.columns?.length ? filter.value.columns : fields.value.slice(0,6));
const plans = computed(()=>results.value.flatMap(page=>page.tasks.map(task=>({page,task,plan:taskPlan(task)}))));
const open = computed(()=>plans.value.filter(p=>!p.task.checked));
const due = computed(()=>open.value.filter(p=>p.plan.due && p.plan.due<=date.formatDate(Date.now(),'YYYY-MM-DD')).sort((a,b)=>a.plan.due.localeCompare(b.plan.due)));
const existing = computed(() => saved.value.some(c => c.name === filter.value.name.trim()));
const summary = (p: Page) => p.fields.filter(f => f.value).map(f => f.key + ' · ' + f.value).join('  /  ');
watch(filter, () => { limit.value = 60; }, { deep: true });
watch(storageKey, key => {
  saved.value = LocalStorage.getItem<Collection[]>(key) ?? [];
  choose(blank());
}, { immediate: true });
function choose(item: Collection) {
  filter.value = {view:'List', ...item};
  error.value = '';
}
function copyView(){
 const base=filter.value.name.trim()+' · '+filter.value.view;
 let name=base,n=2;
 while(saved.value.some(s=>s.name===name))name=base+' '+n++;
 filter.value={...filter.value,name};save(false);
}
function save(remove: boolean) {
  const name = filter.value.name.trim();
  const next = saved.value.filter(c => c.name !== name);
  if (!remove) next.push({ ...filter.value, name });
  try {
    LocalStorage.set(storageKey.value, next);
    saved.value = next;
    choose(remove ? blank() : filter.value);
  } catch { error.value = 'Unable to save collections on this device.'; }
}
</script>
