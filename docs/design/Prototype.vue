<script setup>
import DOMPurify from 'dompurify'
import { ref, computed, onMounted, nextTick, watch } from 'vue'
import {
  HdButton,
  HdIcon,
  HdToolIcon,
  HdToolBar,
  HdListItem,
  HdTextField,
  HdCheckBox,
} from '@etesian-design/vue'
import { flows } from './flows'
import logo from '../../public/melani.svg'
const shots = Object.keys(import.meta.glob('./current/*.jpg')).map((s) =>
  s.slice(2),
)
const flow = ref('write'),
  device = ref(false),
  width = ref(0),
  frame = ref(),
  current = ref(false),
  dark = ref(false)
const phone = computed(() => width.value < 600)
const returnPane = ref('')
const actions = {
  workspace: ['Workspace', 'folder'],
  save: ['Save', 'save'],
  view: ['View', 'split'],
  layout: ['Page layout', 'grid'],
  export: ['Export', 'share'],
  related: ['Related notes', 'attach'],
  notes: ['Quick note', 'edit'],
  tasks: ['Tasks', 'check'],
  history: ['History', 'clock'],
  slides: ['Presentation', 'play'],
  library: ['Library', 'bag'],
  settings: ['Settings', 'settings'],
  focus: ['Focus', 'fullscreen'],
  more: ['More', 'more'],
}
const visible = computed(() =>
  Object.keys(actions).slice(
    0,
    Math.min(
      11,
      Math.max(
        1,
        Math.floor((width.value - 502 - (width.value >= 1140 ? 212 : 0)) / 44),
      ),
    ),
  ),
)
const papers = {
  A4: [794, 1123],
  Letter: [816, 1056],
  Legal: [816, 1344],
  A5: [559, 794],
  'Full width': [0, 0],
}
const layout = ref('A4'),
  view = ref('Write'),
  focus = ref(false)
const paper = computed(() => ({
  width: papers[layout.value][0] + 'px',
  minHeight: papers[layout.value][1] + 'px',
}))
const panel = ref(''),
  menu = ref(''),
  pos = ref({}),
  popup = ref(),
  opener = ref(),
  status = ref(''),
  editor = ref()
const note = ref(''),
  copy = ref(''),
  query = ref(''),
  privacy = ref(false),
  revision = ref('Yesterday'),
  done = ref([])
const tasks = [
  'Check station readings',
  'Call the harbour master',
  'Mark the western route',
]
const docs = ref(['Cape Sounion.md', 'Harbour log.md', 'Stations.md'])
const drafts = ref([]),
  tab = ref(0),
  slide = ref(0)
