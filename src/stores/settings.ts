import { defaultStyle, type DocumentStyle } from '@/services/documentStyle';
import type { PaperSize } from '@/services/export';
import { defineStore } from 'pinia';
import { LocalStorage } from 'quasar';
import { computed, ref, watch } from 'vue';
import type { AgentProfile, AgentType } from '@/services/agents/types';
import { revokeMcpCredential } from '@/services/mcp-tools';

export type ViewMode = 'wysiwyg' | 'source' | 'split';
export type DarkMode = 'auto' | boolean;

/** Which agents a project's documents may be sent to. */
export interface ProjectAgentBinding {
  allowed: string[];
  defaultId: string;
}

/** Binding key for files opened outside of a project folder. */
export const LOOSE_FILES = '__loose__';

export interface Settings {
  onboarded: boolean;
  viewMode: ViewMode;
  /** where open documents show as tabs: in the window's title bar, or as a list in the sidebar */
  tabsAt: 'top' | 'side';
  /** the document view: a sheet of paper, or the full window width (like Word's Web Layout) */
  pageLayout: 'page' | 'full';
  paperSize: PaperSize;
  focusMinutes:number;focusWords:number;
  journalTemplate:string;
  journalFrequency:string;
  personas:{name:string;role:string}[];
  accent?:string;
  language: 'en' | 'el' | 'de';
  dark: DarkMode;
  fontSize: number;
  customStyle: boolean;
  documentStyle: DocumentStyle;
  outlinePinned: boolean;
  wordGoal: number;
  typewriter: boolean;
  /** master switch — AI is off until the user opts in */
  aiEnabled: boolean;
  backupRetention:Record<string,number>;
  incrementalCopies:boolean;
  backupFolders:Record<string,string>;
  backupEvery: number;
  automaticUpdates: boolean;
  checkUpdates: boolean;
  previewEdits: boolean;
  roles: Record<string,string>;
  instructions: Record<string,string>;
  readOnlyTools: boolean;
  suggestions: string[];
  enabledTypes: AgentType[];
  agents: AgentProfile[];
  projectAgents: Record<string, ProjectAgentBinding>;
  /** per project root: what dropping a non-Markdown file does, and where copies go */
  dropFiles: Record<string, DropConfig>;
  indexExclusions: string;
  historyRetentionDays: number;
  recentProjects: string[];
}

export interface DropConfig {
  /** ask each time, link to the file where it is, or copy it into `folder` and link the copy */
  action: 'ask' | 'link' | 'copy';
  /** relative to the project root */
  folder: string;
}
export const DEFAULT_DROP: DropConfig = { action: 'ask', folder: 'assets' };

export const defaultSuggestions = ['Summarise this document', 'Fix spelling and grammar', 'Suggest a better structure'];

/** Fresh defaults every time: arrays/objects must never be shared with live state. */
const defaults = (): Settings => ({
  onboarded: false,
  viewMode: 'wysiwyg',
  tabsAt: 'top',
  pageLayout: 'page',
  paperSize: 'A4',
  focusMinutes:25,focusWords:250,
  journalTemplate:'# {{date}}\n\n',journalFrequency:'Off',
  personas:[],
  language: 'en',
  dark: 'auto',
  fontSize: 15,
  customStyle: false,
  documentStyle: defaultStyle(),
  outlinePinned: false,
  wordGoal: 0,
  typewriter: false,
  aiEnabled: false,
  backupRetention:{},incrementalCopies:false,
  backupFolders:{},
  backupEvery: 0,
  automaticUpdates: false,
  checkUpdates: false,
  previewEdits:false, roles:{}, instructions:{},
  readOnlyTools: false,
  suggestions: [...defaultSuggestions],
  enabledTypes: [],
  agents: [],
  projectAgents: {},
  dropFiles: {},
  indexExclusions: '',
  historyRetentionDays: 90,
  recentProjects: [],
});

const KEY = 'mm.settings.v2';

export const useSettingsStore = defineStore('settings', () => {
  const s = ref<Settings>({ ...defaults(), ...(LocalStorage.getItem<Partial<Settings>>(KEY) ?? {}) });
  // Migrate existing keys into memory for this session. Never mutate live profiles when saving.
  function persist() {
    LocalStorage.set(KEY, {
      ...s.value,
      agents: s.value.agents.map((profile) => ({ ...profile, apiKey: '' })),
    });
  }
  if (s.value.agents.some((profile) => profile.apiKey)) persist();
  watch(s, persist, { deep: true });

  function addRecent(p: string) {
    s.value.recentProjects = [p, ...s.value.recentProjects.filter((x) => x !== p)].slice(0, 10);
  }

  /** Agents usable right now: AI on, type enabled, profile enabled. */
  const activeAgents = computed(() =>
    s.value.aiEnabled ? s.value.agents.filter((a) => a.enabled && s.value.enabledTypes.includes(a.type)) : [],
  );
  const agent = (id: string | null | undefined) => s.value.agents.find((a) => a.id === id);

  function upsertAgent(p: AgentProfile) {
    const i = s.value.agents.findIndex((a) => a.id === p.id);
    if (i >= 0) s.value.agents[i] = { ...p };
    else s.value.agents.push({ ...p });
  }

  function removeAgent(id: string) {
    revokeMcpCredential(id);
    s.value.agents = s.value.agents.filter((a) => a.id !== id);
    for (const [k, b] of Object.entries(s.value.projectAgents)) {
      b.allowed = b.allowed.filter((x) => x !== id);
      if (!b.allowed.length) delete s.value.projectAgents[k];
      else if (b.defaultId === id) b.defaultId = b.allowed[0]!;
    }
  }

  const binding = (project: string | null) => s.value.projectAgents[project ?? LOOSE_FILES];
  function setBinding(project: string | null, b: ProjectAgentBinding | null) {
    const k = project ?? LOOSE_FILES;
    if (b) s.value.projectAgents[k] = b;
    else delete s.value.projectAgents[k];
  }

  /** Factory reset: forget every preference, assistant and project connection (file history is separate). */
  function resetToDefaults() {
    for (const a of s.value.agents) revokeMcpCredential(a.id);
    // In place: components hold a reference to `settings.s`.
    Object.assign(s.value, defaults());
    persist();
  }

  return { s, resetToDefaults, addRecent, activeAgents, agent, upsertAgent, removeAgent, binding, setBinding };
});
