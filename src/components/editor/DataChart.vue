<template>
  <svg viewBox="0 0 520 245" role="img" :aria-label="kind + ' chart'" style="width: 100%; max-height: 36vh">
    <g v-for="(serie, j) in series" :key="j" :fill="colors[j]">
      <text :x="10 + 127 * j" y="14" font-size="12">{{ serie.name.slice(0, 17) }}</text>
      <polyline
        v-if="kind === 'Lines'"
        :points="serie.points.map((p, i) => x(i) + ',' + y(p)).join(' ')"
        :stroke="colors[j]"
        stroke-width="2"
        fill="none"
      />
      <g v-for="(p, i) in serie.points" :key="i">
        <rect
          v-if="kind === 'Bars'"
          :x="x(i) - step * 0.4 + j * bw"
          :y="Math.min(y(p), y(0))"
          :width="bw"
          :height="Math.abs(y(p) - y(0))"
        />
        <circle v-else :cx="x(i)" :cy="y(p)" r="4" />
        <title>{{ rows[i + 1]?.[0] }} · {{ serie.name }} · {{ p }}</title>
      </g>
    </g>
    <line x1="0" x2="520" :y1="y(0)" :y2="y(0)" stroke="currentColor" />
    <text v-for="(r, i) in visible" :key="i" :x="x(i)" y="235" font-size="11" fill="currentColor" text-anchor="middle">
      {{ r[0]?.slice(0, Math.floor(step / 7)) }}
    </text>
  </svg>
</template>
<script setup lang="ts">
import { computed } from 'vue';
const props = defineProps<{ rows: string[][]; kind: string }>();
const colors = ['var(--q-primary)', 'var(--q-secondary)', 'var(--q-accent)', 'var(--q-positive)'];
const visible = computed(() => props.rows.slice(1, 17));
const series = computed(() =>
  (props.rows[0] ?? [])
    .slice(1, 5)
    .map((name, j) => ({ name, points: visible.value.map((row) => Number(row[j + 1]) || 0) })),
);
const points = computed(() => series.value.flatMap((s) => s.points)),
  min = computed(() => Math.min(0, ...points.value)),
  max = computed(() => Math.max(0, ...points.value));
const step = computed(() => 520 / Math.max(1, visible.value.length)),
  bw = computed(() => (step.value * 0.8) / Math.max(1, series.value.length));
const x = (i: number) => step.value * (i + 0.5);
const y = (v: number) => 215 - (185 * (v - min.value)) / (max.value - min.value || 1);
</script>
