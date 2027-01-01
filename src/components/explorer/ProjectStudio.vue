<template>
  <section class="col scroll q-pa-md">
    <div class="text-negative" role="alert">{{ error }}</div>
    <q-linear-progress v-if="busy" indeterminate />
    <Transfer
      v-if="tab === 'Transfer'"
      :pages="pages"
      :materials="items"
      :attachments="files"
      :scope="scope"
      @reload="load"
      @close="emit('close')"
    />
    <template v-else>
      <q-input
        dense
        clearable
        v-model="query"
        :label="$t('Search documents, sources, attachments and annotations')"
        maxlength="240"
      />
      <div v-if="tab === 'Home'" class="q-py-md">
        <div class="text-subtitle1">
          {{ pages.length }} documents · {{ words.toLocaleString() }} words · {{ tasks.length }} open tasks ·
          {{ files.length }} attachments
        </div>
        <template v-if="!query">
          <div v-if="!browserMode" class="row q-gutter-xs">
            <q-btn
              v-for="path in settings.s.recentProjects.slice(0, 6)"
              :key="path"
              dense
              flat
              no-caps
              icon="folder"
              :label="path.split(/[\\/]/).at(-1)"
              @click="
                ws.openFolder(path);
                emit('close');
              "
            />
          </div>
          <div class="text-subtitle2 q-mt-md">Upcoming deadlines</div>
          <q-item
            v-for="t in tasks.filter((t) => t.plan.due).slice(0, 8)"
            :key="t.id"
            dense
            clickable
            @click="emit('open', t.page)"
            ><q-item-section>{{ t.plan.title }}</q-item-section
            ><q-item-section side>{{ t.plan.due }}</q-item-section></q-item
          >
          <div class="text-subtitle2 q-mt-md">Favourites and recently edited</div>
        </template>
        <q-list separator>
          <q-item v-for="p in found" :key="p.id" dense clickable @click="emit('open', p)">
            <q-item-section
              >{{ stars.includes(p.id) ? '★ ' : '' }}{{ p.name
              }}<q-item-label caption>{{ issues(p.content).join(' · ') }}</q-item-label></q-item-section
            >
          </q-item>
          <q-item
            v-for="a in annotations.filter((a) => query && matches(a.text))"
            :key="a.id"
            dense
            clickable
            @click="emit('open', a.page)"
            ><q-item-section>{{ a.page.name }} · {{ a.text.slice(0, 300) }}</q-item-section></q-item
          >
        </q-list>
      </div>
      <template v-if="tab === 'Studio'">
        <div class="row items-center q-gutter-sm q-mt-sm">
          <q-select
            dense
            :label="$t('View')"
            :option-label="(value) => (value ? $t(value) : value)"
            :options="views"
            v-model="view"
            class="col"
          />
          <q-btn dense flat icon="add" :label="$t('New entry')" @click="fresh" />
          <q-btn
            dense
            flat
            icon="description"
            :label="$t('Compile scenes')"
            v-if="view === 'Corkboard'"
            :disable="!scenes.length"
            @click="draft(scenes.map((m) => '## ' + m.name + '\n\n' + m.body).join('\n\n'))"
          />
        </div>
        <q-expansion-item v-if="view === 'Style guide'" dense :label="$t('Check project wording')">
          <template v-if="items.some(m => m.kind === 'Style rule' && m.name.trim())">
            <div v-if="!report.length" class="text-caption">{{ $t('No matches') }}</div>
            <q-item v-for="{page, hits} in report" :key="page.id" dense clickable @click="emit('open', page)">
              <q-item-section>
                <q-item-label>{{ page.name }} ({{ hits.length }})</q-item-label>
                <q-item-label caption v-for="(hit, i) in hits.slice(0, 5)" :key="i">{{ hit.line }} · {{ hit.advice }}</q-item-label>
              </q-item-section>
            </q-item>
          </template>
          <div v-else class="text-caption">{{ $t('Save a style rule first.') }}</div>
        </q-expansion-item>
        <div v-if="view === 'Research'" class="row items-center q-gutter-sm">
          <q-file
            class="col"
            dense
            :model-value="null"
            :label="$t('Import Zotero export, BibTeX or RIS')"
            accept=".bib,.ris,.json"
            @update:model-value="importRefs"
          />
          <q-btn
            v-if="!browserMode"
            dense
            flat
            :label="$t('Read local Zotero library')"
            :disable="busy"
            @click="importRefs(null, true)"
          />
          <q-file class="col" dense :model-value="null" :label="$t('Add attachment')" @update:model-value="addFile" />
        </div>
        <q-expansion-item v-if="view === 'Research' && sources.length" dense :label="$t('Bibliography preview')">
          <q-select dense multiple clearable emit-value map-options use-chips
            v-model="chosen" :options="sources" option-value="id"
            :option-label="sourceLabel" :label="$t('Sources to include')" />
          <div class="text-caption">{{ chosen?.length ? $t('Selected sources only') : $t('All matching sources') }}</div>
          <div style="white-space: pre-wrap; max-height: 12rem; overflow: auto">{{ references }}</div>
          <q-btn dense flat icon="article" :disable="!references" :label="$t('New draft')" @click="draft(references)" />
        </q-expansion-item>
        <div class="row q-col-gutter-md q-mt-sm">
          <div class="col-12 col-sm-5">
            <q-select
              dense
              :label="$t('Entry type')"
              v-model="entry.kind"
              :option-label="(value) => (value ? $t(value) : value)"
              :options="kinds"
            />
            <q-input dense :label="$t('Title, token name or phrase to avoid')" maxlength="240" v-model="entry.name" />
            <q-input
              v-if="entry.kind === 'Event' || entry.kind === 'Scene'"
              dense
              stack-label
              :label="$t('Story date')"
              type="date"
              v-model="entry.day"
            />
            <q-select
              v-if="entry.kind === 'Scene'"
              dense
              :label="$t('Status')"
              v-model="entry.status"
              :option-label="(value) => (value ? $t(value) : value)"
              :options="['Planned', 'Draft', 'Review', 'Final']"
            />
            <template v-if="entry.kind === 'Relationship'">
              <q-select dense :label="$t('From')" v-model="entry.from" :options="names" />
              <q-select dense :label="$t('To')" v-model="entry.to" :options="names" />
            </template>
            <q-select
              v-else-if="entry.kind === 'Translation'"
              dense
              :label="$t('Original document')"
              :options="pages.map((p) => p.name)"
              v-model="entry.from"
            />
            <q-input v-else dense :label="$t('Source, character or reference')" v-model="entry.from" maxlength="500">
              <template v-if="entry.kind === 'Quotation'" #append>
                <q-btn flat dense round icon="menu_book" :aria-label="$t('Choose a saved source')">
                  <q-tooltip>{{ $t('Choose a saved source') }}</q-tooltip>
                  <q-menu class="mm-overlay-menu" @before-show="sourceQuery = ''">
                    <q-list dense style="width: min(360px, 85vw)">
                      <q-item><q-item-section>
                        <q-input dense autofocus :label="$t('Search sources')" v-model="sourceQuery" />
                      </q-item-section></q-item>
                      <q-item v-if="!sourceOptions.length">{{ $t('No matches') }}</q-item>
                      <q-item v-for="source in sourceOptions" :key="source.id" clickable v-close-popup
                        @click="entry.from = sourceLabel(source)">
                        <q-item-section style="overflow-wrap:anywhere">{{ sourceLabel(source) }}</q-item-section>
                      </q-item>
                    </q-list>
                  </q-menu>
                </q-btn>
              </template>
            </q-input>
            <q-input v-if="entry.kind === 'Quotation'" dense :label="$t('Page or section')" v-model="entry.to" maxlength="120" />
            <q-input
              type="textarea"
              rows="7"
              dense
              v-model="entry.body"
              :label="$t(entry.kind === 'Style rule' ? 'Preferred wording' : 'Markdown or quotation')"
            />
            <q-btn
              dense
              flat
              color="primary"
              :label="$t('Save entry')"
              :disable="!entry.name.trim() || busy"
              @click="store"
            />
            <q-btn dense flat :label="$t('New draft')" :disable="!entry.body" @click="draft(entry.body)" />
            <div class="text-caption" v-if="entry.kind === 'Variable' || entry.kind === 'Block'">
              Insert {{ token(entry) }} into your document. Export substitutes the saved text.
            </div>
            <div v-if="entry.kind === 'Style rule'" class="text-caption">
              Home lists matching phrases in each document.
            </div>
          </div>
          <div class="col-12 col-sm-7">
            <div v-if="entry.kind === 'Translation'" class="q-pa-sm" style="white-space: pre-wrap">
              {{ pages.find((p) => p.name === entry.from)?.content }}
            </div>
            <div class="row q-gutter-sm">
              <q-card
                v-for="m in filtered"
                :key="m.id"
                flat
                bordered
                class="q-pa-sm"
                :style="{ width: view === 'Corkboard' ? '46%' : '100%' }"
                :draggable="view === 'Corkboard'"
                @dragstart="drag = m.id"
                @dragover.prevent
                @drop.prevent="reorder(m)"
              >
                <div class="text-caption">
                  {{ m.day }} {{ $t(m.kind) }} {{ m.kind === 'Scene' ? '· ' + $t(m.status || '') : '' }}
                </div>
                <q-btn dense flat no-caps class="full-width" align="left" :label="label(m)" @click="entry = { ...m }" />
                <div class="text-caption" style="overflow-wrap: anywhere">{{ m.body.slice(0, 180) }}</div>
                <div v-if="m.kind === 'Quotation'" class="text-caption" style="overflow-wrap:anywhere">
                  {{ [m.from, m.to].filter(Boolean).join(', ') }}
                </div>
                <q-btn flat dense no-caps :label="$t('Insert')" :disable="!ui.activeEditor" @click="insert(m)" />
                <q-btn v-if="m.kind === 'Style rule' && m.body.trim()" dense flat no-caps
                  :disable="reviewActive || busy" :label="$t('Preview changes')"
                  @click="emit('previewRule', { find: m.name, replacement: m.body })">
                  <q-tooltip v-if="reviewActive">{{ $t('Finish review') }}</q-tooltip>
                </q-btn>
                <template v-if="view === 'Corkboard'">
                  <q-btn
                    dense
                    flat
                    round
                    icon="arrow_upward"
                    :aria-label="$t('Move scene earlier') + ' · ' + m.name"
                    :disable="busy || m.id === scenes[0]?.id"
                    @click="moveScene(m, -1)"
                  />
                  <q-btn
                    dense
                    flat
                    round
                    icon="arrow_downward"
                    :aria-label="$t('Move scene later') + ' · ' + m.name"
                    :disable="busy || m.id === scenes.at(-1)?.id"
                    @click="moveScene(m, 1)"
                  />
                </template>
                <q-btn dense flat round icon="delete" :aria-label="$t('Delete entry')" @click="remove(m.id, false)" />
              </q-card>
            </div>
          </div>
        </div>
      </template>
      <q-item v-for="m in tab === 'Home' && query ? filtered : []" :key="m.id" dense
        ><q-item-section>{{ label(m) }} · {{ m.body.slice(0, 200) }}</q-item-section></q-item
      >
      <q-item v-for="a in files.filter((a) => matches(a.file.name + ' ' + a.text))" :key="a.id" dense>
        <q-item-section
          >{{ a.file.name }}<q-item-label caption>{{ snippet(a.text) }}</q-item-label></q-item-section
        >
        <q-item-section side
          ><q-btn dense flat round icon="download" :aria-label="$t('Download attachment')" @click="saveFile(a)"
        /></q-item-section>
        <q-item-section side
          ><q-btn dense flat round icon="delete" :aria-label="$t('Remove attachment')" @click="remove(a.id, true)"
        /></q-item-section>
      </q-item>
    </template>
  </section>
