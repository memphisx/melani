import { LocalStorage, Notify } from 'quasar';
import { computed, ref, watch } from 'vue';

// Store only identifiers or search terms. Documents stay in the workspace.
export function useBookmarks(scope: () => string) {
  const key = computed(() => 'melani.bookmarks.' + scope());
  const items = ref<string[]>([]);
  watch(key, name => {
    const saved = LocalStorage.getItem<string[]>(name);
    items.value = Array.isArray(saved) ? saved.filter(s => typeof s === 'string') : [];
  }, { immediate: true });
  function toggle(value: string) {
    if (!value) return;
    const next = items.value.includes(value) ? items.value.filter(item => item !== value) : [...items.value, value];
    try {
      LocalStorage.set(key.value, next);
      items.value = next;
    } catch { Notify.create({ message: 'Unable to save bookmarks on this device.', type: 'negative' }); }
  }
  return { items, toggle };
}
