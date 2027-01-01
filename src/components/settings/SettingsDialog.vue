<template>
  <q-dialog :model-value="modelValue" @update:model-value="emit('update:modelValue', $event)" @show="refreshUsage">
    <!-- Etesian "Settings split": a window of its own; groups with squircle icons and search on the left, the page on the right.
         Narrow (< 760 px) the same list drills down with a Back link. Changes apply immediately. -->
    <q-card class="mm-settings column no-wrap">
      <div class="mm-winbar">
        <span class="mm-winbar__lead">
          <q-avatar size="26px" square class="mm-appicon hd-lit" style="background: #555" icon="settings" font-size="15px" text-color="white" />
        </span>
        <h1 class="mm-winbar__title ellipsis">{{ $t('Settings') }}</h1>
        <span class="mm-winbar__drag" />
        <span class="mm-winbar__ctl">
          <q-btn v-close-popup flat round dense icon="close" :aria-label="$t('Close')" class="mm-winbar__close" />
        </span>
      </div>

      <div class="mm-sset col" :class="{ 'is-page': showPage }">
        <nav class="mm-sset__side" :aria-label="$t('Settings')">
          <div class="q-px-sm q-pt-sm">
            <q-input v-model="q" dense clearable :placeholder="$t('Search settings')">
              <template #prepend><q-icon name="search" /></template>
            </q-input>
          </div>
          <template v-for="g in filteredGroups" :key="g.title">
            <div class="mm-section q-px-md"><span>{{ g.title }}</span></div>
            <q-list>
              <q-item v-for="p in g.pages" :key="p.id" clickable :active="p.id === page && !narrowList" active-class="mm-active" @click="open(p.id)">
                <q-item-section avatar>
                  <q-avatar size="32px" square class="mm-appicon hd-lit" :style="{ background: p.color }" :icon="p.icon" font-size="18px" text-color="white" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ p.title }}</q-item-label>
                  <q-item-label caption>{{ p.subtitle }}</q-item-label>
                </q-item-section>
                <q-item-section side><q-icon name="chevron_right" size="18px" /></q-item-section>
              </q-item>
            </q-list>
          </template>
        </nav>

        <section v-if="cur" class="mm-sset__page" :aria-label="cur.title">
          <q-btn flat dense no-caps icon="chevron_left" :label="$t('Settings')" class="mm-sset__back" @click="showPage = false" />
          <h2 class="mm-sset__title">{{ cur.title }}</h2>

          <!-- Appearance -->
          <template v-if="page === 'appearance'">
            <q-select v-model="s.language" dense emit-value map-options class="q-mb-md" :label="$t('Language')"
                :options="[{label:'English',value:'en'}, {label:'Ελληνικά',value:'el'},{label:'Deutsch',value:'de'}]" />
            <q-list>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Theme') }}</q-item-label>
                  <q-item-label caption>{{ $t('Dark is true black, for OLED screens') }}</q-item-label>
                  <div class="q-mt-sm">
                    <q-btn-toggle v-model="s.dark" dense
                      :options="[{ label: $t('System'), value: 'auto' }, { label: $t('Light'), value: false }, { label: $t('Dark'), value: true }]" />
                  </div>
                </q-item-section>
              </q-item>
              <q-item><q-item-section><q-select dense label="Etesian app accent" :model-value="s.accent??'documents'" :options="accents" @update:model-value="s.accent=$event"/></q-item-section></q-item>
            </q-list>
          </template>

          <!-- Editing -->
          <template v-else-if="page === 'editor'">
            <q-list>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Editor font size') }}</q-item-label>
                  <q-slider v-model="s.fontSize" :min="11" :max="24" :step="1" class="q-mt-sm" />
                </q-item-section>
                <q-item-section side class="mm-settings__value">{{ s.fontSize }} px</q-item-section>
              </q-item>
              <q-item tag="label">
                <q-item-section>
                  <q-item-label>{{ $t('Custom document style') }}</q-item-label>
                  <q-item-label caption>Use these settings for all rich text views and document exports. Source view keeps the editor font size.</q-item-label>
                </q-item-section>
                <q-item-section side><q-toggle v-model="s.customStyle" :aria-label="$t('Custom document style')" /></q-item-section>
              </q-item>
              <template v-if="s.customStyle">
                <q-item>
                  <q-item-section><q-toggle dense label="Hyphenate" v-model="s.documentStyle.hyphenate"/><q-toggle dense label="Drop cap" v-model="s.documentStyle.dropCap"/>
                  <q-toggle dense label="Small caps headings" v-model="s.documentStyle.smallCaps"/>
                  <q-input dense type="number" min="1" max="6" label="Widow and orphan lines" v-model.number="s.documentStyle.widows"/></q-item-section>
                  <q-item-section>
                    <q-file dense label="Load local font" :model-value="null" accept=".woff2,.woff,.ttf,.otf" @update:model-value="installFont"/>
                    <q-select v-model="s.documentStyle.font" dense :label="$t('Body font')" :options="fonts" /></q-item-section>
                  <q-item-section side><q-btn dense :label="$t('Reset style')" @click="s.documentStyle = defaultStyle()" /></q-item-section>
                </q-item>
                <q-item v-for="field in styleFields" :key="field.key">
                  <q-item-section>
                    <q-item-label>{{ $t(field.label) }}</q-item-label>
                    <q-slider v-model="s.documentStyle[field.key]" :min="field.min" :max="field.max" :step="field.step"
                      :aria-label="$t(field.label)" class="q-mt-sm" />
                  </q-item-section>
                  <q-item-section side class="mm-settings__value">{{ s.documentStyle[field.key] }} {{ field.unit }}</q-item-section>
                </q-item>
                <q-item><q-item-section>
                  <q-input dense v-model="s.documentStyle.header" maxlength="100" :label="$t('Export header')" />
                  <q-input dense v-model="s.documentStyle.footer" maxlength="100" :label="$t('Export footer')" />
                  <q-toggle v-model="s.documentStyle.pageNumbers" :label="$t('Number exported pages')" />
                </q-item-section></q-item>
              </template>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Default view') }}</q-item-label>
                  <q-item-label caption>{{ $t('How documents open') }}</q-item-label>
                  <div class="q-mt-sm">
                    <q-btn-toggle v-model="s.viewMode" dense
                      :options="[{ label: $t('Document'), value: 'wysiwyg' }, { label: $t('Side by side'), value: 'split' }, { label: $t('Source'), value: 'source' }]" />
                  </div>
                </q-item-section>
              </q-item>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Open documents') }}</q-item-label>
                  <q-item-label caption>As tabs in the title bar, or as a list in the sidebar next to the files. Narrow windows always use the document picker.</q-item-label>
                  <div class="q-mt-sm">
                    <q-btn-toggle v-model="s.tabsAt" dense
                      :options="[{ label: $t('Title bar'), value: 'top' }, { label: $t('Sidebar'), value: 'side' }]" />
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
          </template>

          <!-- AI assistants -->
          <template v-else-if="page === 'ai'">
            <q-list>
              <q-item tag="label">
                <q-item-section>
                  <q-item-label>{{ $t('AI assistants') }}</q-item-label>
                  <q-item-label caption>Off by default. When off, nothing is ever sent to an assistant and AI features are hidden.</q-item-label>
                </q-item-section>
                <q-item-section side><q-toggle v-model="s.aiEnabled" /></q-item-section>
              </q-item>
            </q-list>
            <template v-if="s.aiEnabled">
              <div class="mm-section"><span>Assistant types</span></div>
              <AgentTypesPicker />
              <div class="mm-section"><span>{{ $t('Assistants') }}</span></div>
              <AgentList />
            </template>
          </template>

          <!-- Project connections -->
          <!-- Dropped files: per project -->
          <template v-else-if="page === 'drop' && ws.root">
            <p class="mm-text-2 text-body2 q-px-md q-mb-md">
              When you drop a file that isn't Markdown into a document in <b>{{ rootName }}</b>, it is linked at the drop point
              (images show as images). Markdown files always open in a tab.
            </p>
            <q-item>
              <q-item-section>
                <q-item-label>{{ $t('When a file is dropped') }}</q-item-label>
                <div class="q-mt-sm">
                  <q-btn-toggle v-model="drop.action" dense
                    :options="[{ label: $t('Ask'), value: 'ask' }, { label: $t('Link where it is'), value: 'link' }, { label: $t('Copy into project'), value: 'copy' }]" />
                </div>
              </q-item-section>
            </q-item>
            <q-item>
              <q-item-section>
                <q-item-label>{{ $t('Copy into folder') }}</q-item-label>
                <q-item-label caption>Relative to the project root. Created when the first file is copied; names never overwrite.</q-item-label>
                <q-input v-model="drop.folder" dense class="q-mt-sm" :prefix="`${rootName}/`" style="max-width: 360px"
                  :rules="[(v: string) => !!v.trim() && !/(^|[\\/])\.\.([\\/]|$)/.test(v) || 'A folder inside the project']" />
              </q-item-section>
            </q-item>
          </template>

          <template v-else-if="page === 'projects'">
            <ProjectConnections />
          </template>

          <!-- History & storage -->
          <template v-else-if="page === 'storage'">
            <q-list>
              <q-item>
                <q-item-section avatar>
                  <q-circular-progress :value="pct" size="48px" :thickness="0.16" color="primary" track-color="transparent" class="mm-ring" />
                </q-item-section>
                <q-item-section>
                  <q-item-label>{{ fmtBytes(usage.usage) }} used</q-item-label>
                  <q-item-label caption>{{ usage.versions }} versions of {{ usage.files }} files · quota {{ fmtBytes(usage.quota) }}</q-item-label>
                </q-item-section>
              </q-item>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Keep history for') }}</q-item-label>
                  <q-item-label caption>Every version is kept locally, so you can undo changes and recover deleted files.</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-input v-model.number="s.historyRetentionDays" type="number" dense suffix="days" style="width: 120px" />
                </q-item-section>
              </q-item>
            </q-list>
            <template v-if="!browserMode">
              <div class="mm-section"><span>Project indexing</span></div>
              <div class="q-px-md q-pb-md">
                <q-input v-model="s.indexExclusions" type="textarea" rows="3" outlined dense
                  :label="$t('Excluded names or relative paths')" placeholder="private&#10;research/interviews&#10;draft.md" />
                <p class="text-caption mm-text-2 q-mt-sm">
                  One per line across all projects. Names match at any depth, paths start at the project root.
                  Excluded files stay in the explorer. Background history, workspace search, quick open and
                  assistant project listings skip them. Open tabs and previous history remain available.
                </p>
              </div>
            </template>
            <div class="mm-section"><span>Clean up</span></div>
            <q-list>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Old versions') }}</q-item-label>
                  <q-item-label caption>Remove versions older than {{ s.historyRetentionDays }} days</q-item-label>
                </q-item-section>
                <q-item-section side><q-btn dense :label="$t('Remove')" @click="prune" /></q-item-section>
              </q-item>
              <q-item v-if="!browserMode">
                <q-item-section>
                  <q-item-label>{{ $t('Current project') }}</q-item-label>
                  <q-item-label caption class="ellipsis">{{ ws.root ?? 'No folder open' }}</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-btn dense :label="$t('Clear')" :disable="!ws.root"
                    @click="confirm('Clear this project\'s history?', 'Its versions and deleted files can no longer be recovered.', () => clearProject(ws.root!))" />
                </q-item-section>
              </q-item>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('All history') }}</q-item-label>
                  <q-item-label caption>{{ $t('Every version of every file') }}</q-item-label>
                </q-item-section>
                <q-item-section side>
                  <q-btn dense color="negative" :label="$t('Clear all')"
                    @click="confirm('Clear all history?', 'Deleted files can no longer be recovered.', clearAll)" />
                </q-item-section>
              </q-item>
            </q-list>
          </template>

          <!-- Setup & reset -->
          <template v-else-if="page === 'reset'">
            <q-list>
              <LocalCopies />
              <ReleaseCheck v-if="!browserMode" />
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Setup wizard') }}</q-item-label>
                  <q-item-label caption>{{ $t('Walk through appearance and assistants again. Your settings are kept.') }}</q-item-label>
                </q-item-section>
                <q-item-section side><q-btn dense :label="$t('Run')" @click="rerunWizard" /></q-item-section>
              </q-item>
              <q-item>
                <q-item-section>
                  <q-item-label>{{ $t('Reset to factory settings') }}</q-item-label>
                  <q-item-label caption>{{ $t('Forget every preference, assistant and project connection, then start the setup wizard.') }}</q-item-label>
                </q-item-section>
                <q-item-section side><q-btn dense color="negative" :label="$t('Reset…')" @click="factoryReset" /></q-item-section>
              </q-item>
            </q-list>
          </template>
        </section>
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { tr } from '@/services/locale';
import LocalCopies from "./LocalCopies.vue";
import ReleaseCheck from './ReleaseCheck.vue';
import { browserMode } from '@/boot/host';
import { computed, ref, watch } from 'vue';
import { format, Notify, useQuasar } from 'quasar';
import { DEFAULT_DROP, useSettingsStore } from '@/stores/settings';
import { useWorkspaceStore } from '@/stores/workspace';
import { useUiStore } from '@/stores/ui';
import { useChatStore } from '@/stores/chat';
import AgentTypesPicker from '@/components/agents/AgentTypesPicker.vue';
import { fonts, defaultStyle } from '@/services/documentStyle';
import AgentList from '@/components/agents/AgentList.vue';
import ProjectConnections from '@/components/agents/ProjectConnections.vue';
import { clearAll, clearProject, pruneOlderThan, storageUsage } from '@/services/history';

