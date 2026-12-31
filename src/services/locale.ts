import greek from '@/assets/el.json';
import german from '@/assets/de.json';
import { useSettingsStore } from '@/stores/settings';

export function tr(label:string){
  const lang=useSettingsStore().s.language;
  const messages:Record<string,string>|undefined=lang==='el'?greek:lang==='de'?german:undefined;
  return messages&&Object.hasOwn(messages,label)?messages[label]!:label;
}
