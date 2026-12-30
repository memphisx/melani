import { beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useWorkspaceStore } from '@/stores/workspace';

const { call, on, snapshot, settings, docs } = vi.hoisted(() => ({ settings: { indexExclusions: '' }, docs: { get: vi.fn(), onExternalChange: vi.fn() }, call: vi.fn(), on: vi.fn(), snapshot: vi.fn() }));
vi.mock('@/boot/host', () => ({ host: { call, on } }));
vi.mock('@/services/history', () => ({ snapshot }));
vi.mock('@/stores/settings', () => ({ useSettingsStore: () => ({ addRecent: vi.fn(), s: settings }) }));
vi.mock('@/stores/documents', () => ({ useDocumentsStore: () => docs }));

beforeEach(() => {
  vi.resetAllMocks();
  settings.indexExclusions = '';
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

it('skips excluded files during listing, indexing and watcher events but refreshes an explicitly opened tab', async () => {
  settings.indexExclusions = 'Private\nresearch\\interviews/\nSecret.md';
  call.mockImplementation((channel, { path }) => {
    if (channel === 'watch:start') return 'watch';
    if (channel === 'fs:readDir') {
      const names = path === '/book' ? ['private', 'research', 'privateer.md'] : ['interviews', 'secret.md', 'public.md'];
      return names.map(name => ({ path: path + '/' + name, name, isDir: !name.endsWith('.md') }));
    }
    if (channel === 'fs:readFile') return 'body';
  });
  const ws = useWorkspaceStore();
  await ws.openFolder('/book');
  expect(await ws.listFiles()).toEqual(['/book/research/public.md', '/book/privateer.md']);
  await vi.waitFor(() => expect(snapshot).toHaveBeenCalledTimes(2));
  expect(call).not.toHaveBeenCalledWith('fs:readDir', { path: '/book/private' });
  expect(call).not.toHaveBeenCalledWith('fs:readDir', { path: '/book/research/interviews' });
  const notify = on.mock.calls[0]![1];
  const event = { watchId: 'watch', type: 'change', path: '/book/private/file.md' };
  notify(event);
  expect(docs.onExternalChange).not.toHaveBeenCalled();
  docs.get.mockReturnValue({ id: event.path });
  notify(event);
  expect(docs.onExternalChange).toHaveBeenCalledWith(event.path);
});