const props = defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const $q = useQuasar();
const settings = useSettingsStore();
const ws = useWorkspaceStore();
import {accents,localFont} from '@/services/appearance';
const s = settings.s;
async function installFont(file:File|null){
 if(!file)return;
 try{await localFont(file);s.documentStyle.font='Melani Custom'}
 catch(e){$q.notify(String(e))}
}

const styleFields = [
  { key: 'size', label: 'Body size', min: 8, max: 20, step: 1, unit: 'pt' },
  { key: 'margin', label: 'Page margins', min: 5, max: 35, step: 1, unit: 'mm' },
  { key: 'line', label: 'Line spacing', min: 1, max: 2.5, step: 0.1, unit: '×' },
  { key: 'gap', label: 'Paragraph spacing', min: 0, max: 24, step: 1, unit: 'pt' },
] as const;
const usage = ref({ usage: 0, quota: 0, files: 0, versions: 0 });
const pct = computed(() => (usage.value.quota ? (usage.value.usage / usage.value.quota) * 100 : 0));
const fmtBytes = format.humanStorageSize;
async function refreshUsage() {
  usage.value = await storageUsage();
}

interface Page { id: string; title: string; icon: string; color: string; subtitle: string }
const VIEW_LABEL = { wysiwyg: 'Document', split: 'Side by side', source: 'Source' } as const;
// Squircle colours are Etesian N9 accents.
const groups = computed<{ title: string; pages: Page[] }[]>(() => [
  { title: 'Editor', pages: [
    { id: 'appearance', title: 'Appearance', icon: 'dark_mode', color: '#3E4A5C', subtitle: s.dark === 'auto' ? 'Match system' : s.dark ? 'Dark' : 'Light' },
    { id: 'editor', title: 'Editing', icon: 'description', color: '#EA650A', subtitle: `${s.fontSize} px · ${VIEW_LABEL[s.viewMode]} · tabs in ${s.tabsAt === 'top' ? 'title bar' : 'sidebar'}` },
  ] },
  ...(ws.root ? [{ title: 'This project', pages: [
    { id: 'drop', title: 'Dropped files', icon: 'move_to_inbox', color: '#0F8A7E', subtitle: dropSubtitle.value },
  ] }] : []),
  { title: 'Assistants', pages: [
    { id: 'ai', title: 'AI assistants', icon: 'auto_awesome', color: '#821DDE', subtitle: s.aiEnabled ? `${settings.activeAgents.length} active` : 'Off' },
    ...(s.aiEnabled ? [{ id: 'projects', title: 'Project connections', icon: 'link', color: '#2F7D1E', subtitle: `${Object.keys(s.projectAgents).length} connected` }] : []),
  ] },
  { title: 'Data', pages: [
    { id: 'storage', title: 'History & storage', icon: 'history', color: '#0093D0', subtitle: fmtBytes(usage.value.usage) },
    { id: 'reset', title: 'Setup & reset', icon: 'restart_alt', color: '#555555', subtitle: 'Wizard, factory settings' },
  ] },
].map(g => ({ ...g, title: tr(g.title), pages: g.pages.map(p => ({ ...p, title: tr(p.title), subtitle: tr(p.subtitle) })) })));

