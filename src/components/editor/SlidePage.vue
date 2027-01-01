<template>
  <article class="deck-page" :style="{
    background: '#' + palette.background, color: '#' + palette.ink,
    textAlign: slide.layout === 'Centred' ? 'center' : 'left'
  }">
    <h1 :data-motion="animation('title')" :style="{ '--part-delay':delay('title',0),borderColor: '#' + palette.accent }">{{ slide.title }}</h1>
    <div class="deck-content" :style="{ flexDirection: slide.layout === 'Image left' ? 'row-reverse' : 'row' }">
      <div v-if="slide.text" class="deck-body" :data-motion="animation('body')" :style="{ '--part-delay':delay('body',.22),fontSize: slideFont(slide) / 9.6 + 'cqw' }">{{ slide.text }}</div>
      <video v-if="slide.playback?.video" :src="slide.playback.video" style="flex:1;min-width:0;object-fit:contain" controls playsinline preload="metadata"/>
      <div v-if="slide.images.length" class="deck-art">
        <img v-for="(image, i) in slide.images" :key="i" :src="image" :data-motion="animation('image'+(i+1))" :style="{'--part-delay':delay('image'+(i+1),.5+i*.18)}"
          :alt="slide.graphics[i - slide.images.length + slide.graphics.length]?.rows.join(', ') ?? ''" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { slideFont, type Slide } from '@/services/slides';
import { paletteFor } from '@/services/slideDesign';
const props = defineProps<{ slide: Slide }>();
const delay=(key:string,fallback:number)=>(props.slide.playback?.delays?.[key]??fallback)+'s';
const animation=(key:string)=>props.slide.playback?.overrides[key]??props.slide.playback?.objects??'None';
const palette = computed(() => paletteFor(props.slide.theme));
</script>

<style src="./slidePage.css"></style>