const slides = ['Cape Sounion', 'Wind readings', 'Harbour log']
const tools = {
  undo: 'undo',
  redo: 'redo',
  bold: 'bold',
  italic: 'italic',
  underline: 'underline',
  strike: 'strikeThrough',
  'list-ul': 'insertUnorderedList',
  'list-ol': 'insertOrderedList',
  quote: 'formatBlock',
}
const source = computed(() => {
  const el = document.createElement('div')
  el.innerHTML = drafts.value[tab.value] || ''
  return Array.from(
    el.childNodes,
    (n) =>
      (({ H1: '# ', H2: '## ', H3: '### ', BLOCKQUOTE: '> ' })[n.nodeName] ||
        '') + n.textContent,
  ).join('\n\n')
})
const menus = {
  layout: 'Page layout',
  view: 'View',
  more: 'Commands',
  export: 'Export document',
  style: 'Paragraph style',
  attach: 'Attach independent copy',
  pptx: 'Export PowerPoint',
  backup: 'Back up library',
  restore: 'Restore library',
  revision: 'Restore as draft',
  tabs: 'Documents',
}
function reset() {
  returnPane.value = ''
  docs.value.length = 3
  current.value = false
  focus.value = false
  menu.value = ''
  status.value = ''
  query.value = ''
  panel.value =
    flow.value === 'write' ? (phone.value ? '' : 'related') : flow.value
  layout.value = 'A4'
  view.value = 'Write'
  slide.value = tab.value = 0
  revision.value = 'Yesterday'
  done.value = [true, false, false]
  copy.value = ''
  note.value =
    'Compare the harbour log with the July readings. Ask Eleni about the afternoon swell.'
  drafts.value = [
    '<h1>The wind at Cape Sounion</h1><p>At first light the fishing boats are already out. Above the harbour, the flags point south.</p><h2>Morning readings</h2><p>The first reading came from the western station. By noon the wind had shifted and the water inside the breakwater was almost still.</p><blockquote>Compare the harbour log with the July readings.</blockquote><h2>Next visit</h2><p>Check station readings, call the harbour master and mark the western route.</p>',
    '<h1>Harbour log</h1><p>Two boats returned by noon. The swell eased after lunch.</p>',
    '<h1>Stations</h1><p>West · Harbour · Ridge</p>',
  ]
}
onMounted(() => {
  width.value = frame.value.clientWidth
  reset()
  new ResizeObserver(() => {
    width.value = frame.value.clientWidth
    menu.value = ''
  }).observe(frame.value)
})
watch(
  dark,
  (v) => (document.documentElement.dataset.hdMode = v ? 'dark' : 'hybrid'),
  { immediate: true },
)
function dismiss() {
  if (menu.value) {
    menu.value = ''
    opener.value?.focus()
  } else if (focus.value) focus.value = false
  else {
    panel.value = returnPane.value
    returnPane.value = ''
  }
}
function run(key, event) {
  status.value = ''
  if (key in menus) {
    if (!menu.value) opener.value = event?.currentTarget || frame.value
    const rect = opener.value.getBoundingClientRect(),
      box = frame.value.getBoundingClientRect()
    const pane = opener.value.closest('aside')
    const w = Math.min(300, pane?.clientWidth || 300)
    const left = pane
      ? width.value - w
      : Math.max(0, Math.min(width.value - w, rect.right - box.left - w))
    pos.value = { left: left + 'px', width: w + 'px' }
    if (rect.bottom - box.top > box.height * 0.55)
      pos.value.bottom = box.bottom - rect.top + 'px'
    else pos.value.top = rect.bottom - box.top + 'px'
    privacy.value = false
    menu.value = key
    nextTick(() =>
      popup.value?.querySelector('button,input,[tabindex]')?.focus(),
    )
    return
  }
  menu.value = ''
  if (key === 'save') status.value = 'Saved in this preview only'
  else if (key === 'focus') {
    focus.value = !focus.value
    panel.value = ''
  } else {
    returnPane.value = ''
    panel.value = panel.value === key ? '' : key
  }
}
function select(i) {
  returnPane.value = panel.value
  tab.value = i
  panel.value = menu.value = ''
  focus.value = false
}
function finish(message) {
  dismiss()
  status.value = message
}
function format(icon, arg) {
  editor.value?.focus()
  document.execCommand(tools[icon], false, arg || 'blockquote')
  menu.value = ''
}
</script>
<template>
  <div class="review hd-root" @keydown.esc="dismiss">
    <nav>
      <select aria-label="Review flow" v-model="flow" @change="reset">
        <option v-for="(f, k) in flows" :value="k">{{ f[0] }}</option>
        <option value="gallery">Gallery</option>
      </select>
      <HdButton size="small" @click="device = !device">{{
        device ? 'Desktop' : 'Phone'
      }}</HdButton>
      <HdButton size="small" @click="current = !current">{{
        current ? 'Proposal' : 'Current'
      }}</HdButton>
      <HdButton size="small" @click="dark = !dark">{{
        dark ? 'Hybrid' : 'Dark'
      }}</HdButton>
      <HdButton size="small" @click="reset">Reset flow</HdButton>
    </nav>
    <div
      class="frame"
      ref="frame"
      :class="{ device, phone }"
      @pointerdown="menu && !popup?.contains($event.target) && dismiss()"
    >
      <div v-if="flow === 'gallery'" class="gallery">
        <a v-for="src in shots" :href="src"
          ><img loading="lazy" :src="src" />{{ src.slice(8) }}</a
        >
      </div>
      <img
        v-else-if="current"
        class="capture"
        :src="'current/' + flows[flow][phone ? 2 : 1] + '.jpg'"
      />
      <template v-else>
        <header class="chrome">
          <HdToolIcon
            v-if="returnPane && !panel"
            icon="back"
            label="Back to results"
            @click="dismiss"
          />
          <img v-else :src="logo" width="30" alt="Melani" />
          <h2 class="window-title">
            <button
              type="button"
              :title="docs[tab]"
              :aria-expanded="menu === 'tabs'"
              @click="run('tabs', $event)"
            >
              <span>{{ docs[tab] }}</span>
              <HdIcon name="chevron-down" :size="16" aria-hidden="true" />
            </button>
          </h2>
          <button
            v-if="width >= 1140 && !focus"
            type="button"
            class="window-title secondary-title"
            @click="select(tab === 0 ? 1 : 0)"
          >
            <span>{{ docs[tab === 0 ? 1 : 0] }}</span>
          </button>
          <template v-if="!phone && !focus">
            <HdToolIcon
              icon="add"
              label="New document"
              @click="
                docs.push('Draft ' + docs.length + '.md');
                drafts.push('<p>New draft</p>');
                select(docs.length - 1)
              "
            />
            <span class="drag"></span>
            <HdToolIcon
              v-for="k in visible"
              :icon="actions[k][1]"
              :label="actions[k][0]"
              :active="panel === k"
              @click="run(k, $event)"
            />
            <HdToolIcon icon="more" label="More" @click="run('more', $event)" />
            <span class="windows"
              ><HdToolIcon
                v-for="i in ['minimize', 'maximize', 'close']"
                :icon="i"
                :label="i"
                disabled
            /></span>
          </template>
          <HdToolIcon
            v-if="focus"
            icon="back"
            label="Exit focus"
            @click="focus = false"
          />
        </header>
        <div
          v-if="!focus && !phone && view !== 'Source'"
          class="chrome format"
          @mousedown.prevent
        >
          <HdButton
            variant="dark"
            size="bar"
            icon="chevron-down"
            @click="run('style', $event)"
            >Style</HdButton
          >
          <HdToolIcon
            v-for="(cmd, k) in tools"
            :icon="k"
            :label="cmd"
            @click="format(k)"
          />
          <span class="drag"></span>
          <HdButton variant="dark" size="bar" @click="run('layout', $event)">{{
            layout
          }}</HdButton>
        </div>
        <main>
          <pre v-if="view !== 'Write' && (!phone || !panel)" class="source">{{
            source
          }}</pre>
          <div v-show="(!phone || !panel) && view !== 'Source'" class="desk">
            <article
              ref="editor"
              :class="{ full: layout === 'Full width' }"
              :style="paper"
              contenteditable="true"
              :key="tab"
              v-html="drafts[tab]"
              @blur="drafts[tab] = DOMPurify.sanitize($event.target.innerHTML)"
            ></article>
          </div>
          <aside v-if="panel">
            <div class="line">
              <h2>{{ actions[panel][0] }}</h2>
              <HdToolIcon
                v-if="!phone"
                icon="close"
                label="Close pane"
                @click="dismiss"
              />
            </div>
            <template v-if="panel === 'related'">
              <small>{{ docs[tab] }}</small>
              <HdListItem
                clickable
                drilldown
                thumbnail-icon="edit"
                title="Harbour log"
                subtitle="Open quick note"
                @click="panel = 'notes'"
              />
              <p>{{ note }}</p>
              <template v-if="copy"
                ><h3>Attached copy</h3>
                <p>{{ copy }}</p></template
              >
            </template>
            <template v-if="panel === 'notes'">
              <h3>Harbour log</h3>
              <HdTextField
                multiline
                :rows="6"
                aria-label="Quick note"
                v-model="note"
              />
              <p>Attach an independent copy to {{ docs[tab] }}.</p>
              <HdButton
                icon="attach"
                variant="accent"
                @click="run('attach', $event)"
                >Attach copy</HdButton
              >
            </template>
            <template v-if="panel === 'workspace'">
              <HdTextField
                icon="search"
                placeholder="Search documents"
                v-model="query"
                clearable
              />
              <HdListItem
                v-for="d in docs.filter((d) =>
                  d.toLowerCase().includes(query.toLowerCase()),
                )"
                clickable
                :title="d"
                drilldown
                @click="select(docs.indexOf(d))"
              />
              <HdButton icon="check" @click="panel = 'tasks'">Tasks</HdButton>
            </template>
            <template v-if="panel === 'tasks'">
              <p>{{ done.filter(Boolean).length }} of 3 completed</p>
              <div class="line" v-for="(t, i) in tasks">
                <HdCheckBox v-model="done[i]" :label="t" /><HdToolIcon
                  icon="chevron-right"
                  :label="'Open source for ' + t"
                  @click="select(0)"
                />
              </div>
            </template>
            <template v-if="panel === 'history'">
              <small>{{ docs[tab] }}</small>
              <HdListItem
                v-for="r in ['Today', 'Yesterday']"
                :title="r"
                clickable
                :selected="revision === r"
                @click="revision = r"
              />
              <p>
                {{ revision }} ·
                {{
                  revision === 'Yesterday'
                    ? 'The wind was still.'
                    : 'The flags point south.'
                }}
              </p>
              <HdButton @click="run('revision', $event)"
                >Restore as draft</HdButton
              >
            </template>
            <template v-if="panel === 'slides'">
              <div class="slide">{{ slides[slide] }}</div>
              <div class="line">
                <HdToolIcon
                  icon="back"
                  label="Previous slide"
                  :disabled="!slide"
                  @click="slide--"
                />{{ slide + 1 }} / 3<HdToolIcon
                  icon="chevron-right"
                  label="Next slide"
                  :disabled="slide === 2"
                  @click="slide++"
                />
              </div>
              <h3>Speaker notes</h3>
              <p>
                {{
                  [
                    'Introduce the team and the route.',
                    'Verify readings before sharing.',
                    'Ask Eleni about the swell.',
                  ][slide]
                }}
              </p>
              <HdButton
                variant="accent"
                icon="share"
                @click="run('pptx', $event)"
                >Export</HdButton
              >
            </template>
            <template v-if="panel === 'library'">
              <h3>Recoverable draft</h3>
              <HdListItem
                clickable
                title="Harbour log.md"
                subtitle="Today · 09:15"
                drilldown
                @click="select(1)"
              />
              <h3>Documents</h3>
              <HdListItem
                clickable
                v-for="(d, i) in docs"
                :title="d"
                @click="select(i)"
              />
              <HdButton @click="run('backup', $event)"
                >Back up library</HdButton
              >
              <HdButton @click="run('restore', $event)">Restore</HdButton>
            </template>
            <template v-if="panel === 'settings'"
              ><h3>Appearance</h3>
              <HdListItem
                clickable
                v-for="mode in ['Hybrid', 'Dark']"
                :title="mode"
                :selected="dark === (mode === 'Dark')"
                :thumbnail-icon="mode === 'Dark' ? 'moon' : 'grid'"
                @click="dark = mode === 'Dark'"
              />
            </template>
          </aside>
        </main>
        <footer v-if="status" role="status">{{ status }}</footer>
        <HdToolBar
          v-if="phone"
          variant="dark"
          :back="!!panel"
          menu
          @back="dismiss"
          @menu="run('more', $event)"
        >
          <HdToolIcon
            v-for="k in ['workspace', 'save', 'notes']"
            :icon="actions[k][1]"
            :label="actions[k][0]"
            @click="run(k, $event)"
          />
        </HdToolBar>
        <section
          v-if="menu"
          ref="popup"
          class="popup hd-theme-dark"
          @mousedown.prevent
          :style="phone ? {} : pos"
        >
          <div class="line">
            <strong>{{ menus[menu] }}</strong
            ><HdToolIcon icon="close" label="Cancel" @click="dismiss" />
          </div>
          <template v-if="menu === 'more'"
            ><HdListItem
              v-for="k in Object.keys(actions).filter(
                (k) => k !== 'more' && (phone || !visible.includes(k)),
              )"
              clickable
              small
              :title="actions[k][0]"
              :thumbnail-icon="actions[k][1]"
              @click="run(k, $event)" />
            <HdListItem
              clickable
              title="Documents"
              @click="run('tabs', $event)"
          /></template>
          <HdListItem
            v-if="menu === 'tabs'"
            v-for="(d, i) in docs"
            clickable
            :selected="tab === i"
            :title="d"
            @click="select(i)"
          />
          <HdListItem
            v-if="menu === 'layout'"
            v-for="k in Object.keys(papers)"
            clickable
            :title="k"
            :selected="layout === k"
            @click="
              layout = k;
              dismiss()
            "
          />
          <HdListItem
            v-if="menu === 'style'"
            v-for="s in ['p', 'h1', 'h2', 'h3']"
            clickable
            :title="s === 'p' ? 'Paragraph' : 'Heading ' + s[1]"
            @click="format('quote', s)"
          />
          <HdListItem
            v-if="menu === 'view'"
            v-for="v in ['Write', 'Split', 'Source']"
            clickable
            :title="v"
            :selected="view === v"
            @click="
              view = v;
              panel = '';
              dismiss()
            "
          />
          <HdListItem
            v-if="menu === 'view'"
            v-for="k in ['Focus', 'Page layout', 'Related notes']"
            clickable
            :title="k"
            @click="
              run(
                {
                  Focus: 'focus',
                  'Page layout': 'layout',
                  'Related notes': 'related',
                }[k],
                $event,
              )
            "
          />
          <HdListItem
            v-if="menu === 'export'"
            v-for="k in [
              'PDF',
              'Word (.docx)',
              'OpenDocument (.odt)',
              'Markdown',
            ]"
            clickable
            :title="k"
            @click="finish(k + ' export simulated')"
          />
          <template v-if="menu === 'attach'"
            ><p>{{ note }}</p>
            <p>{{ docs[tab] }}</p>
            <HdButton
              variant="accent"
              @click="
                copy = note;
                panel = 'related';
                dismiss()
              "
              >Attach copy</HdButton
            ></template
          >
          <template v-if="menu === 'pptx' || menu === 'backup'">
            <HdCheckBox
              v-model="privacy"
              :label="
                menu === 'pptx'
                  ? 'Include speaker notes'
                  : 'Include version history'
              "
            />
            <p>
              {{
                menu === 'pptx'
                  ? privacy
                    ? 'Slides and private speaker notes'
                    : 'Slides only'
                  : privacy
                    ? 'Documents and previous versions'
                    : 'Current documents only'
              }}
            </p>
            <HdButton variant="accent" @click="finish('Download simulated')">{{
              menu === 'pptx' ? 'Export PPTX' : 'Back up'
            }}</HdButton>
          </template>
          <template v-if="menu === 'restore'"
            ><p>
              Keep both copies of Harbour log.md. Existing files stay unchanged.
            </p>
            <HdButton @click="finish('Restore simulated')"
              >Restore copies</HdButton
            ></template
          >
          <template v-if="menu === 'revision'"
            ><p>
              Keep {{ docs[tab] }} and open {{ revision }} in a separate draft.
            </p>
            <HdButton
              @click="
                docs.push(revision + ' draft.md');
                drafts.push(
                  '<p>' +
                    (revision === 'Yesterday'
                      ? 'The wind was still.'
                      : 'The flags point south.') +
                    '</p>',
                );
                select(docs.length - 1)
              "
              >Restore as draft</HdButton
            ></template
          >
        </section>
      </template>
    </div>
  </div>
