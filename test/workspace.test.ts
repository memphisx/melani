import { beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';

const { call, on, snapshot } = vi.hoisted(() => ({ call: vi.fn(), on: vi.fn(), snapshot: vi.fn() }));
vi.mock('@/boot/host', () => ({ host: { call, on } }));
vi.mock('@/services/history', () => ({ snapshot }));
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ addRecent: vi.fn() }) }));
vi.mock('@/stores/documents', () => ({ useDocumentsStore: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  setActivePinia(createPinia());
});

it('drops a pending history read when the project changes', async () => {
  let finish!: (text: string) => void;
  const pending = new Promise<string>((resolve) => { finish = resolve; });
  call.mockImplementation((channel, { path }) => {
    if (channel === 'watch:start') return path;
    if (channel === 'fs:readDir') return [{ path: path + '/a.md', name: 'a.md' }];
    if (channel === 'fs:readFile') return path === '/old/a.md' ? pending : 'new';
  });
  const ws = useWorkspaceStore();
  await ws.openFolder('/old');
  await vi.waitFor(() => expect(call).toHaveBeenCalledWith('fs:readFile', { path: '/old/a.md' }));
  await ws.openFolder('/new');
  finish('old');
  await vi.waitFor(() => expect(snapshot).toHaveBeenCalledWith('/new/a.md', 'new', 'open', '/new'));
  expect(snapshot).toHaveBeenCalledTimes(1);
});

it('stops a watcher that finishes starting after the project closes', async () => {
  let finish!: (id: string) => void;
  const pending = new Promise<string>((resolve) => { finish = resolve; });
  call.mockImplementation((channel) => channel === 'watch:start' ? pending : undefined);
  const ws = useWorkspaceStore();
  const opening = ws.openFolder('/old');
  await vi.waitFor(() => expect(call).toHaveBeenCalledWith('watch:start', { path: '/old' }));
  await ws.closeFolder();
  finish('late');
  await opening;
  expect(call).toHaveBeenCalledWith('watch:stop', { watchId: 'late' });
  expect(on).not.toHaveBeenCalled();
  expect(ws.root).toBeNull();
});
