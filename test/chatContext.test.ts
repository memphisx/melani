import { createPinia, setActivePinia } from 'pinia';
import { expect, it, vi } from 'vitest';
import { useChatStore } from '@/stores/chat';
import { withNoteContext } from '@/services/related';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/services/mcp-tools', () => ({ cancelToolCalls: vi.fn() }));
vi.mock('@/services/agents/registry', () => ({ createProvider: () => ({ send }) }));
vi.mock('@/services/agents/guard', () => ({}));
vi.mock('@/stores/workspace', () => ({ useWorkspaceStore: () => ({ root: '/book' }) }));
vi.mock('@/stores/documents', () => ({
  useDocumentsStore: () => ({ activeId: '/book/a.md', active: { name: 'a.md', id: '/book/a.md' } }),
}));
vi.mock('@/stores/settings', () => ({
  useSettingsStore: () => ({
    s: { aiEnabled: true },
    activeAgents: [{ id: 'test' }],
    agent: () => ({ name: 'Test' }),
    binding: () => ({ defaultId: 'test', allowed: ['test'] }),
  }),
}));

it('sends the preview once and excludes note bodies from replayed history', async () => {
  setActivePinia(createPinia());
  const chat = useChatStore();
  const notes = [{ name: 'a.sources.md', content: 'Private reference' }];
  await chat.send('Review', notes);
  const preview = withNoteContext('Review', notes);
  expect(preview).toContain('Private reference');
  expect(send.mock.calls[0]?.[0]).toBe(preview);
  await chat.send('Next');
  expect(send.mock.calls[1]?.[0]).toBe('Next');
  expect(JSON.stringify(send.mock.calls[1]?.[1])).not.toContain('Private reference');
  expect(send.mock.calls[1]?.[1].history[0].text).toBe('Review');
});