const q = ref<string | null>('');
const filteredGroups = computed(() => {
  const needle = (q.value ?? '').toLowerCase();
  return groups.value
    .map((g) => ({ ...g, pages: g.pages.filter((p) => p.title.toLowerCase().includes(needle)) }))
    .filter((g) => g.pages.length);
});

const page = ref('appearance');
// Per-project drop settings: created on first visit with the defaults.
const rootName = computed(() => ws.root?.split(/[\\/]/).pop() ?? '');
const drop = computed(() => {
  const r = ws.root!;
  return (s.dropFiles[r] ??= { ...DEFAULT_DROP });
});
const dropSubtitle = computed(() => {
  const c = (ws.root && s.dropFiles[ws.root]) || DEFAULT_DROP;
  return c.action === 'ask' ? `Ask · ${c.folder}/` : c.action === 'link' ? 'Link where it is' : `Copy into ${c.folder}/`;
});
// Opened from elsewhere on a given page (e.g. the drop menu).
const ui = useUiStore();
watch(() => props.modelValue, (open) => {
  if (open && ui.settingsPage) { page.value = ui.settingsPage; showPage.value = true; ui.settingsPage = null; }
});
const showPage = ref(false);
// Narrow windows show the list until a page is picked, so nothing is highlighted there.
const narrowList = computed(() => $q.screen.width < 760 && !showPage.value);
const cur = computed(() => groups.value.flatMap((g) => g.pages).find((p) => p.id === page.value));
function open(id: string) {
  page.value = id;
  showPage.value = true;
}
watch(() => props.modelValue, (v) => v && (showPage.value = false));
// If AI is switched off while its connections page is open, fall back to the AI page.
watch(() => s.aiEnabled, (on) => !on && page.value === 'projects' && (page.value = 'ai'));

