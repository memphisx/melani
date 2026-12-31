import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { projectSearch, forgetProject } from '@/services/agents/projectSearch';
it('ranks across files and reuses only current vectors for this model and project', async () => {
  const fetch = vi.fn(async (_url, opts) =>
    Response.json({ embeddings: JSON.parse(opts.body).input.map((x: string) => (x === 'other' ? [0, 1] : [1, 0])) }),
  );
  vi.stubGlobal('fetch', fetch);
  let a = 'other';
  const run = (paths = ['a', 'b'], model = 'm') =>
    projectSearch(
      '/book',
      paths,
      async (p) => (p === 'a' ? a : 'match'),
      'lookup',
      model,
      new AbortController().signal,
      () => {},
    );
  try {
    expect((await run())[0]?.path).toBe('b');
    await run();
    expect(fetch).toHaveBeenCalledTimes(4);
    a = 'new';
    await run(['a']);
    expect(fetch).toHaveBeenCalledTimes(6);
    await run();
    expect(fetch).toHaveBeenCalledTimes(8);
    await run(['a'], 'new model');
    expect(fetch).toHaveBeenCalledTimes(10);
    await forgetProject('/book');
    await run();
    expect(fetch).toHaveBeenCalledTimes(13);
  } finally {
    vi.unstubAllGlobals();
  }
});
