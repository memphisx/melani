import { computed, onBeforeUnmount, ref, shallowRef, watch, type Ref } from 'vue';
import styles from './slidePage.css?raw';

export function usePresenter(active: Ref<boolean>, keys: (e: KeyboardEvent) => void) {
  const audience = shallowRef<HTMLElement>();
  const elapsed = ref(0);
  const paused = ref(false);
  let external: Window | null = null;
  let interval: number | undefined;
  let since = 0;
  const time = computed(() => [Math.floor(elapsed.value / 60000), Math.floor(elapsed.value / 1000) % 60]
    .map(n => String(n).padStart(2, '0')).join(':'));

  function closeAudience() {
    audience.value = undefined;
    external?.close();
    external = null;
  }
  function openAudience() {
    external = window.open('about:blank', 'melani-audience', 'popup,width=960,height=540');
    if (!external) return false;
    const doc = external.document;
    doc.title = 'Melani — Audience';
    const css = doc.createElement('style');
    css.textContent = styles + 'body{margin:0;height:100vh;display:grid;place-items:center;container-type:size;background:black}';
    doc.head.append(css);
    external.addEventListener('keydown', keys);
    audience.value = doc.body;
    return true;
  }
  function restart() {
    since = performance.now();
    elapsed.value = 0;
    paused.value = false;
  }
  function pause() {
    if (paused.value) since = performance.now() - elapsed.value;
    else elapsed.value = performance.now() - since;
    paused.value = !paused.value;
  }
  function stop() {
    window.clearInterval(interval);
    closeAudience();
  }
  watch(active, value => {
    stop();
    if (!value) return;
    restart();
    interval = window.setInterval(() => {
      if (!paused.value) elapsed.value = performance.now() - since;
      if (external?.closed) closeAudience();
    }, 250);
  });
  onBeforeUnmount(stop);
  return { time, paused, pause, restart, audience, openAudience, closeAudience };
}
