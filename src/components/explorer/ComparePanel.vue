<template>
  <section class="col scroll q-pa-md">
    <q-select dense v-model="left" :options="pages" :option-label="label" :label="$t('Left document')" />
    <div v-if="left" class="row items-center q-gutter-xs q-my-sm">
      <q-input dense class="col" v-model="name" :label="$t('Version name')" />
      <q-btn flat dense no-caps :label="$t('Checkpoint')" :disable="!name.trim() || busy" @click="snapshot(false)" />
      <q-btn flat dense no-caps :label="$t('Branch')" :disable="!name.trim() || busy" @click="snapshot(true)" />
      <q-btn v-if="gitPath" dense flat no-caps :label="$t('Git history')" @click="history" />
    </div>
    <q-expansion-item v-if="gitPath" :label="$t('Local Git')" dense @before-show="loadBranches">
      <div class="text-caption">{{ branches.find(item=>item.current)?.name || 'Detached or empty repository' }} · Local operations only</div>
      <div class="row items-center q-gutter-xs">
        <q-input class="col" dense :label="$t('New Git branch')" v-model="branchName" />
        <q-btn dense flat no-caps :label="$t('Create branch')" :disable="busy||!branchName.trim()" @click="change('create',branchName)" />
      </div>
      <div class="row items-center q-gutter-xs">
        <q-select class="col" dense :label="$t('Local branch')" v-model="destination" :options="branches.filter(b=>!b.current).map(b=>b.name)" />
        <q-btn dense flat no-caps :label="$t('Switch branch')" :disable="busy||!destination" @click="change('switch',destination)" />
      </div>
      <div class="row items-center q-gutter-xs">
        <q-input class="col" dense :label="$t('Git commit message')" v-model="message" />
        <q-btn dense flat no-caps :label="$t('Commit saved file')" :disable="busy||!message.trim()" @click="change('commit',message)" />
      </div>
      <div role="status" class="text-caption">{{gitStatus}}</div>
    </q-expansion-item>
    <q-select v-if="commits.length" dense :label="$t('Compare Git revision')" :options="commits"
      :model-value="null" :option-label="c => c && c.commit.slice(0,8)+' '+c.subject" @update:model-value="revision" />
    <q-select dense v-model="right" :options="choices" option-label="name" :label="$t('Right document or version')" />
    <template v-if="left && right">
      <div class="row q-col-gutter-sm">
        <pre class="col-6">{{ left.content }}</pre>
        <q-input v-if="right.branch" class="col-6" autogrow type="textarea" v-model="draft" :label="$t('Branch text')" />
        <pre v-else class="col-6">{{ right.content }}</pre>
      </div>
      <q-btn v-if="right.branch" flat no-caps :label="$t('Save branch')" :disable="busy || draft === right.content" @click="saveBranch" />
      <q-btn flat no-caps :label="$t('Open right as draft')" @click="open(other)" />
      <DiffView :before="left.content" :after="other" />
      <q-select dense clearable v-model="base" :options="choices" option-label="name" :label="$t('Common ancestor for three-way merge')" />
      <template v-if="base">
        <div v-for="(part,i) in parts" :key="i">
          <pre v-if="!part.options.length">{{ part.text }}</pre>
          <template v-else>
            <div class="text-weight-medium q-mt-sm">Conflicting lines</div>
            <div v-for="(option,j) in part.options" :key="j">
              <q-btn dense flat no-caps :label="['Use left','Use ancestor','Use right'][j]" @click="part.text = option" />
              <pre>{{ option || '(deleted)' }}</pre>
            </div>
            <q-input dense autogrow v-model="part.text" :label="$t('Resolution')" />
          </template>
        </div>
        <q-btn flat no-caps class="mm-accent-text" :label="$t('Open merged draft')" :disable="parts.some(p => p.text == null)"
          @click="open(parts.map(p => p.text).join(''))" />
      </template>
    </template>
    <div v-if="error" class="text-negative">{{ error }}</div>
  </section>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, shallowRef, watch } from 'vue';
