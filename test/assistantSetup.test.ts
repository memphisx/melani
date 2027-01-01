import { afterEach, expect, it, vi } from 'vitest';
import { effectScope, ref } from 'vue';
import { newProfile, profileLocality } from '../src/services/agents/types';
import { discoverModels, type TestResult } from '../src/services/agents/discovery';
import { useConnection } from '../src/services/agents/connection';

afterEach(() => vi.unstubAllGlobals());

it('lists Ollama models without sending an API key or prompt', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ models: [{ name: 'z' }, { name: 'a' }, { name: 'a' }] }));
  vi.stubGlobal('fetch', fetch);
  const p = { ...newProfile('ollama'), apiKey: 'unused' };
  expect((await discoverModels(p)).models).toEqual(['a', 'z']);
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:11434/api/tags', { headers: {}, redirect:'error', credentials:'omit', signal: expect.any(AbortSignal) });
});

it('keeps the API base path and explains authentication failures', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: 'custom' }] }));
  vi.stubGlobal('fetch', fetch);
  const p = { ...newProfile('hermes-api'), url: 'http://localhost:8080/v1/', apiKey: 'example' };
  expect((await discoverModels(p)).message).toContain('API key');
  expect((await discoverModels(p)).models).toEqual(['custom']);
  expect(fetch).toHaveBeenCalledWith('http://localhost:8080/v1/models', expect.objectContaining({
    headers: { Authorization: 'Bearer example' },
  }));
});

it('distinguishes empty, malformed and unreachable Ollama servers', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ models: [] }))
    .mockResolvedValueOnce(Response.json({ data: [] })).mockRejectedValueOnce(new Error()));
  const p = newProfile('ollama');
  expect((await discoverModels(p)).message).toContain('Install a model');
  expect((await discoverModels(p)).message).toContain('Unexpected model list');
  expect((await discoverModels(p)).message).toContain('Start the server');
});

it('classifies the parsed server hostname', () => {
  const p = newProfile('ollama');
  for (const url of ['http://localhost:8080', 'https://[::1]', 'http://127.0.0.2']) {
    expect(profileLocality({ ...p, url })).toBe('local');
  }
  for (const url of ['http://localhost.example.org', 'http://127.example.org', '', 'https://example.org']) {
    expect(profileLocality({ ...p, url })).toBe('cloud');
  }
});

it('discards superseded checks and warns without overwriting a custom model', async () => {
  const scope = effectScope();
  const p = ref(newProfile('hermes-api'));
  let resolve!: (value: TestResult) => void;
  const slow = new Promise<TestResult>(done => { resolve = done; });
  const check = vi.fn().mockReturnValueOnce(slow).mockResolvedValue({ ok: true, message: '', models: ['new'] });
  const state = scope.run(() => useConnection(p, check))!;
  const old = state.test();
  p.value.url = 'http://localhost:8080';
  expect(check.mock.calls[0]![1].aborted).toBe(true);
  await state.test();
  resolve({ ok: true, message: '', models: ['old'] });
  await old;
  expect(state.models.value).toEqual(['new']);
  expect(state.unlisted.value).toBe(true);
  expect(p.value.model).toBe('Hermes-4-70B');
  p.value.model = 'new';
  expect(state.unlisted.value).toBe(false);
  p.value.apiKey = 'changed';
  expect(state.result.value).toBeNull();
  expect(state.models.value).toEqual([]);
  scope.stop();
});
