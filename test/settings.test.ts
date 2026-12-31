import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { expect, it, vi } from 'vitest';
import { useSettingsStore } from '@/stores/settings';
import { newProfile } from '@/services/agents/types';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), set: vi.fn() }));
vi.mock('quasar', () => ({ LocalStorage: storage }));
vi.mock('@/services/mcp-tools', () => ({ revokeMcpCredential: vi.fn() }));

it('removes previously saved API keys and keeps profile edits session-only for keys', async () => {
  setActivePinia(createPinia());
  const profile = { ...newProfile('hermes-api'), apiKey: 'unit-test-old' };
  storage.getItem.mockReturnValue({ agents: [profile] });
  const settings = useSettingsStore();
  expect(settings.agent(profile.id)?.apiKey).toBe('unit-test-old');
  expect(storage.set).toHaveBeenCalledTimes(1);
  settings.upsertAgent({ ...profile, apiKey: 'unit-test-new', name: 'Edited' });
  await nextTick();
  expect(settings.agent(profile.id)?.apiKey).toBe('unit-test-new');
  expect(storage.set.mock.lastCall?.[1].agents[0]).toMatchObject({ name: 'Edited', apiKey: '' });
  expect(JSON.stringify(storage.set.mock.calls)).not.toContain('unit-test-');
});

it('keeps existing preferences and project permissions while defaulting new options', () => {
  setActivePinia(createPinia());
  const previous = { onboarded:true, pageLayout:'full', typewriter:true, projectAgents:{book:{allowed:['local'], defaultId:'local'}} };
  storage.getItem.mockReturnValue(previous);
  expect(useSettingsStore().s).toMatchObject({...previous,checkUpdates:false,aiEnabled:false});
});
