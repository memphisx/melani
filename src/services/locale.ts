import greek from '@/assets/el.json';
import { useSettingsStore } from '@/stores/settings';

export function tr(label: string) {
  return useSettingsStore().s.language === 'el' && Object.hasOwn(greek, label)
    ? greek[label as keyof typeof greek]
    : label;
}
