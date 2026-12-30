import { expect, it } from 'vitest';
import { connections, indexEntry, matches } from '@/services/knowledge';
const page = (name: string, content: string) => indexEntry({ id: name, name, content });

it('recognises Unicode titles, escaped punctuation and whole mentions outside code', () => {
  const doc = page('A+B.md', '# Αθήνα\n\n[[Travel]] #Πόλη');
  const note = page('Travel.md', '[[Αθήνα]] and A+B');
  const code = page('Example.md', 'XA+B \x60[[A+B]]\x60\n\n~~~\n#Πόλη\n~~~');
  const duplicate = page('Other.md', '# Travel');
  const links = connections([doc,note,code,duplicate], doc);
  expect(links.incoming).toEqual([note]);
  expect(links.outgoing).toEqual([note,duplicate]);
  expect(links.neighbours).toEqual([note,duplicate]);
  expect(links.mentions).toEqual([note]);
  expect(matches(doc, '#πόλη TRAVEL')).toBe(true);
  expect(matches(doc, '#πόλ')).toBe(false);
  expect(matches(code, '#πόλη')).toBe(false);
  expect(matches(code, 'XA+B')).toBe(true);
});
