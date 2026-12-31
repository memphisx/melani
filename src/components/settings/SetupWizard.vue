<template>
  <q-dialog :model-value="modelValue" persistent maximized transition-show="fade" transition-hide="fade">
    <q-card class="column no-wrap mm-wizard">
      <!-- Frameless window: keep it movable and closable while the wizard covers the app. -->
      <WindowBar :title="$t('Welcome')" />
      <div class="col column items-center scroll q-pa-lg">
        <div class="full-width" style="max-width: 760px">
          <div class="row items-center q-mb-lg">
            <img :src="'./melani.svg'" alt="" width="44" height="44" class="q-mr-sm" />
            <div>
              <div class="text-h5">{{ $t('Welcome to Melani') }}</div>
              <div class="text-subtitle2 mm-text-2">{{ $t('Write with clarity.') }}</div>
            </div>
          </div>

          <q-stepper v-model="step" flat animated header-nav class="mm-wizard__stepper">
            <q-step :name="1" :title="$t('Appearance')" icon="palette" :done="step > 1">
              <q-select v-model="s.language" dense emit-value map-options class="q-mb-md" :label="$t('Language')"
                :options="[{label:'English',value:'en'}, {label:'Ελληνικά',value:'el'},{label:'Deutsch',value:'de'}]" />
              <div class="text-body1 q-mb-md">{{ $t('Choose how Melani looks. You can change this any time in Settings.') }}</div>
              <div class="row q-col-gutter-md">
                <div v-for="t in themes" :key="String(t.value)" class="col-12 col-sm-4">
                  <q-card flat bordered class="cursor-pointer mm-theme-card" :class="{ 'mm-theme-card--active': s.dark === t.value }" @click="s.dark = t.value">
                    <div class="mm-theme-card__preview" :style="t.style" />
                    <q-card-section class="row items-center q-py-sm">
                      <q-radio v-model="s.dark" :val="t.value" dense class="q-mr-sm" />{{ $t(t.label) }}
                    </q-card-section>
                  </q-card>
                </div>
              </div>
              <div class="text-subtitle2 q-mt-lg q-mb-sm">{{ $t('Default view for documents') }}</div>
              <q-btn-toggle v-model="s.viewMode"
                :options="[{ label: $t('Document'), value: 'wysiwyg', icon: 'article' }, { label: $t('Side by side'), value: 'split', icon: 'vertical_split' }, { label: $t('Source'), value: 'source', icon: 'code' }]" />
            </q-step>

            <q-step v-if="!browserMode" :name="2" :title="$t('AI assistants')" icon="auto_awesome" :done="step > 2">
              <div class="text-body1 q-mb-md">
                Melani can work with AI assistants: leave notes on passages and let an assistant apply them.
                <b>{{ $t('AI is off by default.') }}</b> Nothing is sent anywhere unless you turn it on and connect a project to an assistant.
              </div>
              <div class="row q-col-gutter-md">
                <div class="col-12 col-sm-6">
                  <q-card flat bordered class="cursor-pointer full-height mm-theme-card" :class="{ 'mm-theme-card--active': !s.aiEnabled }" @click="s.aiEnabled = false">
                    <q-card-section>
                      <q-icon name="do_not_disturb_on" size="28px" />
                      <div class="text-subtitle1 q-mt-sm">{{ $t('No AI for now') }}</div>
                      <div class="text-caption mm-text-2">A plain, fast Markdown editor. You can enable AI later in Settings.</div>
                    </q-card-section>
                  </q-card>
                </div>
                <div class="col-12 col-sm-6">
                  <q-card flat bordered class="cursor-pointer full-height mm-theme-card" :class="{ 'mm-theme-card--active': s.aiEnabled }" @click="s.aiEnabled = true">
                    <q-card-section>
                      <q-icon name="auto_awesome" size="28px" color="primary" />
                      <div class="text-subtitle1 q-mt-sm">{{ $t('Enable AI assistants') }}</div>
                      <div class="text-caption mm-text-2">Choose which assistants to support next. Local options are available.</div>
                    </q-card-section>
                  </q-card>
                </div>
              </div>
              <template v-if="s.aiEnabled">
                <div class="text-subtitle2 q-mt-lg q-mb-sm">Which kinds of assistant do you want to use?</div>
                <AgentTypesPicker />
              </template>
            </q-step>

            <q-step v-if="s.aiEnabled" :name="3" :title="$t('Connect assistants')" icon="hub" :done="step > 3">
              <div class="text-body1 q-mb-md">
                Add each account or server you want to use and give it a name. You can add several of the same kind,
                for example <i>Claude — Personal</i> and <i>Claude — Work</i> (each with its own config directory),
                or one Ollama server per machine.
              </div>
              <AgentList />
            </q-step>

            <q-step :name="4" :title="$t('Done')" icon="check">
              <div class="text-h6 q-mb-sm">{{ $t('You\'re all set') }}</div>
              <p v-if="browserMode" class="mm-text-2">{{ $t(androidMode ? 'Files and drafts stay in Melani. Download copies before clearing app data or uninstalling.' : 'Files and drafts stay in this browser. Download copies before clearing site data.') }}</p>
              <q-list dense>
                <q-item><q-item-section avatar><q-icon name="palette" /></q-item-section>
                  <q-item-section>{{ $t('Theme:') }} {{ $t(themes.find((t) => t.value === s.dark)?.label ?? '') }}</q-item-section></q-item>
                <q-item v-if="!browserMode"><q-item-section avatar><q-icon name="auto_awesome" /></q-item-section>
                  <q-item-section>{{ s.aiEnabled ? `AI on, ${configured} assistant(s) configured` : 'AI off' }}</q-item-section></q-item>
              </q-list>
              <div v-if="s.aiEnabled" class="text-body2 mm-text-2 q-mt-md">
                The first time you use an assistant in a project, you'll choose which assistant that project may share documents with.
                Switching a project to a different assistant always asks for confirmation.
              </div>
              <q-banner v-if="s.aiEnabled && !configured" dense rounded class="bg-warning text-black q-mt-md">
                No assistants are configured yet. You can add them later in Settings → Assistants.
              </q-banner>
            </q-step>

            <template #navigation>
              <q-stepper-navigation class="row q-gutter-sm">
                <q-btn v-if="step > 1" flat no-caps :label="$t('Back')" @click="back" />
                <q-space />
                <q-btn v-if="step < 4" color="primary" :label="$t('Continue')" @click="next" />
                <q-btn v-else color="primary" :label="$t('Start writing')" icon-right="arrow_forward" @click="finish" />
              </q-stepper-navigation>
            </template>
          </q-stepper>
        </div>
      </div>
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
import { androidMode } from '@/services/browser';
import { browserMode } from '@/boot/host';
import { computed, ref } from 'vue';
import WindowBar from '@/components/window/WindowBar.vue';
import AgentTypesPicker from '@/components/agents/AgentTypesPicker.vue';
import AgentList from '@/components/agents/AgentList.vue';
import { useSettingsStore, type DarkMode } from '@/stores/settings';

