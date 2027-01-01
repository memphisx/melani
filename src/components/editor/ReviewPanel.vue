<template>
  <section class="column no-wrap fit" :aria-label="$t('Document review')">
    <q-toolbar>
      <q-toolbar-title>{{ $t('Review') }}</q-toolbar-title>
      <q-btn autofocus round flat dense icon="close" :aria-label="$t('Close review')" @click="emit('close')" />
    </q-toolbar>
    <q-tabs v-model="tab" dense no-caps align="left" active-class="mm-active">
      <q-tab v-for="t in ['Changes','Comments','Exchange']" :key="t" :name="t" :label="t" />
    </q-tabs>
    <q-separator />
    <div class="col scroll q-pa-md" v-if="doc && review">
      <div v-if="!doc.path" class="text-caption mm-text-2">Save the document before closing to keep this review.</div>
      <q-input v-model="author" dense maxlength="80" :label="$t('Reviewer name')" :placeholder="$t('Anonymous')" />
      <template v-if="tab === 'Changes'">
        <q-expansion-item v-if="review.decisions?.length" dense header-class="q-px-none" :label="$t('Review activity')">
          <div v-for="(item,i) in review.decisions" :key="i" class="text-caption q-py-xs">
            {{ item.author }} · {{ item.action }} · Line {{ item.line }} · {{ new Date(item.time).toLocaleString() }}
          </div>
        </q-expansion-item>
        <q-toggle :label="$t('Track changes')" :model-value="review.baseline !== null" :disable="busy || !!diff.length"
          @update:model-value="v => persist({ baseline: v ? doc!.content : null })" />
        <div v-if="review.baseline === null" class="text-caption mm-text-2">Start tracking before editing. Changes are compared with the accepted text.</div>
        <template v-else>
          <div class="text-caption" role="status">{{ diff.length }} pending {{ diff.length === 1 ? 'change' : 'changes' }} · Saving writes the current draft.</div>
          <div v-if="diff.length>1" class="row items-center">
            <q-btn flat round dense icon="arrow_upward" aria-label="Previous change" :disable="!index" @click="jump(-1)"/>
            <span>{{index+1}} / {{diff.length}}</span>
            <q-btn flat round dense icon="arrow_downward" aria-label="Next change" :disable="index>=diff.length-1" @click="jump(1)"/>
          </div>
          <div v-if="diff.length > batch" class="row items-center justify-between">
            <q-btn dense round flat icon="chevron_left" :aria-label="$t('Previous changes')" :disable="offset === 0 || busy" @click="offset -= batch" />
            <span class="text-caption" aria-live="polite">{{ offset+1 }}–{{ Math.min(offset+batch,diff.length) }} of {{ diff.length }}</span>
            <q-btn dense round flat icon="chevron_right" :aria-label="$t('Next changes')" :disable="offset+batch >= diff.length || busy" @click="offset += batch" />
          </div>
          <div v-for="(change,i) in diff.slice(offset,offset+batch)" :key="i" class="q-py-sm" :data-edit="i+offset" tabindex="-1" role="group" :aria-label="'Change '+(offset+i+1)+' of '+diff.length">
            <div class="text-caption">Line {{ doc.content.slice(0,change.newStart).split('\n').length }}</div>
            <div style="white-space:pre-wrap;overflow-wrap:anywhere"><del v-if="change.removed" class="text-negative">{{ change.removed }}</del><ins v-if="change.added" class="mm-accent-text">{{ change.added }}</ins></div>
            <q-btn flat dense no-caps :label="$t('Accept')" :disable="busy" @click="decision(change,true)" />
            <q-btn flat dense no-caps :label="$t('Reject')" :disable="busy" @click="decision(change,false)" />
            <q-separator />
          </div>
        </template>
      </template>
      <template v-else-if="tab === 'Comments'">
        <div class="text-caption mm-text-2">Select text in the editor, then add a comment.</div>
        <q-input dense autogrow v-model="message" :label="$t('Review comment')" />
        <q-btn flat no-caps class="mm-accent-text" :label="$t('Add comment')" :disable="busy || !message.trim()" @click="comment" />
        <div v-for="thread in review.threads" :key="thread.id" class="q-mt-md" style="overflow-wrap:anywhere">
          <q-separator />
          <div class="text-caption mm-text-2 q-my-sm">“{{ thread.exact }}” · {{ thread.resolved ? 'Resolved' : resolveQuote(doc.content, thread) ? 'Open' : 'Text no longer found' }}</div>
          <div v-for="(text,i) in thread.messages" :key="i" class="q-pb-xs" style="white-space:pre-wrap">
            <div v-if="thread.credits?.[i]" class="text-caption mm-text-2">{{ thread.credits[i]!.author }} · {{ new Date(thread.credits[i]!.time).toLocaleString() }}</div>
            <span>{{ text }}</span>
          </div>
          <q-input v-if="!thread.resolved" dense v-model="replies[thread.id]" :label="$t('Reply')">
            <template #append><q-btn dense flat round icon="reply" :aria-label="$t('Post reply')" :disable="busy || !replies[thread.id]?.trim()" @click="respond(thread)" /></template>
          </q-input>
          <q-btn dense flat no-caps :label="thread.resolved ? 'Reopen' : 'Resolve'" :disable="busy" @click="respond(thread,true)" />
        </div>
      </template>
      <template v-else>
        <p class="text-caption">Includes the current Markdown, accepted text, comments, reviewer names, dates and decisions. Check both versions for private content before sharing.</p>
        <q-btn flat no-caps icon="ios_share" :label="$t('Export review')" @click="download(doc.name + '.review.json',packageReview(review, doc.content))" />
        <q-file dense clearable multiple :model-value="null" label="Combine tracked review packages" accept=".json" @update:model-value="combine"/>
        <q-file dense clearable v-model="file" :aria-label="$t('Review package')" :label="$t('Review package')" accept=".json" />
        <q-btn flat no-caps :label="$t('Open as new draft')" :disable="!file || busy" @click="receive" />
      </template>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { useQuasar } from 'quasar';
