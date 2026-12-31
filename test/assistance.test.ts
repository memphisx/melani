import { it, expect, vi } from 'vitest';
import { accepted, retrieve, instructions } from '@/services/agents/assistance';
it('applies a reviewed range only against its original revision', () => {
  const p = { id: '1', agent: 'a', root: null, doc: 'd', name: 'n', start: 1, end: 2, before: 'abc', replacement: 'x' };
  expect(accepted(p, 'abc')).toBe('axc');
  expect(() => accepted(p, 'abd')).toThrow();
  expect(instructions('editor', 'British English')).toContain('British English');
});
it('ranks an excerpt by cosine similarity with a local model', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      Response.json({
        embeddings: [
          [1, 0],
          [1, 8],
          [1, 0],
        ],
      }),
    ),
  );
  try {
    const rows = await retrieve('a'.repeat(1500) + 'second', 'query', 'test', new AbortController().signal);
    expect(rows[0]?.text).toBe('second');
  } finally {
    vi.unstubAllGlobals();
  }
});
it('accepts disjoint suggestions on the same baseline and rejects overlapping edits', async () => {
  const { afterApproval } = await import('@/services/agents/assistance');
  const first = {
    id: '1',
    agent: 'a',
    root: null,
    doc: 'd',
    name: 'n',
    start: 0,
    end: 1,
    before: 'abc',
    replacement: 'long',
  };
  const other = { ...first, id: '2', start: 2, end: 3, replacement: 'C' };
  const overlap = { ...first, id: '3', end: 2 };
  const next = accepted(first, 'abc');
  const remaining = afterApproval([first, other, overlap], first, next);
  expect(accepted(remaining[0]!, next)).toBe('longbC');
  expect(() => accepted(remaining[1]!, next)).toThrow();
});