</template>
<style>
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: #25282b;
}
.review {
  height: 100dvh;
  display: flex;
  flex-direction: column;
}
nav,
.chrome,
.line,
.windows {
  display: flex;
  align-items: center;
}
nav {
  justify-content: center;
  gap: 6px;
  padding: 6px;
  flex-wrap: wrap;
  background: var(--hd-c-surface);
}
nav select {
  font: inherit;
  max-width: 95%;
}
.frame {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: var(--hd-c-surface);
  color: var(--hd-c-fg);
}
.device {
  width: min(100%, 390px);
  margin: auto;
  max-height: 844px;
}
.chrome,
.windows {
  background: var(--hd-surface-chrome, linear-gradient(#3a3a3a, #141414));
  color: white;
  min-height: 44px;
  gap: 0;
  padding-inline: 6px;
}
.chrome img {
  margin-right: 8px;
}
.chrome .hd-tool-icon,
.line .hd-tool-icon {
  width: 44px;
  height: 44px;
  flex: none;
  color: inherit;
}
.windows {
  border-left: 1px solid #ffffff40;
  padding: 0;
}
.drag {
  flex: 1;
}
.format {
  border-top: 1px solid #ffffff25;
}
main {
  display: flex;
  flex: 1;
  min-height: 0;
}
.desk {
  overflow: auto;
  flex: 1;
  background: color-mix(in srgb, var(--hd-c-surface), #000 10%);
}
article {
  max-width: calc(100% - 48px);
  margin: 24px auto;
  padding: 56px 72px;
  box-shadow: 0 1px 3px #0002;
  border: 1px solid var(--hd-c-divider);
  background: var(--hd-c-surface);
  font: 15px/1.65 var(--hd-font-family-base);
  overflow-wrap: anywhere;
}
article.full {
  margin: 0;
  padding: 32px 48px;
  width: 100% !important;
  min-height: 100% !important;
  max-width: none;
}
article h1 {
  line-height: 1.2;
  margin-top: 0;
}
blockquote {
  margin: 24px 0;
  border-left: 3px solid var(--hd-accent);
  padding-left: 16px;
}
aside,
.popup,
footer {
  padding: 12px 18px;
  overflow: auto;
  background: var(--hd-c-surface);
  color: var(--hd-c-fg);
}
aside {
  width: clamp(280px, 30%, 360px);
  border-left: 1px solid var(--hd-c-divider);
}
.line {
  justify-content: space-between;
  min-height: 48px;
  border-bottom: 1px solid var(--hd-c-divider);
  margin-bottom: 10px;
}
.line h2 {
  font-size: 21px;
  margin: 0;
}
p {
  overflow-wrap: anywhere;
}
.popup {
  position: absolute;
  z-index: 5;
  width: 300px;
  max-height: 49%;
  box-shadow: 0 5px 20px #0005;
  background: #222;
  color: white;
}
.slide {
  aspect-ratio: 16/9;
  display: grid;
  place-items: center;
  background: #244357;
  color: white;
  font-size: 24px;
}
.phone main {
  flex-direction: column;
}
.phone aside {
  flex: 1;
}
.phone aside {
  width: 100%;
}
.phone .popup {
  bottom: 0;
  width: 100%;
  max-height: 85%;
}
.phone article {
  padding: 24px 20px;
  margin: 8px auto;
  max-width: calc(100% - 16px);
}
.capture {
  object-fit: contain;
  height: 100%;
  width: 100%;
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  overflow: auto;
  gap: 20px;
  padding: 16px;
}
.gallery img {
  width: 100%;
  height: 225px;
  object-fit: contain;
  display: block;
}
.gallery a {
  color: inherit;
}
@media (max-width: 900px) {
  article {
    padding: 32px;
  }
}
.source {
  flex: 1;
  margin: 0;
  white-space: pre-wrap;
  overflow: auto;
  padding: 16px;
  overflow-wrap: anywhere;
}
.window-title {
  margin: 0;
  min-width: 0;
  max-width: 212px;
  font: 300 21px/1.2 var(--hd-font-family-light);
  color: white;
}
.window-title button,
button.secondary-title {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 44px;
  padding: 0 8px;
  background: transparent;
  border: 0;
  cursor: pointer;
}
.window-title button {
  font: inherit;
  color: inherit;
  max-width: 100%;
}
button.secondary-title {
  color: #ccc;
  padding-left: 16px;
}
.window-title button:focus-visible,
button.secondary-title:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: -3px;
}
.window-title span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chrome .hd-button {
  width: 96px;
}
.phone .hd-button,
.phone .hd-list-item,
.phone .hd-checkbox {
  min-height: 44px;
}
.frame:not(.phone) .popup {
  max-height: min(440px, 45%);
}
</style>
