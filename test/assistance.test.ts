import {it,expect,vi} from 'vitest';
import {accepted, retrieve, instructions} from '@/services/agents/assistance';
it('applies a reviewed range only against its original revision',()=>{
  const p={id:'1',agent:'a',root:null,doc:'d',name:'n',start:1,end:2,before:'abc',replacement:'x'};
  expect(accepted(p,'abc')).toBe('axc');
  expect(()=>accepted(p,'abd')).toThrow();
  expect(instructions('editor','British English')).toContain('British English');
});
it('ranks an excerpt by cosine similarity with a local model',async()=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({embeddings:[[1,0],[1,8],[1,0]]})));
  try {
    const rows=await retrieve('a'.repeat(1500)+'second','query','test',new AbortController().signal);
    expect(rows[0]?.text).toBe('second');
  } finally {vi.unstubAllGlobals();}
});