</template>
<script setup lang="ts">
import { ref, computed, onMounted, shallowRef, watch } from 'vue';
import { Dialog } from 'quasar';
import { browserMode } from '@/boot/host';
import { db } from '@/services/db';
import { download } from '@/services/browser';
import type { Page } from '@/services/knowledge';
import { useDocumentsStore } from '@/stores/documents';
import { useUiStore } from '@/stores/ui';
import {
  kinds,
  blankMaterial,
  styleIssues,
  reviewStyle,
  referenceDraft,
  quotationMarkdown,
  sourceLabel,
  distinctSources,
  attachment,
  zotero,
  type Material,
  type Attachment,
  type Kind,
} from '@/services/studio';
import { taskPlan } from '@/services/taskBoard';
import Transfer from './Transfer.vue';
const props = defineProps<{ scope: string; tab: string; reviewActive: boolean; pages: Page[]; stars: string[] }>();
const emit = defineEmits<{ open: [page: Page]; close: []; previewRule: [rule: { find: string; replacement: string }] }>();
import { useWorkspaceStore } from '@/stores/workspace';
import { useSettingsStore } from '@/stores/settings';
const ws = useWorkspaceStore(),
  settings = useSettingsStore();
const ui = useUiStore(),
  docs = useDocumentsStore();
