import { ref, watch, onBeforeUnmount } from 'vue';
import { Notify } from 'quasar';
import { useSettingsStore } from '@/stores/settings';
import { useDocumentsStore } from '@/stores/documents';
import { browserMode } from '@/boot/host';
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
  async function make(manual = false) {
    const interval = manual ? 0 : settings.s.backupEvery * 3600000;
    if (busy.value || (!manual && !interval)) return;
    busy.value = true;
    try {
      const time = Date.now();
      if (interval && time - ((await copies.orderBy('time').last())?.time ?? 0) < interval) return;
      let library: string | undefined;
      if (browserMode) {
        const { backupLibrary } = await import('@/services/libraryBackup');
        try {
          library = await backupLibrary(true);
        } catch (e) {
          if (!(e instanceof Error && e.message === 'There are no saved files to back up.')) throw e;
        }
      }
      if (!docs.docs.length && !library) {
        status.value = 'No documents to back up.';
        return;
      }
      if (!manual && !settings.s.backupEvery) return;
      const bytes = archive(docs.docs, library);
      await retain({ time, bytes, name: 'melani-' + time + '.zip' }, interval);
      await refresh();
      status.value = 'Local backup saved.';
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
  let timer: ReturnType<typeof setInterval> | undefined;
  watch(
    () => settings.s.backupEvery,
    (hours) => {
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
