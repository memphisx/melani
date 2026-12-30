import { expect,test,vi } from 'vitest';
import { newerStable, stableRelease } from '@/services/releases';
test('compare stable release tags numerically and handle beta upgrades',() => {
  expect(newerStable('0.9.0','v0.10.0')).toBe(true);
  expect(newerStable('1.0.0-beta.3','v1.0.0')).toBe(true);
  expect(newerStable('1.0.0','v1.0.0')).toBe(false);
  expect(newerStable('1.0.0','v0.99.0')).toBe(false);
  expect(() => newerStable('1.0.0','v1.0.1-beta.1')).toThrow();
});

test('stable release checks omit credentials and handle unavailable GitHub',async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({tag_name:'v1.2.3'}))
    .mockResolvedValueOnce(new Response(null,{status:503}));
  vi.stubGlobal('fetch',request);
  try {
    await expect(stableRelease('1.0.0')).resolves.toBe('v1.2.3');
    expect(request).toHaveBeenCalledWith('https://api.github.com/repos/memphisx/melani/releases/latest',
      expect.objectContaining({credentials:'omit',referrerPolicy:'no-referrer'}));
    await expect(stableRelease('1.0.0')).rejects.toThrow('503');
  } finally {
    vi.unstubAllGlobals();
  }
});
