<template>
  <q-layout view="hHh LpR fFf" class="mm-layout">
    <q-header class="mm-header">
      <WindowBar
        :title="title"
        :actions="actions"
        :views="docs.docs.length ? views : undefined"
        :view="settings.s.viewMode"
        :tab-count="!ui.focusMode && tabsInTitle ? docs.docs.length : 0"
        @update:view="(v: string) => (settings.s.viewMode = v as ViewMode)"
      >
        <template #tabs><DocTabs /></template>
      </WindowBar>
    </q-header>

    <q-drawer v-if="hasContent && !ui.focusMode" v-model="ui.leftOpen" side="left" bordered :width="260" :breakpoint="drawerBreakpoint" class="mm-side">
      <FileTree v-if="ws.root" />
      <OpenEditors v-else />
    </q-drawer>

    <q-drawer v-if="!ui.focusMode && (aiOn || related || reviewOpen || readerOpen)" v-model="drawerOpen" side="right" bordered :width="Math.min(readerOpen ? 540 : 380, $q.screen.width)" :breakpoint="900" class="mm-side">
      <ReaderPanel v-if="readerOpen" @close="readerOpen = false" />
      <ReviewPanel v-else-if="reviewOpen" @close="reviewOpen = false" />
      <RelatedNotes v-else-if="related && parent" :key="parent" :parent="parent" @close="related = false" />
      <div v-if="aiOn" v-show="!related && !reviewOpen && !readerOpen" class="fit"><slot name="chat"><ChatPanel /></slot></div>
    </q-drawer>

    <!-- Narrow window: the phone pattern, actions in the N9 bottom toolbar. Wide: a quiet status line. -->
    <q-footer v-if="narrow" class="hd-dark">
      <WindowBottomBar :actions="actions" />
    </q-footer>
    <q-footer v-else-if="hasContent && !ui.focusMode" bordered class="mm-status">
      <q-toolbar style="min-height: 24px" class="text-caption q-px-sm q-gutter-x-md">
        <span v-if="ws.root" class="ellipsis"><q-icon name="folder" size="14px" /> {{ ws.root }}</span>
        <q-space />
        <template v-if="docs.active">
          <span>Ln {{ ui.cursor.line }}, Col {{ ui.cursor.col }}</span>
          <span>{{ words }}{{ settings.s.wordGoal ? ' / ' + settings.s.wordGoal : '' }} words</span>
          <span>Markdown</span>
        </template>
      </q-toolbar>
    </q-footer>

    <q-page-container>
      <router-view />
    </q-page-container>

    <EditorPopup v-model="outputOpen" target=".mm-winbar__actions" :label="$t('Command output')" @hide="output=undefined">
      <q-card v-if="output" class="column no-wrap" style="width:min(520px,94vw);max-height:75vh">
        <q-toolbar>
          <q-toolbar-title>{{output.command.label}}</q-toolbar-title>
          <q-btn dense flat round v-close-popup icon="close" :aria-label="$t('Close')" />
        </q-toolbar>
        <pre class="scroll q-pa-md" style="white-space:pre-wrap;overflow-wrap:anywhere">{{output.content}}</pre>
        <q-card-actions v-if="output.command.output!=='report'" align="right">
          <q-btn v-if="output.command.output==='export'" flat no-caps label="Download file" @click="download(output.command.id+'.'+(output.command.extension??'txt'),output.content)" />
          <q-btn v-else flat no-caps :label="output.command.output==='replace'?'Replace document':$t('Append to document')" @click="appendOutput" />
        </q-card-actions>
      </q-card>
    </EditorPopup>
    <OneDrive v-if="browserMode&&!androidMode" v-model="driveOpen" />
    <CaptureTools v-model="captureOpen"/>
    <Worksheet v-model="sheetOpen" />
    <PrivateWorkspace v-model="privateOpen" />
    <Extensions v-model="extensionsOpen" v-model:packs="packs" @removed="clearBindings" />
    <Commands ref="commands" v-model="palette" v-model:custom="custom" :actions="commandsList" :defaults="defaults" :mac="isMac" />
    <BookExport v-model="bookOpen" :name="docs.active?.name ?? ''" @export="options => exportDoc('epub', false, options)" />
    <Presentation v-model="slidesOpen" @export="exportDoc" />
    <Knowledge :view-command="workspaceViewer" @publish="publish" v-model="knowledgeOpen" @note="id => { noteId = id; notesOpen = true; }" />
    <NotesWorkspace v-model="notesOpen" :initial-id="noteId" :initial-offset="ui.linkedNote?.offset ?? 0" />
    <LibraryDialog v-model="ui.libraryOpen" />
    <HistoryDialog v-model="ui.historyOpen" />
    <TrashDialog v-model="ui.trashOpen" />
    <SettingsDialog v-model="ui.settingsOpen" />
    <QuickOpenDialog v-model="ui.quickOpen" />
    <SetupWizard v-model="ui.wizardOpen" />
    <ContextMenu />
    <!-- Files dragged in from the OS -->
    <div v-if="dragging" class="mm-dropzone" aria-hidden="true">
      <div class="mm-dropzone__card">
        <q-icon name="file_download" size="28px" />
        <span>{{ browserMode ? 'Import Markdown, text, DOCX, ODT or PPTX files' : 'Markdown opens in a tab · Office files open a preview · other files are linked' }}</span>
      </div>
    </div>
  </q-layout>
