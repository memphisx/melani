import { Dialog } from 'quasar';
import { useDocumentsStore } from '@/stores/documents';

/** Close a document, asking to save first when it has unsaved changes. Shared by every tab surface. */
export function closeDoc(id: string) {
  const docs = useDocumentsStore();
  const d = docs.get(id);
  if (!d || !docs.isDirty(d)) return docs.close(id);
  Dialog.create({
    title: `Save changes to ${d.name}?`,
    message: 'Your changes will be lost if you don’t save them.',
    cancel: { label: 'Cancel' },
    ok: { label: 'Save', color: 'primary' },
    persistent: true,
  }).onOk(async () => {
    if (await docs.save(id)) docs.close(d.id);
  });
}