function rerunWizard() {
  emit('update:modelValue', false);
  useUiStore().wizardOpen = true;
}

// Etesian QueryDialog: title = question, message = consequence, accept = verb.
function factoryReset() {
  $q.dialog({
    title: 'Reset to factory settings?',
    message: translateNotice('All preferences, assistants and project connections will be forgotten and the setup wizard will start.'),
    options: { type: 'checkbox', model: [], items: [{ label: 'Also delete all file history (deleted files become unrecoverable)', value: 'history' }] },
    cancel: true,
    ok: { label: 'Reset', color: 'negative' },
  }).onOk(async (opts: string[]) => {
    const chat = useChatStore();
    chat.stop();
    settings.resetToDefaults();
    chat.newChat();
    if (opts.includes('history')) await clearAll();
    page.value = 'appearance';
    emit('update:modelValue', false);
    useUiStore().wizardOpen = true;
  });
}

function confirm(title: string, message: string, fn: () => Promise<unknown>) {
  $q.dialog({ title, message, cancel: true, ok: { color: 'negative', label: 'Clear' } })
    .onOk(async () => {
      await fn();
      await refreshUsage();
      Notify.create({ type: 'positive', message: translateNotice('History cleared') });
    });
}

async function prune() {
  await pruneOlderThan(s.historyRetentionDays);
  await refreshUsage();
  Notify.create({ type: 'positive', message: translateNotice('Old versions removed') });
}
</script>

