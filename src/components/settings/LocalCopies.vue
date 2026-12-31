<template>
  <q-expansion-item label="Local backups and preferences" @before-show="refresh">
    <div class="q-pa-md">
      <p class="text-caption">
        While Melani is running, keep up to seven unencrypted ZIP copies on this device. Includes open drafts{{
          browserMode ? ' and a detailed library backup' : ''
        }}. Excludes private workspaces and unopened desktop files. Download copies before clearing app data.
      </p>
      <q-select
        dense
        v-model="s.backupEvery"
        label="Local backup schedule"
        map-options
        emit-value
        :options="intervals"
      />
      <q-btn dense flat no-caps label="Back up now" :loading="busy" @click="make(true)" />
      <div v-for="row in rows" :key="row.time" class="row items-center">
        <q-btn
          dense
          flat
          no-caps
          icon="download"
          :aria-label="'Download backup ' + new Date(row.time).toLocaleString()"
          :label="new Date(row.time).toLocaleString()"
          @click="get(row.time)"
        />
        <q-btn dense round flat icon="delete" aria-label="Delete backup" @click="remove(row.time)" />
      </div>
      <q-separator class="q-my-sm" />
      <p class="text-caption">
        Transfer appearance, writing preferences and document styles. Import replaces these settings. Accounts, project
        permissions and other settings stay unchanged.
      </p>
      <q-btn
        flat
        dense
        no-caps
        label="Export preferences"
        @click="download('preferences.json', JSON.stringify(preferences(s), null, 2))"
      />
      <q-btn flat dense no-caps label="Import preferences" @click="picker?.click()" />
      <input hidden type="file" ref="picker" accept=".json" @change="load" />
      <div role="status" class="text-caption">{{ status }}</div>
    </div>
  </q-expansion-item>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { browserMode } from '@/boot/host';
import { download } from '@/services/browser';
import { copies, preferences, parsePreferences } from '@/services/localCopies';
import { useCopies } from '@/composables/localCopies';
import { Dialog } from 'quasar';
const s = useSettingsStore().s;
const { busy, status, make, refresh, rows } = useCopies();
const intervals = [
  { value: 0, label: 'Off' },
  { value: 1, label: 'Hourly' },
  { value: 24, label: 'Daily' },
  { value: 168, label: 'Weekly' },
];
const picker = ref<HTMLInputElement>();
async function get(time: number) {
  const copy = await copies.get(time);
  if (copy) download(copy.name, copy.bytes);
  else await refresh();
}
function remove(time: number) {
  Dialog.create({ message: 'Delete this local backup?', cancel: true }).onOk(async () => {
    await copies.delete(time);
    await refresh();
  });
}
async function load() {
  const file = picker.value?.files?.[0];
  if (!file || !picker.value) return;
  picker.value.value = '';
  try {
    if (file.size > 65536) throw Error('Preferences file is too large.');
    Object.assign(s, parsePreferences(await file.text()));
    status.value = 'Preferences imported.';
  } catch (e) {
    status.value = String(e);
  }
}
</script>
