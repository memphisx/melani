import { test, expect, vi } from 'vitest';
import { variants, manageModel } from '@/services/agents/research';
import type { AgentProfile } from '@/services/agents/types';
test('counts literal terminology without matching larger words', () => {
  expect(variants('Use email, not e-mail. Email Gmail xemail.', 'email,e-mail,Email')).toEqual([
    { term: 'email', count: 1 },
    { term: 'e-mail', count: 1 },
    { term: 'Email', count: 1 },
  ]);
});
test('model management stays on loopback and requires a model identifier', async () => {
  const p = { type: 'ollama', url: 'https://example.org' } as AgentProfile;
  const signal = new AbortController().signal;
  const stub = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'success' }) });
  vi.stubGlobal('fetch', stub);
  try {
    await expect(manageModel(p, 'delete', 'demo', signal)).rejects.toThrow();
    p.url = 'http://localhost:11434';
    await expect(manageModel(p, 'pull', '../x', signal)).rejects.toThrow();
    await manageModel(p, 'pull', 'demo:v2', signal);
    expect(stub).toHaveBeenCalledOnce();
    expect(stub).toHaveBeenCalledWith('http://localhost:11434/api/pull', expect.objectContaining({ method: 'POST' }));
  } finally {
    vi.unstubAllGlobals();
  }
});
