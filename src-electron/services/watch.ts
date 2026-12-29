import { watch, type FSWatcher } from 'chokidar';
import type { WatchEvent, WatchEventType } from '../../src-shared/host-api';

const watchers = new Map<string, FSWatcher>();
let seq = 0;

export function createWatchService(emit: (e: WatchEvent) => void) {
  return {
    start: ({ path }: { path: string }) => {
      const watchId = `w${++seq}`;
      const w = watch(path, {
        ignoreInitial: true,
        ignored: (p: string) => /(^|[/\\])(\.git|node_modules)([/\\]|$)/.test(p),
        awaitWriteFinish: { stabilityThreshold: 150 },
      });
      for (const type of ['add', 'change', 'unlink', 'addDir', 'unlinkDir'] as WatchEventType[]) {
        w.on(type, (p: string) => emit({ watchId, type, path: p }));
      }
      watchers.set(watchId, w);
      return watchId;
    },
    stop: async ({ watchId }: { watchId: string }) => {
      await watchers.get(watchId)?.close();
      watchers.delete(watchId);
    },
    stopAll: async () => {
      await Promise.all([...watchers.values()].map((w) => w.close()));
      watchers.clear();
    },
  };
}