import { browserMode, host } from '@/boot/host';
import type { GitRevision } from 'src-shared/host-api';
import type { Page } from '@/services/knowledge';
import { db } from '@/services/db';
import { emptyReview, saveReview, type Review } from '@/services/review';
import { mergeParts } from '@/services/merge';
import { useDocumentsStore } from '@/stores/documents';
import DiffView from '@/components/history/DiffView.vue';
type Choice = { name: string; content: string; branch?: string; origin?: string };
const props = defineProps<{pages: Page[]}>();
const emit = defineEmits<{close:[]}>();
const docs = useDocumentsStore();
const left = shallowRef(props.pages.find(p => p.id === docs.activeId) ?? props.pages[0]);
const right = shallowRef<Choice>(), base = shallowRef<Choice>();
const review = shallowRef<Review>();
const name = ref(''), draft = ref(''), busy = ref(false), error = ref('');
const branches=ref<{name:string;current:boolean}[]>([]);
const destination=ref(''),branchName=ref(''),message=ref(''),gitStatus=ref('');
async function loadBranches(){
  const path=gitPath.value;
  try{const list=await host.call('git:branches',{path});if(path===gitPath.value)branches.value=list;}
  catch(e){error.value=String(e);}
}
async function change(action:'create'|'switch'|'commit',value:string){
  const path=gitPath.value;
  if(docs.docs.some(d=>d.content!==d.savedContent&&(action==='switch'||d.path===path))){
    error.value='Save pending changes first.';return;
  }
  busy.value=true;gitStatus.value=error.value='';
  try{
    await host.call('git:change',{path,action,value});
    if(path!==gitPath.value)return;
    destination.value=branchName.value=message.value='';
    gitStatus.value=translateNotice('Local Git operation complete.');
    await loadBranches();
    if(action==='switch')emit('close');
    else if(action==='commit')await history();
  }catch(e){error.value=String(e);}finally{busy.value=false;}
}
const commits = ref<GitRevision[]>([]), git = ref<Choice[]>([]);
const label = (p: Page) => p && p.name + ' · ' + p.id;
const gitPath = computed(() => !browserMode && left.value && !left.value.note && !left.value.id.startsWith('untitled:') ? left.value.id : '');
const choices = computed<Choice[]>(() => [
  ...(review.value?.versions ?? []).map(v => ({ name: (v.branch ? 'Branch · ' : 'Checkpoint · ') + v.name, content:v.body,
    ...(v.branch ? { branch:v.id, origin:v.base } : {}) })),
  ...git.value, ...props.pages.map(p => ({name: label(p), content:p.content})),
]);
const other = computed(() => right.value?.branch ? draft.value : right.value?.content ?? '');
const parts = ref<ReturnType<typeof mergeParts>>([]);
watch([left,right,base,other], () => {
  parts.value = left.value && base.value && right.value ? mergeParts(left.value.content,base.value.content,other.value) : [];
});
watch(right, value => {
  draft.value = value?.content ?? '';
  base.value = value?.origin != null ? { name:'Branch point', content:value.origin } : undefined;
});
watch(left, async page => {
  branches.value=[];destination.value=branchName.value=message.value=gitStatus.value='';
  review.value = right.value = base.value = undefined;
  git.value = []; commits.value = []; error.value = ''; name.value = '';
  if (!page) return;
  const data = await db.reviews.get(page.id);
  if (left.value === page) review.value = data ?? emptyReview(page.id);
}, { immediate:true });
async function write(versions: Review['versions'], index: number) {
  if (!review.value || busy.value) return;
  busy.value = true;
  try {
    const saved = await saveReview({...review.value, versions});
    if (saved.path === left.value?.id) {
      review.value = saved;
      right.value = choices.value[index];
      name.value = error.value = '';
    }
  } catch (e) { error.value = String(e); }
  finally { busy.value = false; }
}
function snapshot(branch: boolean) {
  if (!review.value || !left.value) return;
  const body = left.value.content;
  if (review.value.versions.some(v => v.name === name.value.trim())) { error.value = translateNotice('Choose a unique name.'); return; }
  void write([{id:crypto.randomUUID(),name:name.value.trim(),body,base:body,branch}, ...review.value.versions],0);
}
function saveBranch() {
  const versions = review.value!.versions;
  const i = versions.findIndex(v => v.id === right.value?.branch);
  if (i >= 0) void write(versions.map((v,j) => i === j ? {...v,body:draft.value} : v),i);
}
async function history() {
  const path = gitPath.value;
  try {
    const results = await host.call('git:history',{path});
    if (gitPath.value === path) { commits.value = results; error.value = results.length ? '' : 'No revisions for this path.'; }
  } catch(e) { error.value = String(e); }
}
async function revision(c: GitRevision) {
  const path = gitPath.value;
  try {
    const content = await host.call('git:revision',{path,commit:c.commit});
    if (gitPath.value === path) {
      const item = {name:'Git · '+c.commit.slice(0,8),content};
      git.value.push(item); right.value = item;
    }
  } catch(e) { error.value = String(e); }
}
function open(text: string) {
  docs.newUntitled();
  docs.update(docs.activeId!,text);
  emit('close');
}
</script>
<style scoped>
pre { white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
