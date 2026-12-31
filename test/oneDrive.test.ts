import { expect, it } from 'vitest';
import { graphUrl, supported } from '../src/services/oneDrive';
it('keeps Graph requests on the signed-in drive and imports only supported files', () => {
  const url = 'https://graph.microsoft.com/v1.0/me/drive/root/children';
  expect(graphUrl(url)).toBe(url);
  expect(() => graphUrl('https://example.org')).toThrow();
  expect(supported('file.docx')).toBe(true);
  expect(supported('slide.PPTX')).toBe(true);
  expect(supported('macro.docm')).toBe(false);
});
