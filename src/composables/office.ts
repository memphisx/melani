import { Dialog, Notify } from 'quasar';
import { convertOffice, maxOfficeSize } from '@/services/officeImport';
import { useDocumentsStore } from '@/stores/documents';
import OfficePreview from '@/components/editor/OfficePreview.vue';

export async function importOffice(file: File): Promise<string | null> {
  try {
    if (file.size > maxOfficeSize) throw new Error('Choose a document under 32 MiB.');
    const preview = convertOffice(file.name, new Uint8Array(await file.arrayBuffer()));
    return await new Promise<string | null>(resolve => {
      Dialog.create({ component: OfficePreview, componentProps: { file, ...preview } })
        .onOk((path: string) => resolve(path)).onCancel(() => resolve(null));
    });
  } catch (error) {
    Notify.create({ type: 'negative', message: 'Import failed. ' + String(error) });
    return null;
  }
}

export function pickOffice() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.docx,.odt,.pptx';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    const path = await importOffice(file);
    if (path) {
      try { await useDocumentsStore().open(path); }
      catch (error) { Notify.create({ type: 'negative', message: 'Copy saved but could not be opened. ' + String(error) }); }
    }
  };
  input.click();
}