</template>

<script setup lang="ts">
import { tr } from '@/services/locale';
import { writingStats } from '@/services/writing';
import { pickOffice } from '@/composables/office';
import { db } from '@/services/db';
import { browserMode } from '@/boot/host';
import Extensions from '@/components/window/Extensions.vue';
import { createDraft, commandId, packKey, type InstalledPack, type CommandPack, type DraftCommand } from '@/services/extensions';
import ReaderPanel from '@/components/editor/ReaderPanel.vue';
import ReviewPanel from '@/components/editor/ReviewPanel.vue';
import RelatedNotes from '@/components/editor/RelatedNotes.vue';
import { ref, computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { useQuasar } from 'quasar';
import FileTree from '@/components/explorer/FileTree.vue';
import OpenEditors from '@/components/explorer/OpenEditors.vue';
import Commands from '@/components/window/Commands.vue';
import { LocalStorage } from 'quasar';
import { chord } from '@/services/commands';
import WindowBar from '@/components/window/WindowBar.vue';
import ContextMenu from '@/components/ContextMenu.vue';
import DocTabs from '@/components/editor/DocTabs.vue';
import { closeDoc } from '@/composables/closeDoc';
import { useFileDrop } from '@/composables/fileDrop';
import WindowBottomBar from '@/components/window/WindowBottomBar.vue';
import { NARROW_AT, type WinAction, type WinView } from '@/components/window/types';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import { printContent, type Publication } from '@/services/publication';
import BookExport from '@/components/editor/BookExport.vue';
import type { BookOptions } from '@/services/epub';
import Presentation from '@/components/editor/Presentation.vue';
import { slidePages, slidesFromMarkdown, starterDeck } from '@/services/slides';
import Knowledge from '@/components/explorer/Knowledge.vue';
import NotesWorkspace from '@/components/editor/NotesWorkspace.vue';
import LibraryDialog from '@/components/history/LibraryDialog.vue';
import { androidMode, download, libraryLabel, printDocument } from '@/services/browser';
import HistoryDialog from '@/components/history/HistoryDialog.vue';
import TrashDialog from '@/components/history/TrashDialog.vue';
import SettingsDialog from '@/components/settings/SettingsDialog.vue';
import QuickOpenDialog from '@/components/explorer/QuickOpenDialog.vue';
import SetupWizard from '@/components/settings/SetupWizard.vue';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { useSettingsStore, type ViewMode } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { host } from '@/boot/host';
import { PAPER, toHtml, toOdt, type PaperSize } from '@/services/export';
import type { MenuItem } from '@/stores/ui';

const $q = useQuasar();
const docs = useDocumentsStore();
const ws = useWorkspaceStore();
const settings = useSettingsStore();
const ui = useUiStore();
const { dragging } = useFileDrop();
const isMac = navigator.userAgent.includes('Mac');
// Nothing open: no files panel, no views — just the app.
const hasContent = computed(() => !!ws.root || docs.docs.length > 0);
// The window title names what is open: the project, else the file, else the app.
import {session} from '@/services/writingSession';
const remaining=ref('');
watch([session,()=>ui.focusMode,()=>docs.activeId],([current,focus,id],_,cleanup)=>{
  if(!current)return;
  if(!focus||current.id!==id){session.value=undefined;return;}
  function tick(){
    const seconds=Math.max(0,Math.ceil((current!.until-Date.now())/1000));
    const delta=words.value-current!.initial;
    remaining.value=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · '+delta+(current!.goal?' / '+current!.goal:'')+' words';
    if(!seconds||(current!.goal&&delta>=current!.goal)){
      $q.notify({message:'Session complete · '+delta+' words',timeout:6000});session.value=undefined;
    }
  }
  const timer=window.setInterval(tick,1000);cleanup(()=>clearInterval(timer));
  tick();
});
const title = computed(() => session.value?remaining.value:ws.root?.split(/[\\/]/).pop() || docs.active?.name || 'Melani');
const drawerBreakpoint = 600;
// On phones the drawer overlays both the editor and its bottom actions.
watch([() => $q.screen.width <= drawerBreakpoint, () => docs.activeId, () => ws.root], ([overlay]) => {
  if (overlay) ui.leftOpen = false;
}, { immediate: true });
const narrow = computed(() => $q.screen.width < NARROW_AT);
// Tabs sit in the title bar unless the user moved them to the sidebar; narrow windows never show tabs.
const tabsInTitle = computed(() => settings.s.tabsAt === 'top' && !narrow.value && docs.docs.length > 0);

// The app's views: the title opens their menu; an icon beside the name shows the current one.
const views = computed<WinView[]>(() => [
  { value: 'wysiwyg', label: 'Document', icon: 'article' },
  { value: 'split', label: 'Side by side', icon: 'vertical_split' },
  { value: 'source', label: 'Source', icon: 'code' },
].map(v => ({ ...v, label: tr(v.label) })));

const parent = computed(() => docs.active?.path && /\.md$/i.test(docs.active.path) ? docs.active.path : null);
const readerOpen = ref(false);
const reviewOpen = ref(false);
watch(() => docs.activeId, id => { if (!id) reviewOpen.value = false; });
const related = ref(false);
const knowledgeOpen = ref(false);
const noteId = ref('');
const notesOpen = ref(false);
watch(() => ui.linkedNote, target => {
  if (target) { noteId.value = target.id; notesOpen.value = true; }
});
watch(notesOpen, open => {
  if (!open) { noteId.value = ''; ui.linkedNote = undefined; ui.wikiRevision++; }
});
const slidesOpen = ref(false);
function present() {
  if (!docs.active) {
    docs.newUntitled();
    docs.update(docs.activeId!, starterDeck);
  }
  slidesOpen.value = true;
}
watch(parent, p => { if (!p) related.value = false; });
watch(() => ui.rightOpen, open => { if (open) readerOpen.value = related.value = reviewOpen.value = false; });
const drawerOpen = computed({
  get: () => readerOpen.value || reviewOpen.value || related.value || ui.rightOpen,
  set: open => {
    if (readerOpen.value) readerOpen.value = open;
    else if (reviewOpen.value) reviewOpen.value = open;
    else if (related.value) related.value = open;
    else ui.rightOpen = open;
  },
});

function toggleRelated() {
  readerOpen.value = false;
  reviewOpen.value = false;
  ui.rightOpen = false;
  related.value = !related.value;
}

// Every app action, once, most important first. The window bar shows as many as fit; the rest fold into ⋯.
watch(() => docs.active, d => { if (!d) ui.focusMode = ui.writingOpen = false; });
const rawActions = computed<WinAction[]>(() => ui.focusMode ? [
  { id: 'exit-focus', icon: 'close_fullscreen', label: 'Exit focus mode', run: () => (ui.focusMode = false) },
  { id: 'save', icon: 'save', label: 'Save', run: () => docs.save() },
] : [
  ...(hasContent.value ? [{ id: 'files', icon: 'menu', label: ui.leftOpen ? 'Hide files' : 'Show files', active: ui.leftOpen, run: () => (ui.leftOpen = !ui.leftOpen) }] : []),
  ...(aiOn.value ? [{ id: 'assistant', icon: 'auto_awesome', label: 'Assistant', active: ui.rightOpen, run: () => (ui.rightOpen = !ui.rightOpen) }] : []),
  ...(docs.active ? [{ id: 'save', icon: 'save', label: browserMode && !androidMode ? 'Save in browser' : 'Save', shortcut: '⌘S', run: () => docs.save() }] : []),
  ...(browserMode && docs.active ? [{ id: 'download', icon: 'download', label: 'Download Markdown', run: () => docs.active && download(docs.active.name, docs.active.content) }] : []),
  ...(androidMode&&docs.docs.length>1?[-1,1].map(delta=>({
    id:delta===1?'next-document':'previous-document',icon:delta===1?'navigate_next':'navigate_before',
    label:delta===1?'Next document':'Previous document',
    run:()=>{const all=docs.docs;docs.activeId=all[(all.findIndex(d=>d.id===docs.activeId)+delta+all.length)%all.length]!.id;}
  })):[]),
  ...(androidMode&&docs.active?[{id:'hide-keyboard',icon:'keyboard_hide',label:'Hide keyboard',run:()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();}}]:[]),
  { id: 'new', icon: 'add', label: 'New file', ...(browserMode ? {} : { shortcut: '⌘N' }), run: () => docs.newUntitled() },
  { id: 'open', icon: 'description', label: browserMode ? 'Import file…' : 'Open file…', shortcut: '⌘O', run: openFile },
  ...(browserMode ? [] : [{ id: 'office', icon: 'file_open', label: 'Import Office file…', run: pickOffice }]),
  { id: 'library', icon: browserMode ? 'library_books' : 'restore', label: browserMode ? libraryLabel : 'Recover drafts', run: () => (ui.libraryOpen = true) },
  { id: 'notes', icon: 'sticky_note_2', label: 'Notes', run: () => (notesOpen.value = true) },
  ...(browserMode ? [] : [{ id: 'folder', icon: 'folder_open', label: 'Open folder…', shortcut: '⇧⌘O', run: () => ws.openFolder() }]),
  ...(docs.active ? [
    { id: 'page', icon: 'aspect_ratio', label: 'Page layout', run: (e?: MouseEvent) => e && ui.showContextMenu(e, pageMenu()) },
    { id: 'export', icon: 'ios_share', label: 'Export…', shortcut: '⇧⌘E', run: (e?: MouseEvent) => e && ui.showContextMenu(e, exportMenu()) },
  ] : []),
  ...(parent.value ? [{ id: 'related', icon: 'note_alt', label: 'Related notes', active: related.value, run: toggleRelated }] : []),
  ...(docs.active?.path ? [{ id: 'history', icon: 'history', label: 'File history', run: () => (ui.historyOpen = true) }] : []),
  ...(docs.active ? [{ id: 'writing', icon: 'edit_note', label: 'Writing tools', run: () => (ui.writingOpen = true) }] : []),
  { id: 'workspace', icon: 'hub', label: 'Workspace', run: () => (knowledgeOpen.value = true) },
  { id: 'presentation', icon: 'slideshow', label: docs.active ? 'Presentation' : 'New presentation', run: present },
  ...(browserMode ? [] : [{ id: 'trash', icon: 'restore_from_trash', label: 'Recover deleted files', run: () => (ui.trashOpen = true) }]),
  ...(docs.active ? [{ id: 'review', icon: 'rate_review', label: 'Review', active: reviewOpen.value,
    run: () => { readerOpen.value = related.value = ui.rightOpen = false; reviewOpen.value = !reviewOpen.value; } }] : []),
  { id: 'reader', icon: 'document_scanner', label: 'PDF and scan reader', active: readerOpen.value,
    run: () => { related.value = reviewOpen.value = ui.rightOpen = false; readerOpen.value = !readerOpen.value; } },
  { id: 'commands', icon: 'keyboard', label: 'Command palette', shortcut: '⇧⌘P', run: () => (palette.value = true) },
  { id: 'theme', icon: $q.dark.isActive ? 'light_mode' : 'dark_mode', label: $q.dark.isActive ? 'Light theme' : 'Dark theme', run: toggleDark },
  { id: 'settings', icon: 'settings', label: 'Settings', shortcut: '⌘,', run: () => (ui.settingsOpen = true) },
]);
const commands = ref<InstanceType<typeof Commands>>();
const palette = ref(false);
const custom = ref(LocalStorage.getItem<Record<string,string>>('melani.shortcuts') ?? {});
const defaults: Record<string,string> = { save: '⌘S', open: '⌘O', export: '⇧⌘E', settings: '⌘,', bold: '⌘B', italic: '⌘I', annotation: '⇧⌘M' };
if (!browserMode) Object.assign(defaults, { folder: '⇧⌘O', new: '⌘N', close: '⌘W', quick: '⌘P' });
const actions = computed(() => configuredActions.value.map(a => ({ ...a, label: tr(a.label) })));
const configuredActions = computed(() => rawActions.value.map(a => custom.value[a.id] ? { ...a, shortcut: custom.value[a.id]! } : a));
import OneDrive from '@/components/editor/OneDrive.vue';
const driveOpen=ref(false);
import CaptureTools from '@/components/editor/CaptureTools.vue';
const captureOpen=ref(false);
import Worksheet from '@/components/editor/Worksheet.vue';
const sheetOpen=ref(false);
import PrivateWorkspace from "@/components/editor/PrivateWorkspace.vue";
const privateOpen = ref(false);
const extensionsOpen = ref(false);
const packs = ref<InstalledPack[]>(LocalStorage.getItem<InstalledPack[]>(packKey) ?? []);
function clearBindings(pack:CommandPack) {
  const next = {...custom.value};
  for (const command of pack.commands) delete next[commandId(pack, command)];
  LocalStorage.set('melani.shortcuts',next);
  custom.value = next;
}
import {canRun,runTransforms} from '@/services/extensions';
import EditorPopup from '@/components/editor/EditorPopup.vue';
const workspaceViewer=ref<DraftCommand>();
watch(knowledgeOpen,v=>{if(!v)workspaceViewer.value=undefined;});
const outputOpen=ref(false);
const output=ref<{command:DraftCommand;content:string;id:string|null;before:string}>();
async function appendOutput(){
  const item=output.value;
  const check=()=>{
    if(!item||(item.command.output!=='append'&&item.command.output!=='replace')||!item.id||item.id!==docs.activeId||docs.active?.content!==item.before||
       !packs.value.some(pack=>canRun(pack,item.command)))throw Error('Document or permission changed. Run the command again.');
  };
  try{
    check();
    await docs.replaceContent(item!.id!,item!.command.output==='replace'?item!.content:item!.before+'\n\n'+item!.content,'user','Extension edit',check);
    outputOpen.value=false;
  }catch(e){$q.notify({message:String(e),type:'warning'});}
}
async function runExtension(command:DraftCommand) {
  try {
    const allowed=()=>packs.value.some(item=>canRun(item,command));
    if(!allowed())throw Error('Approve the required permissions in Manage extensions.');
    const id=docs.activeId,before=docs.active?.content??'';
    if(command.output==='workspace'){workspaceViewer.value=command;knowledgeOpen.value=true;return;}
    if((command.output==='append'||command.output==='replace')&&!id)throw Error('Open a document first.');
    let source:{name:string;content:string}|undefined=docs.active??undefined;
    if(command.input){
      const picker=document.createElement('input');picker.type='file';picker.accept='.txt,.md,.json,.csv';
      const file=await new Promise<File|undefined>(resolve=>{
        picker.onchange=()=>resolve(picker.files?.[0]);picker.oncancel=()=>resolve(undefined);picker.click();
      });
      if(!file||!allowed())return;
      if(file.size>2000000)throw Error('Choose a text file under 2 MB.');
      source={name:file.name,content:await file.text()};
    }
    let content = createDraft(command,source,command.input?'':ui.activeEditor?.getSelection()?.text ?? '');
    if(command.steps?.length || command.wasm) content=await runTransforms(content,command.steps??[],command.wasm);
    if(!allowed())return;
    if(command.output && command.output!=='draft'){
      output.value={command,id,before,content};outputOpen.value=true;return;
    }
    docs.newUntitled();
    docs.update(docs.activeId!,content);
  } catch(e) { $q.notify({type:'warning',message:String(e)}); }
}
const commandsList = computed(() => commandItems.value.map(a => ({ ...a, label: tr(a.label) })));
const commandItems = computed<WinAction[]>(() => [
  ...actions.value,
  ...(browserMode&&!androidMode?[{id:'onedrive',label:'Import from OneDrive',icon:'cloud_download',run:()=>driveOpen.value=true}]:[]),
  { id:'capture',label:'Capture and share',icon:'mic',run:()=>captureOpen.value=true },
  { id:'worksheet',label:'Worksheet',icon:'table_chart',run:()=>sheetOpen.value=true },
  { id:"private-workspace", label:"Encrypted workspace", icon:"lock", run:() => privateOpen.value = true },
  { id:'extensions', label:'Manage extensions', icon:'extension', run:() => extensionsOpen.value = true },
  ...packs.value.filter(p => p.enabled).flatMap(({pack}) => pack.commands.map(command => ({
    id:commandId(pack,command),label:pack.name+' · '+command.label,icon:'extension',run:() => runExtension(command),
  }))),
  ...(!browserMode ? [{ id: 'quick', label: 'Go to file', icon: 'find_in_page', run: () => ui.quickOpen = true }] : []),
  ...(docs.active ? [
    { id: 'close', label: 'Close document', icon: 'close', run: () => docs.activeId && closeDoc(docs.activeId) },
    ...(['bold','italic','strike','code','quote','bulletList','orderedList','table','undo','redo'] as const).map((id,i) => ({
      id, label: ['Bold','Italic','Strikethrough','Inline code','Quote','Bullet list','Numbered list','Insert table','Undo','Redo'][i]!,
      icon: ['format_bold','format_italic','strikethrough_s','code','format_quote','format_list_bulleted','format_list_numbered','table_chart','undo','redo'][i]!,
      run: () => ui.activeEditor?.exec(id),
    })),
  ] : []),
]);
const aiOn = computed(() => settings.s.aiEnabled);