const views = [
  'Research',
  'Corkboard',
  'Story',
  'Timeline',
  'Style guide',
  'Reusable text',
  'Translation',
  'Everything',
];
const view = ref('Research'),
  query = ref(''),
  drag = ref(''),
  busy = ref(false),
  error = ref('');
const items = shallowRef<Material[]>([]),
  files = shallowRef<Attachment[]>([]),
  entry = ref(blankMaterial(props.scope));
const notes = shallowRef<{ id: string; path: string; text: string }[]>([]);
const recent = shallowRef(new Map<string, number>());
const annotations = computed(() =>
  notes.value.flatMap((a) => {
    const page = props.pages.find((p) => p.id === a.path);
    return page ? [{ ...a, page }] : [];
  }),
);
function matches(text: string) {
  return !query.value || text.toLowerCase().includes(query.value.toLowerCase());
}
function snippet(text: string) {
  const i = Math.max(0, text.toLowerCase().indexOf((query.value || '').toLowerCase()) - 40);
  return text.slice(i, i + 180);
}
const issues = (s: string) => styleIssues(s, items.value);
const names = computed(() => [...new Set([...props.pages.map((p) => p.name), ...items.value.map((m) => m.name)])]);
const words = computed(() => props.pages.reduce((n, p) => n + (p.content.match(/\S+/g)?.length ?? 0), 0));
const tasks = computed(() =>
  props.pages
    .flatMap((page) =>
      page.tasks.filter((t) => !t.checked).map((t) => ({ id: page.id + t.offset, page, plan: taskPlan(t) })),
    )
    .sort((a, b) => a.plan.due.localeCompare(b.plan.due)),
);
const found = computed(() =>
  props.pages
    .filter((p) => matches(p.search))
    .sort(
      (a, b) =>
        Number(props.stars.includes(b.id)) - Number(props.stars.includes(a.id)) ||
        (recent.value.get(b.id) ?? 0) - (recent.value.get(a.id) ?? 0),
    )
    .slice(0, query.value ? 100 : 20),
);
const groups: Record<string, Kind[]> = {
  Research: ['Source', 'Quotation'],
  Corkboard: ['Scene'],
  Story: ['Place', 'Character', 'Relationship', 'Event'],
  Timeline: ['Event', 'Scene'],
  'Style guide': ['Style rule'],
  'Reusable text': ['Block', 'Variable'],
  Translation: ['Translation'],
};
const scenes = computed(() => items.value.filter((i) => i.kind === 'Scene'));
const filtered = computed(() =>
  items.value
    .filter(
      (m) =>
        (props.tab === 'Home' || !groups[view.value] || groups[view.value]!.includes(m.kind)) &&
        matches([m.name, m.body, m.from, m.to].join(' ')),
    )
    .sort((a, b) => (view.value === 'Timeline' ? a.day.localeCompare(b.day) : a.order - b.order)),
);
const sourceQuery = ref('');
const sourceOptions = computed(() => items.value
  .filter(m => m.kind === 'Source' && sourceLabel(m).toLowerCase().includes(sourceQuery.value.trim().toLowerCase()))
  .sort((a, b) => a.name.localeCompare(b.name)));