import { db } from '@/services/db';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';
import { changes, decide, emptyReview, packageReview, readReview, saveReview, type Change, type Review, type Thread } from '@/services/review';
import { locatePlainText, makeQuote, resolveQuote } from '@/services/anchor';
import { download } from '@/services/browser';
const emit = defineEmits<{ close: [] }>();
const docs = useDocumentsStore(), ui = useUiStore(), $q = useQuasar();
const doc = computed(() => docs.active);
const review = shallowRef<Review>();
const author = ref(localStorage.getItem('melani.reviewer') ?? '');
watch(author, value => localStorage.setItem('melani.reviewer', value));
const credit = () => ({author:author.value.trim() || 'Anonymous',time:Date.now()});
const tab = ref('Changes'), message = ref(''), busy = ref(false);
const replies = ref<Record<string,string>>({});
const file = ref<File | null>(null);
const diff = computed(() => review.value?.baseline != null && doc.value ? changes(review.value.baseline, doc.value.content) : []);
import {nextTick} from 'vue';
import {consolidate} from '@/services/review';
const index=ref(0);
async function jump(delta:number){
 index.value=Math.max(0,Math.min(diff.value.length-1,index.value+delta));
 offset.value=Math.floor(index.value/batch)*batch;
 await nextTick();
 const node=document.querySelector<HTMLElement>('[data-edit="'+index.value+'"]');
 node?.focus();node?.scrollIntoView({block:'nearest'});
}
async function combine(files:File[]|null){
 if(!files?.length)return;
 try{
  const {content,threads,baseline,decisions,conflicts}=consolidate(await Promise.all(files.map(async f=>readReview(await f.text()))));
  docs.newUntitled();
  const id=docs.activeId!;
  docs.update(id,content);
  const next=await saveReview({...emptyReview(id),threads,baseline,decisions});
  if(docs.activeId===id){review.value=next;tab.value='Changes'}
  if(conflicts)$q.notify({type:'warning',message:'Resolve '+conflicts+' overlapping edits marked <<<<<<< in the new draft.'});
 }catch(e){fail(e)}
}
const batch = 100;
const offset = ref(0);
watch(() => diff.value.length, length => {
  index.value=Math.max(0,Math.min(index.value,length-1));
  offset.value = Math.min(offset.value, Math.floor(Math.max(0,length-1)/batch)*batch);
});
watch(() => docs.activeId, async id => {
  index.value=0;offset.value = 0;
  review.value = undefined;
  message.value = '';
  replies.value = {};
  if (!id) return;
  const next = await db.reviews.get(id);
  if (id === docs.activeId) review.value = next ?? emptyReview(id);
}, { immediate: true });
watch(review, v => { ui.reviewThreads = v?.threads.filter(t => !t.resolved) ?? []; });
onBeforeUnmount(() => { ui.reviewThreads = []; });
function fail(e: unknown) { $q.notify({ message: String(e), type: 'negative' }); }
async function persist(patch: Partial<Review>) {
  if (!review.value || busy.value) return;
  busy.value = true;
  try {
    const next = await saveReview({ ...review.value, ...patch });
    if (next.path === docs.activeId) review.value = next;
    return true;
  } catch (e) { fail(e); }
  finally { busy.value = false; }
}
async function decision(change:Change,accept:boolean) {
  const d = doc.value, r = review.value;
  if (!d || r?.baseline == null || busy.value) return;
  const line = d.content.slice(0,change.newStart).split('\n').length;
  const action = accept ? 'Accepted' as const : 'Rejected' as const;
  const decisions = [{...credit(),line,action},...r.decisions ?? []];
  if (accept) { await persist({decisions,baseline:decide(r.baseline,change,true)}); return; }
  const original = d.content;
  const updated = decide(original,change,false);
  docs.update(d.id,updated);
  if (!await persist({decisions}) && d.content === updated) docs.update(d.id,original);
}
async function comment() {
  const sel = ui.activeEditor?.getSelection(), d = doc.value;
  if (!sel?.text.trim() || !d || !review.value) return fail('Select text in the editor first.');
  const offset = (n: number) => d.content.includes('\r\n') ? d.content.replaceAll('\r\n','\n').slice(0,n).replaceAll('\n','\r\n').length : n;
  const range = sel.start < 0 ? locatePlainText(d.content, sel.text) : { start: offset(sel.start), end: offset(sel.end) };
  if (!range) return fail('Select the passage in Source view.');
  const thread = { ...makeQuote(d.content,range.start,range.end), id: crypto.randomUUID(), credits:[credit()], messages: [message.value.trim()], resolved: false };
  if (await persist({ threads: [...review.value.threads, thread] })) message.value = '';
}
async function respond(thread: Thread, resolve = false) {
  const update = resolve ? { ...thread, resolved: !thread.resolved } : { ...thread, credits:[...(thread.credits ?? thread.messages.map(() => null)),credit()], messages: [...thread.messages, replies.value[thread.id]!.trim()] };
  if (await persist({ threads: review.value!.threads.map(t => t === thread ? update : t) })) replies.value[thread.id] = '';
}
async function receive() {
  if (!file.value) return;
  try {
    const { content, threads, baseline, decisions } = readReview(await file.value.text());
    docs.newUntitled();
    const id = docs.activeId!;
    docs.update(id, content);
    const next = await saveReview({ ...emptyReview(id), threads, baseline, decisions });
    if (docs.activeId === id) { review.value = next; tab.value = 'Changes'; }
  } catch (e) { fail(e); }
}
</script>