<style lang="scss">
.mm-settings {
  width: 1000px;
  max-width: 96vw !important;
  height: 600px;
  max-height: 92vh !important;
  overflow: hidden;
  border-radius: var(--hd-radius-card, 12px) !important;
  // Solid: the overlay surface is translucent, and a settings window must not show the document through it.
  background: #000 !important;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, .12), 0 20px 56px rgba(0, 0, 0, .5) !important;
  &__value { min-width: 56px; justify-content: center; font-variant-numeric: tabular-nums; }
}
.mm-sset {
  min-height: 0;
  display: grid;
  grid-template-columns: 300px 1fr;
  &__side {
    min-height: 0; overflow: auto;
    border-right: 1px solid var(--hd-c-divider);
    background: color-mix(in srgb, var(--hd-c-fg) 4%, var(--hd-c-bg));
    .mm-section { padding-top: 14px; }
  }
  &__page { min-height: 0; overflow: auto; padding: 0 24px 24px; .q-item { padding-left: 0; padding-right: 0; } }
  &__title { margin: 18px 0 4px; font: var(--hd-font-weight-light, 300) 28px/1.2 var(--hd-font-family-light, inherit); letter-spacing: 0; }
  &__back { display: none !important; margin-top: 10px; color: var(--hd-c-accent-text) !important; }
}
// Narrow: the list drills down, Back returns to it.
@media (max-width: 759px) {
  .mm-sset { grid-template-columns: 1fr; }
  .mm-sset__side { border: 0; background: none; }
  .mm-sset.is-page .mm-sset__side, .mm-sset:not(.is-page) .mm-sset__page { display: none; }
  .mm-sset__page { padding: 0 12px 16px; }
  .mm-sset__back { display: inline-flex !important; }
}
.mm-ring .q-circular-progress__track { stroke: var(--hd-c-divider); opacity: 1; }
</style>