const sources = computed(() => {
  const matches = new Set(filtered.value);
  const selected = new Set(chosen.value ?? []);
  return items.value.filter(m => m.kind === 'Source' && (matches.has(m) || selected.has(m.id)));
});
const chosen = ref<string[] | null>([]);
const references = computed(() => {
  const selected = new Set(chosen.value ?? []);
  return referenceDraft(selected.size
    ? items.value.filter(m => selected.has(m.id))
    : sources.value);
});
const report = computed(() => props.pages
  .map(page => ({ page, hits: reviewStyle(page.content, items.value) }))
  .filter(result => result.hits.length));
const label = (m: Material) => (m.kind === 'Relationship' ? m.from + ' → ' + m.name + ' → ' + m.to : m.name);
const token = (m: Material) => '{{' + (m.kind === 'Variable' ? 'var:' : 'block:') + m.name + '}}';
function fresh() {
  entry.value = blankMaterial(props.scope, groups[view.value]?.[0] ?? 'Source');
}
watch(view, () => {
  if (!entry.value.name && !entry.value.body) fresh();
});
function draft(content: string) {
  docs.newUntitled();
  docs.update(docs.activeId!, content);
  emit('close');
}
function insert(m: Material) {
  if (m.kind === 'Quotation') ui.activeEditor?.insertBlock(quotationMarkdown(m));
  else ui.activeEditor?.insertAt(['Block', 'Variable'].includes(m.kind) ? token(m) : m.body);
  emit('close');
}
async function load() {
  items.value = await db.materials.where('scope').equals(props.scope).sortBy('order');
  const ids = new Set(items.value.filter(m => m.kind === 'Source').map(m => m.id));
  chosen.value = chosen.value?.filter(id => ids.has(id)) ?? [];
  files.value = await db.attachments.where('scope').equals(props.scope).toArray();
  notes.value = (await db.annotations.toArray()).map((a) => ({ id: a.id, path: a.path, text: a.note + ' ' + a.exact }));
  const times = new Map((await db.library.toArray()).map((p) => [p.path, p.updatedAt] as const));
  for (const f of await db.files.toArray())
    if (f.lastVersionId) {
      const v = await db.versions.get(f.lastVersionId);
      if (v) times.set(f.path, v.ts);
    }
  recent.value = times;
}
onMounted(load);
async function run(fn: () => Promise<unknown>) {
  busy.value = true;
  error.value = '';
  try {
    await fn();
    await load();
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function store() {
  await run(() => db.materials.put({ ...entry.value, name: entry.value.name.trim() }));
  if (!error.value) fresh();
}
function remove(id: string, isFile: boolean) {
  Dialog.create({ message: 'Remove this item from the project?', cancel: true }).onOk(() =>
    run(() => (isFile ? db.attachments.delete(id) : db.materials.delete(id))),
  );
}
async function addFile(f: File | null) {
  if (f) await run(() => attachment(props.scope, f));
}
async function saveFile(a: Attachment) {
  download(a.file.name, new Uint8Array(await a.file.arrayBuffer()));
}
function moveScene(scene: Material, direction: number) {
  const index = scenes.value.findIndex((item) => item.id === scene.id);
  if (index >= 0) void reorder(scene, scene.id, index + direction);
}
async function reorder(target: Material, id = drag.value, destination?: number) {
  if (view.value !== 'Corkboard') return;
  const list = [...scenes.value],
    i = list.findIndex((m) => m.id === id);
  const j = destination ?? list.findIndex((m) => m.id === target.id);
  drag.value = '';
  if (i < 0 || j < 0 || i === j || j >= list.length || busy.value) return;
  const [card] = list.splice(i, 1);
  list.splice(j, 0, card!);
  await run(() => db.materials.bulkPut(list.map((m, order) => ({ ...m, order }))));
}
async function importRefs(f: File | null, local = false) {
  if (!f && !local) return;
  await run(async () => {
    let entries: Material[];
    if (local) entries = await zotero(props.scope);
    else {
      if (f!.size > 2e6) throw Error('Use an export under 2 MB.');
      const text = await f!.text();
      if (/\.json$/i.test(f!.name)) {
        const data = JSON.parse(text);
        entries = (Array.isArray(data) ? data : data.items)
          .slice(0, 500)
          .map((d: { title?: string; DOI?: string; url?: string; abstract?: string }) => ({
            ...blankMaterial(props.scope),
            name: String(d.title ?? 'Reference'),
            from: String(d.DOI ?? d.url ?? ''),
            body: String(d.abstract ?? d.title ?? ''),
          }));
      } else
        entries = (await import('@/services/citations'))
          .bibliography(text, 'apa', /\.ris$/i.test(f!.name))
          .map((e) => ({ ...blankMaterial(props.scope), name: e.label, body: e.value, status: 'APA' }));
    }
    await db.materials.bulkPut(distinctSources(entries, items.value));
  });
}
</script>