// Page layout (like Word's Print / Web Layout and paper size). Checked items carry a check mark.
const mark = (on: boolean) => (on ? 'check' : undefined);
function pageMenu(): MenuItem[] {
  const s = settings.s;
  return [
    { id: 'page', label: 'Page', icon: mark(s.pageLayout === 'page'), run: () => (s.pageLayout = 'page') },
    { id: 'full', label: 'Full width', icon: mark(s.pageLayout === 'full'), run: () => (s.pageLayout = 'full') },
    ...(Object.keys(PAPER) as PaperSize[]).map((k, i) => ({
      id: k, label: PAPER[k].label, icon: mark(s.paperSize === k), divider: i === 0, run: () => { s.paperSize = k; s.pageLayout = 'page'; },
    })),
  ];
}
const bookOpen = ref(false);
function exportMenu(): MenuItem[] {
  return [
    { id: 'pdf', label: browserMode ? 'Print / Save as PDF…' : 'PDF document (.pdf)',
      icon: 'picture_as_pdf', run: () => exportDoc('pdf') },
    { id: 'docx', label: 'Word document (.docx)', icon: 'description', run: () => exportDoc('docx') },
    { id: 'odt', label: 'OpenDocument Text (.odt)', icon: 'article', run: () => exportDoc('odt') },
    { id: 'epub', label: 'EPUB book (.epub)…', icon: 'menu_book', run: () => { bookOpen.value = true; } },
    { id: 'pptx', label: 'PowerPoint (.pptx)', icon: 'slideshow', run: () => exportDoc('pptx') },
    { id: 'html', label: 'Web page (.html)', icon: 'language', run: () => exportDoc('html') },
  ];
}
function publish(project: Publication) {
  const { book, format, cover } = project;
  return exportDoc(format, false, { ...book, showContents: true, ...(cover ? { cover } : {}) }, project);
}
async function exportDoc(kind: 'pdf' | 'docx' | 'odt' | 'html' | 'pptx' | 'slidesPdf' | 'epub', includeNotes = false, book?: BookOptions, project?: Publication) {
  const d = project ? { path: null, name: project.book.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') + '.md',
    content: kind === 'epub' ? project.content : printContent(project.book, project.content) } : docs.active;
  if (!d) return;
  const base = d.name.replace(/\.(md|markdown|mdx|txt)$/i, '');
  const dir = d.path ? d.path.slice(0, d.path.length - d.name.length) : ws.root ? ws.root + '/' : '';
  const ext = kind === 'slidesPdf' ? 'pdf' : kind;
  const NAMES = { epub: 'EPUB book', pptx: 'PowerPoint', docx: 'Word document', pdf: 'PDF document', odt: 'OpenDocument Text', html: 'Web page' };
  let content = d.content;
  const paperSize = project?.book.paper ?? settings.s.paperSize;
  const pageLayout = settings.s.pageLayout;
  const style = project?.book.style ?? (settings.s.customStyle ? { ...settings.s.documentStyle } : undefined);
  try {
    if(content.includes('![[')&&kind!=='slidesPdf'&&kind!=='pptx'){
      const root=ws.root;
      const {workspacePages}=await import('@/composables/wiki');
      const {indexEntry}=await import('@/services/knowledge');
      const {expandEmbeds}=await import('@/services/embeds');
      const {pages,partial}=await workspacePages(()=>root!==ws.root);
      if(root!==ws.root)return;
      const result=expandEmbeds(indexEntry({id:'id' in d?d.id:'compiled',name:d.name,content}),pages);
      if(result.included.length||result.issues.length){
        const choice=await new Promise<string>(resolve=>$q.dialog({
          title:'Embedded documents',
          message:['Include text from these sources? Check notes before publishing.',result.included.join(', '),
          partial?'Some sources could not be indexed.':'',result.issues.length?'References kept · '+result.issues.join(', '):''].filter(Boolean).join(' '),
          ok:'Include text',cancel:'Keep references'
        }).onOk(()=>resolve('include')).onCancel(()=>resolve('keep')).onDismiss(()=>resolve('stop')));
        if(choice==='stop')return;
        if(choice==='include')content=result.content;
      }
    }
    if(/{{(?:var|block):/.test(content)){
      const {publishBlocks}=await import('@/services/studio');
      const materials=await (await import('@/services/db')).db.materials.where('scope').equals(browserMode?'library':'project:'+(ws.root??'')).toArray();
      content=publishBlocks(content,materials);
    }
    if (kind !== 'slidesPdf' && kind !== 'pptx' && /[$]|(?:```|~~~) *(?:mermaid|latex|math)/i.test(content)) {
      const rendered = await (await import('@/services/publishVisuals')).publishVisuals(content);
      content = rendered.content;
      if (rendered.skipped) $q.notify({type:'warning',message:'Source kept for '+rendered.skipped+' previews that could not be rendered.'});
    }
    const render = () => kind === 'slidesPdf' ? slidePages(slidesFromMarkdown(content))
      : toHtml(content, base, paperSize, pageLayout === 'full', style);
    if (browserMode && ext === 'pdf') {
      printDocument(render(), base, kind === 'slidesPdf');
      return;
    }
    const out = await host.call('dialog:saveAs', { defaultPath: `${dir}${base}${kind === 'slidesPdf' ? '-slides' : ''}.${ext}`, filters: [{ name: NAMES[ext], extensions: [ext] }] });
    if (!out) return;
    if (project && !out.toLowerCase().endsWith('.' + ext)) throw new Error('Choose a separate output file with the requested extension.');
    if (out === d.path || docs.get(out)) throw new Error('Choose a separate file to keep the open document intact.');
    if (!browserMode && d.path) {
      const source = (await db.files.where('path').equals(d.path).first())?.importedFrom;
      const normal = (p: string) => p.replace(/\\/g, '/').normalize().toLowerCase();
      if (source && normal(source) === normal(out)) throw new Error('Choose a new filename to keep the imported original intact.');
    }
    const baseDir = dir ? { baseDir: dir.replace(/[\\/]$/, '') } : {};
    if (kind === 'epub') {
      const data = await (await import('@/services/epub')).toEpub(content, book!);
      await host.call('fs:writeBytes', { path: out, data });
    } else if (kind === 'pptx') {
      const { toPowerPoint } = await import('@/services/powerpoint');
      const data = await toPowerPoint(slidesFromMarkdown(content), base, includeNotes);
      await host.call('fs:writeBytes', { path: out, data });
    } else if (kind === 'docx' || kind === 'odt') {
      const data = kind === 'docx'
        ? await (await import('@/services/word')).toDocx(content, base, paperSize, style)
        : await toOdt(content, paperSize, style);
      await host.call('fs:writeBytes', { path: out, data });
    } else if (ext === 'pdf') await host.call('export:pdf', { html: render(), path: out, ...baseDir });
    else await host.call('fs:writeFile', { path: out, content: toHtml(content, base, paperSize, pageLayout === 'full', style) });
    if (!androidMode) $q.notify({ message: `Exported ${out.split(/[\\/]/).pop()}`, type: 'positive' });
  } catch (err) {
    $q.notify({ message: `Export failed: ${String(err)}`, type: 'negative' });
  }
}
if (!settings.s.onboarded) ui.wizardOpen = true;

import {accent,localFont} from '@/services/appearance';
watch(()=>settings.s.accent,v=>accent(v??'documents'),{immediate:true});
void localFont().catch(()=>{});
watch(() => settings.s.dark, (d) => $q.dark.set(d), { immediate: true });
function toggleDark() {
  settings.s.dark = !$q.dark.isActive;
}

const words = ref(0);
watch(() => docs.active?.content, (content, _, cleanup) => {
  const timer = setTimeout(() => { words.value = writingStats(content ?? '').words; }, 350);
  cleanup(() => clearTimeout(timer));
}, { immediate: true });

async function openFile() {
  const p = await host.call('dialog:openFile');
  if (p) await docs.open(p);
}

function onKey(e: KeyboardEvent) {
  if (privateOpen.value) return;
  if (e.key === 'Escape' && ui.focusMode && !document.querySelector('.q-dialog--modal, .q-menu')) ui.focusMode = false;
  if (palette.value) { commands.value?.capture(e); return; }
  const key = chord(e, isMac);
  if (!e.isComposing && !document.querySelector('.q-dialog--modal, .q-menu')) {
    if (e.key === 'F1' || key === '⇧⌘P') {
      e.preventDefault();
      palette.value = true;
      return;
    }
    if (key) {
      const target = commandsList.value.find(a => custom.value[a.id] === key);
      if (target) {
        e.preventDefault();
        e.stopPropagation();
        target.run(new MouseEvent('click', { clientX: innerWidth - 160, clientY: 48 }));
        return;
      }
      if (Object.keys(custom.value).some(id => defaults[id] === key)) {
        e.preventDefault(); e.stopPropagation(); return;
      }
    }
  }
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (!mod) return;
  const k = e.key.toLowerCase();
  const handled = (fn: () => unknown) => {
    e.preventDefault();
    void fn();
  };
  if (slidesOpen.value) {
    if (k === 's') return handled(() => docs.save());
    return;
  }
  if (notesOpen.value) {
    if (k === 's') e.preventDefault();
    return;
  }
  if (k === 'e' && e.shiftKey && docs.active)
    return handled(() => ui.showContextMenu(new MouseEvent('contextmenu', { clientX: window.innerWidth - 300, clientY: 48 }), exportMenu()));
  if (k === 's') {
    const note = (e.target as HTMLElement)?.closest?.('[data-note-path]');
    return handled(() => docs.save(note?.getAttribute('data-note-path') ?? undefined));
  }
  if (!browserMode && k === 'o' && e.shiftKey) return handled(() => ws.openFolder());
  if (k === 'o') return handled(openFile);
  if (!browserMode && k === 'n') return handled(() => docs.newUntitled());
  if (!browserMode && k === 'p') return handled(() => (ui.quickOpen = true));
  if (k === ',') return handled(() => (ui.settingsOpen = true));
  if (k === 'm' && e.shiftKey && aiOn.value) return handled(() => ui.addNote());
  if (k === 'b' && !e.shiftKey) return handled(() => ui.activeEditor?.exec('bold'));
  if (k === 'i' && !e.shiftKey) return handled(() => ui.activeEditor?.exec('italic'));
  if (!browserMode && k === 'w') return handled(() => docs.activeId && closeDoc(docs.activeId));
}

onMounted(async () => {
  if (browserMode) return;
  if (settings.s.automaticUpdates === true) {
    try {
      if (await host.call('app:updates', { start: true })) return;
    } catch { /* Fall back to optional notification checks when offline. */ }
  }
  if (!settings.s.checkUpdates) return;
  try {
    const {stableRelease, version} = await import('@/services/releases');
    const tag = await stableRelease(version);
    if (tag && settings.s.checkUpdates) $q.notify({message:'Melani '+tag+' is available. See Settings → Setup & reset.',timeout:9000});
  } catch { /* A failed background check must not interrupt offline writing. */ }
});
const pendingQuick=ref(false);
const widgetWindow=window as Window & {melaniQuickPending?:boolean};
function quickNote(){
 widgetWindow.melaniQuickPending=false;
 if(ui.wizardOpen){pendingQuick.value=true;return}
 if(notesOpen.value)return;
 pendingQuick.value=false;noteId.value='';notesOpen.value=true;
}
watch(()=>ui.wizardOpen,open=>{if(!open&&pendingQuick.value)quickNote()});
onMounted(()=>{
  window.addEventListener('melani-quick-note',quickNote);
  if(widgetWindow.melaniQuickPending)quickNote();
});
onBeforeUnmount(()=>window.removeEventListener('melani-quick-note',quickNote));
onMounted(() => window.addEventListener('keydown', onKey, true));
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true));
</script>

<style lang="scss">
.mm-header { background: none; border: 0; box-shadow: none; }
.mm-side { background: var(--hd-c-surface-raised); }
.mm-status {
  // A quiet status line on the page background, not the N9 bottom toolbar gradient.
  background: var(--hd-c-bg) !important;
  background-image: none !important;
  // Etesian scopes footers as chrome (dark scheme); this is a page-coloured status line, so use the page palette.
  color: var(--hd-color-palette-secondary-foreground, #505050) !important;
  body.body--dark & { color: var(--hd-color-palette-inverted-secondary-foreground, #C8C8C8) !important; }
}
</style>
