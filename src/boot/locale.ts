import { defineBoot } from '#q-app';
import { Lang } from 'quasar';
import de from 'quasar/lang/de.js';
import el from 'quasar/lang/el.js';
import en from 'quasar/lang/en-US.js';
import { watch } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { tr } from '@/services/locale';

declare module 'vue' {
  interface ComponentCustomProperties {
    $t: typeof tr;
  }
}

export default defineBoot(({ app }) => {
  app.config.globalProperties.$t = tr;
  const settings = useSettingsStore();
  watch(
    () => settings.s.language,
    (language) => {
      const greek = language === 'el';
      Lang.set((language==='de'?de:greek ? el : en) as Parameters<typeof Lang.set>[0]);
      document.documentElement.lang = language==='de'?'de':greek ? 'el' : 'en';
    },
    { immediate: true },
  );
});
