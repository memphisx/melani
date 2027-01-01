import { expect, it, vi, afterEach } from 'vitest';
import { newProfile, directUrls } from '@/services/agents/types';
import { discoverModels } from '@/services/agents/discovery';
import { cost, recordUsage, usage } from '@/services/agents/meter';
afterEach(() => vi.unstubAllGlobals());
it('uses fixed cloud destinations and never sends a prompt for discovery', async () => {
  for (const key of Object.keys(directUrls) as (keyof typeof directUrls)[]) {
    const profile = { ...newProfile(key), url: 'https://unused.invalid', apiKey: 'session' };
    const fetch = vi.fn().mockResolvedValue(Response.json({ data: [{ id: 'my-model' }] }));
    vi.stubGlobal('fetch', fetch);
    expect((await discoverModels(profile)).models).toEqual(['my-model']);
    expect(fetch.mock.calls[0]![0]).toBe(directUrls[key] + '/models');
    expect(fetch.mock.calls[0]![1].body).toBeUndefined();
  }
});
it('keeps cost estimates separate for each account', () => {
  const p = { ...newProfile('openai'), inputRate: 2, outputRate: 6 };
  expect(cost(p, 500000, 250000)).toBe(2.5);
  recordUsage(p, 500000, 250000, true);
  expect(usage(p)).toMatchObject({ usd: 2.5, estimated: true });
  expect(usage(newProfile('openai')).usd).toBe(0);
});
