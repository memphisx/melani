import { it, expect, vi } from 'vitest';
import { checkGrammar } from '@/services/grammar';
it('only checks with loopback and discards out-of-range replacements', async () => {
  const match = { offset: 3, length: 1, message: 'Typo', replacements: [{ value: 'a' }] };
  const fetch = vi.fn().mockResolvedValue(Response.json({ matches: [match, { ...match, offset: 5 }] }));
  vi.stubGlobal('fetch', fetch);
  try {
    expect(await checkGrammar('🥝 b', new AbortController().signal)).toEqual([{ ...match, replacements: ['a'] }]);
    expect(fetch).toHaveBeenCalledWith(
      'http://127.0.0.1:8081/v2/check',
      expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
    );
  } finally {
    vi.unstubAllGlobals();
  }
});
