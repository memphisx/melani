<template>
  <!--
    Etesian HdPageHeader, coloured: the app's main page header takes the app's own colour
    (Documents #EA650A) with white text; title in large light type, the subtitle below it.
  -->
  <header class="mm-appheader">
    <div class="row no-wrap items-start">
      <div class="col" style="min-width: 0">
        <h2 class="mm-appheader__title ellipsis" :title="title">{{ title }}</h2>
        <p v-if="subtitle" class="mm-appheader__subtitle ellipsis" :title="subtitle">{{ subtitle }}</p>
      </div>
      <div v-if="$slots.default" class="mm-appheader__extra row no-wrap"><slot /></div>
    </div>
  </header>
</template>

<script setup lang="ts">
defineProps<{ title: string; subtitle?: string | undefined }>();
</script>

<style lang="scss">
.mm-appheader {
  flex: none;
  min-height: 72px;
  padding: 13px 8px 12px 16px;
  background: var(--mm-app-color);
  color: #fff;
  &__title {
    margin: 0;
    font: var(--hd-font-weight-light, 300) var(--hd-font-size-xlarge, 21px)/1.2 var(--hd-font-family-light, inherit);
    letter-spacing: 0;
  }
  &__subtitle {
    margin: 2px 0 0;
    font-size: var(--hd-font-size-small, 14px);
    color: rgba(255, 255, 255, .85);
  }
  &__extra .q-btn { color: #fff !important; }
}
</style>
