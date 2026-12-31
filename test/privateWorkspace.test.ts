import { it, expect } from 'vitest';
import { seal, unseal } from '@/services/privateWorkspace';
it('round trips an encrypted workspace and rejects altered or incorrectly unlocked copies', async () => {
  const pages = [
    { name: '文.md', content: 'private text' },
    { name: 'two', content: 'Δύο' },
  ];
  const password = 'test only phrase';
  const bytes = await seal(pages, password);
  expect(new TextDecoder().decode(bytes)).not.toContain('private text');
  expect(await unseal(bytes, password)).toEqual(pages);
  await expect(unseal(bytes, 'incorrect phrase')).rejects.toThrow();
  bytes[bytes.length - 1] = bytes.at(-1)! ^ 1;
  await expect(unseal(bytes, password)).rejects.toThrow();
  await expect(seal(pages, 'short')).rejects.toThrow();
});
