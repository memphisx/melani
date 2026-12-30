<template>
  <div class="q-px-md q-py-sm">
    <div class="row items-center q-gutter-x-sm">
      <q-icon :name="enabled ? 'offline_pin' : 'cloud_download'" size="sm" />
      <span class="col text-body2">{{ status }}</span>
      <q-btn v-if="supported" flat dense color="primary" :loading="busy"
        :label="enabled ? 'Remove offline app' : 'Enable offline use'" @click="toggle" />
    </div>
    <div class="text-caption mm-text-2">
      {{ hint }}
    </div>
    <div v-if="lowSpace" class="text-caption text-negative" role="alert">
      Browser storage is nearly full. Back up your library before saving more work.
    </div>
    <div v-if="warning" class="text-caption text-negative" role="alert">{{ warning }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';

const script = new URL('/melani-sw.js', location.origin).href;
const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
const busy = ref(supported);
const enabled = ref(false);
const waiting = ref(false);
const warning = ref('');
const lowSpace = ref(false);

async function estimate() {
  const storage = await navigator.storage?.estimate?.().catch(() => undefined);
  if (storage?.quota && storage.usage !== undefined) {
    lowSpace.value = storage.usage / storage.quota >= 0.9;
  }
}
const status = computed(() => busy.value ? 'Checking offline files…'
  : enabled.value ? 'Ready offline' : 'Offline access');
const hint = computed(() => {
  if (!supported) return 'Offline use requires HTTPS or localhost and a browser with service worker support.';
  if (waiting.value) return 'An update is ready. Close all Melani windows to use it next time.';
  if (enabled.value) return 'Use your browser menu to install Melani. Removing offline files keeps your library.';
  return 'Download the editor for offline use. Your documents stay in this browser.';
});

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration('/');
  const worker = reg?.installing ?? reg?.waiting ?? reg?.active;
  if (worker && worker.scriptURL !== script) throw new Error('Another app controls this address.');
  return reg;
}

function activated(worker: ServiceWorker) {
  return new Promise<void>((resolve, reject) => {
    function check() {
      if (worker.state === 'activated') resolve();
      else if (worker.state === 'redundant') reject(new Error('The download failed. Check your connection and available storage, then try again.'));
      else return;
      worker.removeEventListener('statechange', check);
    }
    worker.addEventListener('statechange', check);
    check();
  });
}

async function check(change = false) {
  if (!supported) return;
  busy.value = true;
  warning.value = '';
  try {
    let reg = await registration();
    if (change && enabled.value) {
      await reg?.unregister();
      for (const key of await caches.keys()) {
        if (key.startsWith('melani-shell-')) await caches.delete(key);
      }
      enabled.value = waiting.value = false;
      return;
    }
    if (change && !reg?.active) {
      reg = await navigator.serviceWorker.register(script, { updateViaCache: 'none' });
    }
    const worker = reg?.active ?? reg?.installing ?? reg?.waiting;
    if (worker) await activated(worker);
    enabled.value = !!worker;
    waiting.value = !!reg?.waiting;
  } catch (error) {
    warning.value = String(error);
  } finally {
    busy.value = false;
    void estimate();
  }
}
function toggle() { void check(true); }
onMounted(() => check());
</script>
