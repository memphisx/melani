import { ref, watch, onBeforeUnmount } from 'vue';
import { Notify } from 'quasar';
import { useSettingsStore } from '@/stores/settings';
import { useDocumentsStore } from '@/stores/documents';
import {useWorkspaceStore} from '@/stores/workspace';
import { browserMode,host } from '@/boot/host';
import { archive, copies, retain } from '@/services/localCopies';

const busy = ref(false),
  status = ref(''),
  rows = ref<{ time: number }[]>([]);
async function refresh() {
  rows.value = (await copies.orderBy('time').reverse().primaryKeys()).map((time) => ({ time }));
}
export function useCopies() {
  const settings = useSettingsStore(),
    docs = useDocumentsStore();
  const ws=useWorkspaceStore();
  async function make(manual = false) {
    const interval = manual ? 0 : settings.s.backupEvery * 3600000;
    if (busy.value || (!manual && !interval)) return;
    busy.value = true;
    try {
      const time = Date.now();
      const root=browserMode?null:ws.root;
      const folder=root && settings.s.backupFolders[root];
      const key='melani.last-copy.'+JSON.stringify([root,folder]);
      if(interval && time-Number(localStorage.getItem(key) ?? 0)<interval)return;
      let library: string | undefined;
      if (browserMode) {
        const { backupLibrary } = await import('@/services/libraryBackup');
        try {
          library = await backupLibrary(true);
        } catch (e) {
          if (!(e instanceof Error && e.message === 'There are no saved files to back up.')) throw e;
        }
      }
      if (!docs.docs.length && !library && !folder) {
        status.value = 'No documents to back up.';
        return;
      }
      if (!manual && !settings.s.backupEvery) return;
      if(docs.docs.length || library){
        const bytes=archive(docs.docs,library);
        await retain({time,bytes,name:'melani-'+time+'.zip'},0);
        await refresh();
      }
      if(root && folder){
        const drafts=docs.docs.filter(d=>d.path && (d.path.startsWith(root+'/') || d.path.startsWith(root+'\\')));
        const result=await host.call('backup:project',{root,folder,restore:false,retain:settings.s.backupRetention[root]??0,incremental:settings.s.incrementalCopies,...(drafts.length?{drafts:archive(drafts)}:{})});
        status.value='Saved '+result.path+' · '+result.skipped+' links or special files skipped · '+result.reused+' cloned · '+result.expired+' moved to trash.'+(result.retentionFailed?' Could not trash older copies.':'');
      } else status.value='Local backup saved.';
      localStorage.setItem(key,String(time));
    } catch (e) {
      status.value = 'Backup failed. ' + String(e);
      if (!manual) Notify.create({ type: 'warning', message: status.value });
    } finally {
      busy.value = false;
    }
  }
  return { busy, status, rows, refresh, make };
}
export function scheduleCopies() {
  const { make } = useCopies(),
    settings = useSettingsStore();
  const workspace=useWorkspaceStore();
  let timer: ReturnType<typeof setInterval> | undefined;
  watch(
    [()=>settings.s.backupEvery,()=>workspace.root],
    ([hours]) => {
      clearInterval(timer);
      if (hours) {
        void make();
        timer = setInterval(() => void make(), 300000);
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(() => clearInterval(timer));
}