defineProps<{ modelValue: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();
const settings = useSettingsStore();
const s = settings.s;
const step = ref(1);

const themes: { label: string; value: DarkMode; style: string }[] = [
  { label: 'Match system', value: 'auto', style: 'background: linear-gradient(135deg, #f5f5f5 50%, #000 50%)' },
  { label: 'Light', value: false, style: 'background: #f5f5f5' },
  { label: 'Dark (true black)', value: true, style: 'background: #000' },
];

const configured = computed(() => s.agents.filter((a) => s.enabledTypes.includes(a.type)).length);

function next() {
  step.value = browserMode ? 4 : step.value === 2 && !s.aiEnabled ? 4 : step.value + 1;
}
function back() {
  step.value = browserMode ? 1 : step.value === 4 && !s.aiEnabled ? 2 : step.value - 1;
}
function finish() {
  s.onboarded = true;
  step.value = 1;
  emit('update:modelValue', false);
}
</script>

<style lang="scss">
.mm-wizard__stepper { background: transparent; }
.mm-theme-card {
  transition: border-color 0.15s;
  &.mm-theme-card--active {
    border-color: var(--q-primary) !important;
    box-shadow: 0 0 0 1px var(--q-primary);
    background: rgba(107, 155, 224, 0.08);
  }
  &__preview { height: 72px; border-bottom: 1px solid rgba(128, 128, 128, 0.25); }
}
</style>
