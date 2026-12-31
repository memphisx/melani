import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import { saveRevision, openRevision, removePrivateHistory, revisionLabels } from '@/services/privateHistory';
it('recovers distinct encrypted revisions without exposing document labels', async () => {
  const password = 'temporary test password';
  const pages = [{ name: 'Private title', content: 'First' }];
  const a = await saveRevision('sample', pages, password);
  pages[0]!.content = 'Second';
  const b = await saveRevision('sample', pages, password);
  expect(JSON.stringify(await revisionLabels())).not.toContain('Private title');
  expect((await openRevision(a, password)).pages[0]?.content).toBe('First');
  expect((await openRevision(b, password)).pages[0]?.content).toBe('Second');
  await expect(openRevision(b, 'bad password')).rejects.toThrow();
  await removePrivateHistory('sample');
  expect(await revisionLabels()).toEqual([]);
});
