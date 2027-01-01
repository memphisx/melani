<template>
  <q-expansion-item dense :label="$t('Master design')">
    <div class="q-pa-sm">
      <q-input v-for="(_, k) in colours" :key="k" dense readonly :label="k" :model-value="colours[k]">
        <template #append>
          <q-btn flat dense round icon="colorize" :aria-label="'Choose ' + k">
            <q-menu class="mm-overlay-menu"
              ><q-color v-model="colours[k]" format-model="hex" no-header no-footer
            /></q-menu>
          </q-btn>
        </template>
      </q-input>
      <q-btn
        dense
        flat
        no-caps
        :label="$t('Apply colours')"
        @click="emit('change', styleSlide(markdown, slide, theme, slide.layout))"
      />
      <q-btn dense flat no-caps :label="$t('Apply master to deck')" @click="master" />
      <q-input dense :label="$t('Design name')" v-model="name" maxlength="45" />
      <q-btn dense flat no-caps :label="$t('Save design')" :disable="!name.trim()" @click="save" />
      <q-list dense>
        <q-item v-for="item in library" :key="item.name">
          <q-item-section
            ><q-btn
              dense
              flat
              no-caps
              :label="item.name"
              @click="emit('change', styleSlide(markdown, slide, item.theme, item.layout))"
          /></q-item-section>
          <q-item-section side
            ><q-btn
              dense
              flat
              round
              icon="delete"
              :aria-label="$t('Delete design')"
              @click="persist(library.filter((x) => x !== item))"
          /></q-item-section>
        </q-item>
      </q-list>
    </div>
  </q-expansion-item>
  <q-expansion-item dense :label="$t('Chart editor')">
    <div class="q-pa-sm">
      <q-select dense :label="$t('Graphic')" v-model="chart" :options="options" emit-value map-options />
      <q-select dense :label="$t('Chart type')" v-model="kind" :options="['bars', 'flow', 'lines', 'columns']" />
      <q-input dense autogrow :label="$t('One row per line')" v-model="rows" />
      <div class="text-caption">Up to eight rows. For bars use Label: 42. For a flow use one step per line. For lines or columns enter up to four series, e.g. June: 3, 5, 9.</div>
      <q-btn dense flat no-caps class="mm-accent-text" :label="$t('Apply chart')" :disable="!valid" @click="apply" />
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import {tr as translateNotice} from '@/services/locale';
import { computed, ref, watch } from 'vue';
import { LocalStorage, Notify } from 'quasar';
import { styleSlide, type Slide } from '@/services/slides';
import { graphic, graphicSource, paletteFor, type Theme, type Layout } from '@/services/slideDesign';
const props = defineProps<{ slide: Slide; slides: Slide[]; markdown: string }>();
const emit = defineEmits<{ change: [string] }>();
const colours = ref({ Background: '', Text: '', Accent: '' });
const name = ref('');
type Design = { name: string; theme: Theme; layout: Layout };
const key = 'melani.slide-designs';
const library = ref(LocalStorage.getItem<Design[]>(key) ?? []);
const theme = computed<Theme>(
  () =>
    ('Custom-' +
      Object.values(colours.value)
        .map((v) => v.slice(1).toUpperCase())
        .join('-')) as Theme,
);
function persist(items: Design[]) {
  try {
    LocalStorage.set(key, items);
    library.value = items;
  } catch {
    Notify.create({ message: translateNotice('Could not save design.'), type: 'warning' });
  }
}
function save() {
  persist([
    ...library.value.filter((d) => d.name !== name.value.trim()),
    { name: name.value.trim(), theme: theme.value, layout: props.slide.layout },
  ]);
}
function master() {
  emit(
    'change',
    props.slides.reduceRight((md, s) => styleSlide(md, s, theme.value, props.slide.layout), props.markdown),
  );
}
const chart = ref(-1),
  kind = ref('bars'),
  rows = ref('');
const options = computed(() => [
  { label: 'New graphic', value: -1 },
  ...props.slide.graphics.map((g, i) => ({ label: i + 1 + ' · ' + g.kind, value: i })),
]);
watch(
  () => props.slide,
  (s) => {
    const palette = paletteFor(s.theme);
    colours.value = { Background: '#' + palette.background, Text: '#' + palette.ink, Accent: '#' + palette.accent };
    chart.value = s.graphics.length ? 0 : -1;
  },
  { immediate: true },
);
watch(
  [() => props.slide, chart],
  () => {
    const g = props.slide.graphics[chart.value];
    kind.value = g?.kind ?? 'bars';
    rows.value = g?.rows.join('\n') ?? '';
  },
  { immediate: true },
);
const valid = computed(() => graphic(kind.value, rows.value));
function apply() {
  if (!valid.value) return;
  const s = props.slide,
    md = props.markdown;
  const at = s.notesStart ?? s.end;
  const range = s.graphics[chart.value]?.range;
  const source = graphicSource(valid.value);
  emit(
    'change',
    range
      ? md.slice(0, range[0]) + source + md.slice(range[1])
      : md.slice(0, at) + '\n\n' + source + '\n\n' + md.slice(at),
  );
}
</script>
