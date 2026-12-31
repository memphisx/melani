import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { copies, retain, archive, parsePreferences } from '@/services/localCopies';
test('limits copies, coalesces scheduled writes and preserves same-name drafts', async () => {
  const bytes = archive(
    [
      { name: 'a', content: 'one' },
      { name: 'a', content: 'two' },
    ],
    '{}',
  );
  const files = unzipSync(bytes);
  expect(strFromU8(files['drafts/2-a.md']!)).toBe('two');
  expect(Object.keys(files)).toHaveLength(3);
  for (let time = 1; time <= 9; time++) await retain({ time, bytes, name: 'copy' }, 0);
  await retain({ time: 10, bytes, name: 'later' }, 10);
  expect(await copies.orderBy('time').primaryKeys()).toEqual([3, 4, 5, 6, 7, 8, 9]);
});
test('portable preferences cannot change project access or assistant permissions', () => {
  const prefs = {
    format: 'melani-preferences-1',
    viewMode: 'split',
    tabsAt: 'top',
    pageLayout: 'page',
    paperSize: 'A4',
    dark: 'auto',
    fontSize: 15,
    customStyle: false,
    outlinePinned: false,
    wordGoal: 0,
    typewriter: true,
    aiEnabled: true,
    projectAgents: { test: {} },
  };
  const imported = parsePreferences(JSON.stringify(prefs));
  expect(imported.typewriter).toBe(true);
  expect(imported).not.toHaveProperty('aiEnabled');
  expect(imported).not.toHaveProperty('projectAgents');
  expect(() => parsePreferences(JSON.stringify({ ...prefs, fontSize: -1 }))).toThrow();
});
