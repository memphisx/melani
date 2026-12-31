import { it, expect } from 'vitest';
import { calculated, summaryValues } from '@/services/collectionMath';
import { indexEntry } from '@/services/knowledge';
it('uses typed nested fields and indexes related documents', () => {
  const page = indexEntry({
    id: 'a',
    name: 'a.md',
    content: '---\nitem:\n  cost: 5\n  count: 4\nowner: "[[Alice]]"\n---\n# Draft',
  });
  expect(calculated(page, '{item.cost} * {item.count}')).toBe('20');
  expect(page.links).toContain('alice');
  expect(summaryValues(['20', '10', ''])).toBe('Sum 30 · Average 15');
});
