<template>
  <q-item>
    <q-item-section>
      <q-item-label>Melani {{ version }}</q-item-label>
      <q-item-label caption>Check GitHub for stable versions. Download and install updates manually.</q-item-label>
      <q-toggle v-model="settings.s.checkUpdates" dense class="q-mt-sm" :label="$t('Check on startup')" />
      <div role="status" class="q-mt-sm text-caption">{{ status }}</div>
      <q-input v-if="available" dense readonly label="Release page" :model-value="releasePage" @focus="select" />
    </q-item-section>
    <q-item-section side><q-btn dense :label="$t('Check now')" :loading="busy" @click="check" /></q-item-section>
  </q-item>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { stableRelease, releasePage, version } from '@/services/releases';
import { useSettingsStore } from '@/stores/settings';
const settings = useSettingsStore();
const busy = ref(false), available = ref(false), status = ref('');
const select = (e:Event) => (e.target as HTMLInputElement).select();
async function check() {
  busy.value = true;
  try {
    const tag = await stableRelease(version);
    available.value = !!tag;
    status.value = tag ? 'Available · '+tag : 'No newer stable release.';
  } catch { status.value = 'Could not reach release information. Try again later.'; }
  finally { busy.value = false; }
}
</script>
