import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { host } from '@/boot/host';
import type { FileNode } from 'src-shared/host-api';
import { snapshot } from '@/services/history';
import { useDocumentsStore } from './documents';
import { useSettingsStore } from './settings';

export const MD_EXT = /\.(md|markdown|mdx|txt)$/i;

export const useWorkspaceStore = defineStore('workspace', () => {
  const root = ref<string | null>(null);
  /** bumps whenever the tree structure changes so the explorer can refresh */
  const treeRev = ref(0);
  const contentRev = ref(0);
  // Exact names apply at any depth. Paths are relative to the opened folder.
  const exclusions = computed(() => new Set(useSettingsStore().s.indexExclusions
    .split(/\r?\n/).map(line => line.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').normalize().toLowerCase()).filter(Boolean)));
  function excluded(path: string) {
    if (!root.value || !exclusions.value.size) return false;
    const parts = path.slice(root.value.length).split(/[\\/]/).filter(Boolean);
    let relative = '';
    for (const part of parts) {
      const name = part.normalize().toLowerCase();
      relative = relative ? relative + '/' + name : name;
      if (exclusions.value.has(name) || exclusions.value.has(relative)) return true;
    }
    return false;
  }
  let generation = 0;
  let watchId: string | null = null;
  let unlisten: (() => void) | null = null;

  async function openFolder(path?: string) {
    const p = path ?? (await host.call('dialog:openFolder'));
    if (!p) return;
    const current = ++generation;
    await detachFolder();
    if (current !== generation) return;
    root.value = p;
    useSettingsStore().addRecent(p);
    void host.call('app:setTitle', { title: p.split(/[\\/]/).pop() ?? p });
    const id = await host.call('watch:start', { path: p });
    if (current !== generation) {
      await host.call('watch:stop', { watchId: id });
      return;
    }
    watchId = id;
    unlisten = host.on('watch:event', async (e) => {
      if (e.watchId !== watchId) return;
      const docs = useDocumentsStore();
      if (excluded(e.path) && !docs.get(e.path)) {
        if (e.type !== 'change') treeRev.value++;
        return;
      }
      if (e.type === 'change' && MD_EXT.test(e.path)) {
        await docs.onExternalChange(e.path);
        contentRev.value++;
      } else if (e.type === 'add' && MD_EXT.test(e.path)) {
        void docs.onExternalChange(e.path);
        treeRev.value++;
      } else if (e.type === 'unlink' && MD_EXT.test(e.path)) {
        void docs.onExternalDelete(e.path);
        treeRev.value++;
      } else treeRev.value++;
    });
    void indexProject(p, current).catch((error) => console.warn('Project indexing failed', error));
  }

  /** Seed history with every markdown file so deletions are recoverable even if never opened. */
  async function indexProject(dir: string, current: number) {
    for (const path of await listFiles(dir)) {
      if (current !== generation) return;
      if (excluded(path)) continue;
      try {
        const content = await host.call('fs:readFile', { path });
        if (current !== generation) return;
        if (excluded(path)) continue;
        await snapshot(path, content, 'open', dir);
      } catch (error) {
        if (current === generation) console.warn('Could not index document', path, error);
      }
    }
  }

  function closeFolder() {
    generation++;
    return detachFolder();
  }

  async function detachFolder() {
    const previous = watchId;
    unlisten?.();
    watchId = null;
    unlisten = null;
    root.value = null;
    if (previous) await host.call('watch:stop', { watchId: previous });
  }

  const readDir = (path: string): Promise<FileNode[]> => host.call('fs:readDir', { path });

  /** Flat list of markdown files in the project (for quick-open and MCP). */
  async function listFiles(dir = root.value, depth = 0, out: string[] = [], current = generation): Promise<string[]> {
    if (!dir || depth > 8) return out;
    for (const e of await readDir(dir)) {
      if (current !== generation) break;
      if (excluded(e.path)) continue;
      if (e.isDir) await listFiles(e.path, depth + 1, out, current);
      else if (MD_EXT.test(e.name)) out.push(e.path);
    }
    return out;
  }

  return { root, exclusions, contentRev, treeRev, openFolder, closeFolder, readDir, listFiles };
});
