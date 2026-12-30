import 'fake-indexeddb/auto';
import { test, expect } from 'vitest';
import { savePageNote, collectNotes } from '@/services/pageNotes';

test('page comments are ordered, file-specific, and reject stale edits',async () => {
  const a = {file:'a',page:10,text:'Later'};
  await savePageNote(a,'');
  await savePageNote({...a,page:2,text:'Earlier'},'');
  await savePageNote({...a,file:'b',text:'Private'},'');
  await expect(savePageNote({...a,text:'Overwrite'},'')).rejects.toThrow('another window');
  expect(await collectNotes('a','Test')).toBe('# Test\n\n## Page 2\n\nEarlier\n\n## Page 10\n\nLater');
  await savePageNote({...a,text:''},'Later');
  expect(await collectNotes('a','Test')).not.toContain('Later');
});
