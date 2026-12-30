import { onBeforeUnmount, onMounted, ref } from 'vue';
import { Notify } from 'quasar';
import { importOffice } from './office';
import { officeFile } from '@/services/officeImport';
import { importFile } from '@/services/browser';
import { browserMode, host } from '@/boot/host';
import { useDocumentsStore } from '@/stores/documents';
import { useWorkspaceStore } from '@/stores/workspace';
import { DEFAULT_DROP, useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { baseName, dirOf, freeName, isMarkdown, linkMarkdown } from '@/services/drop';

/**
 * Files dropped from the OS anywhere in the window:
 *  - Markdown opens in a tab; a folder opens as the project;
 *  - anything else is linked into the current document at the drop point (images as images),
 *    either where it is or after copying it into the project's drop folder: per project, ask / link / copy.
 */
export function useFileDrop() {
  const docs = useDocumentsStore();
  const ws = useWorkspaceStore();
  const settings = useSettingsStore();
  const ui = useUiStore();
  const dragging = ref(false);
  let depth = 0;

  const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');

  function onEnter(e: DragEvent) {
    if (!hasFiles(e)) return;
    depth++;
    dragging.value = true;
  }
  function onLeave(e: DragEvent) {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) dragging.value = false;
  }
  function onOver(e: DragEvent) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer!.dropEffect = 'copy';
  }

  async function onDrop(e: DragEvent) {
    if (!hasFiles(e)) return;
    // Capture phase: the editors never see OS file drops (they would insert the file's text or name).
    e.preventDefault();
    e.stopPropagation();
    depth = 0;
    dragging.value = false;
    if (browserMode) {
      for (const file of [...(e.dataTransfer?.files ?? [])]) {
        const path = await importFile(file);
        if (path) await docs.open(path);
      }
      return;
    }
    const files = [...(e.dataTransfer?.files ?? [])];
    const paths = files.filter(f => !officeFile.test(f.name)).map(f => host.pathForFile(f)).filter(Boolean);
    for (const file of files.filter(f => officeFile.test(f.name))) {
      const path = await importOffice(file);
      if (path) await docs.open(path);
    }
    if (!paths.length) return;

    const others: string[] = [];
    for (const p of paths) {
      const st = await host.call('fs:stat', { path: p });
      if (st?.isDir) {
        if (paths.length === 1) await ws.openFolder(p);
        continue;
      }
      if (isMarkdown(p)) await docs.open(p);
      else others.push(p);
    }
    if (others.length) linkFiles(others, { x: e.clientX, y: e.clientY });
  }

  function linkFiles(files: string[], at: { x: number; y: number }) {
    const doc = docs.active;
    if (!doc || !ui.activeEditor) {
      Notify.create({ message: 'Open a document to link files into it.', type: 'info' });
      return;
    }
    const root = ws.root;
    const cfg = (root && settings.s.dropFiles[root]) || DEFAULT_DROP;
    const inProject = (p: string) => !!root && (p + '/').startsWith(root + '/');
    const what = files.length === 1 ? baseName(files[0]!) : `${files.length} files`;

    const insert = async (copy: boolean) => {
      const out: string[] = [];
      for (const f of files) {
        let target = f;
        // Files already in the project are linked where they are.
        if (copy && root && !inProject(f)) {
          const dir = `${root}/${cfg.folder.replace(/^[\\/]+|[\\/]+$/g, '') || DEFAULT_DROP.folder}`;
          await host.call('fs:mkdir', { path: dir });
          target = await freeName(dir, baseName(f), async (p) => !!(await host.call('fs:stat', { path: p })));
          await host.call('fs:copy', { from: f, to: target });
        }
        out.push(linkMarkdown(target, doc.path ? dirOf(doc.path) : null));
      }
      ui.activeEditor?.insertAt(out.join(' '), at);
    };
    const run = (copy: boolean) => insert(copy).catch((err) => Notify.create({ message: `Couldn't add ${what}: ${String(err)}`, type: 'negative' }));

    if (cfg.action === 'link') return void run(false);
    if (cfg.action === 'copy' && root) return void run(true);
    ui.showContextMenu(new MouseEvent('contextmenu', { clientX: at.x, clientY: at.y }), [
      { id: 'link', label: `Link to ${what}`, icon: 'link', run: () => run(false) },
      {
        id: 'copy', icon: 'drive_file_move', disabled: !root,
        label: root ? `Copy into ${cfg.folder}/ and link` : 'Copy into the project (open a folder first)',
        run: () => run(true),
      },
      { id: 'cfg', label: 'Drop settings for this project…', icon: 'tune', divider: true, disabled: !root, run: () => { ui.settingsPage = 'drop'; ui.settingsOpen = true; } },
    ]);
  }

  const opts = { capture: true };
  onMounted(() => {
    window.addEventListener('dragenter', onEnter, opts);
    window.addEventListener('dragleave', onLeave, opts);
    window.addEventListener('dragover', onOver, opts);
    window.addEventListener('drop', onDrop, opts);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('dragenter', onEnter, opts);
    window.removeEventListener('dragleave', onLeave, opts);
    window.removeEventListener('dragover', onOver, opts);
    window.removeEventListener('drop', onDrop, opts);
  });
  return { dragging };
}
