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

it('reports incomplete model installations even when the loader swallows a storage error', async () => {
  const { modelCache } = await import('@/services/agents/modelCache');
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('caches', {
    open: async () => ({
      put: async () => {
        throw new Error('Quota exceeded');
      },
    }),
  });
  const cache = await modelCache();
  await expect(cache.put('model.onnx', new Response('model'))).rejects.toThrow('Quota exceeded');
  expect(() => cache.verify()).toThrow('installation incomplete');
});

it('writes weights into private files and reads previously installed browser entries', async () => {
  const { modelCache } = await import('@/services/agents/modelCache');
  let data: Uint8Array<ArrayBuffer> | undefined;
  const legacy = vi.fn(async () => new Response('legacy'));
  vi.stubGlobal('caches', { open: async () => ({ match: legacy }) });
  const handle = {
    async getFile() {
      return new File(data ? [data] : [], 'model');
    },
    async createWritable() {
      return new WritableStream({
        write(chunk) {
          data = chunk;
        },
      });
    },
  };
  const folder = { getFileHandle: async () => handle };
  vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({ getDirectoryHandle: async () => folder }) } });
  const cache = await modelCache();
  expect(await (await cache.match('weights.onnx'))?.text()).toBe('legacy');
  await cache.put('weights.onnx', new Response('new weights'));
  cache.verify();
  expect(await (await cache.match('weights.onnx'))?.text()).toBe('new weights');
  expect(legacy).toHaveBeenCalledTimes(1);
});
