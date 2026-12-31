import { expect, it } from 'vitest';
import { importCanvas, exportCanvas } from '@/services/canvasLayout';
it('transfers grouped layouts without leaking paths or resolving ambiguous names', () => {
  const text = exportCanvas({
    cards: [
      { id: '/home/private/a', name: 'a.md', x: 1, y: 10, group: 'Book' },
      { id: 'old', name: 'b.md', x: 100, y: 0 },
    ],
    edges: [['old', '/home/private/a']],
  });
  expect(text).not.toContain('/home/private');
  const b = importCanvas(text, [
    { name: 'a.md', id: 'new' },
    { name: 'b.md', id: 'b1' },
    { name: 'b.md', id: 'b2' },
  ]);
  expect(b.cards[0]).toMatchObject({ id: 'new', group: 'Book' });
  expect(b.edges).toEqual([[b.cards[1]!.id, 'new']]);
  expect(['b1', 'b2']).not.toContain(b.cards[1]!.id);
  expect(() => importCanvas(text.replace('"x":1', '"x":-1'), [])).toThrow();
});
it('preserves vector marks and labels without linking shapes to file names',()=>{
 const encoded=exportCanvas({cards:[{id:'a',shape:'Oval',name:'One',x:0,y:4},{id:'b',name:'Two',x:5,y:5}],edges:[['a','b','next']],strokes:['1,2 3,4']});
 const board=importCanvas(encoded,[{name:'One',id:'document'}]);
 expect(board.cards[0]?.id).not.toBe('document');
 expect(board.edges[0]?.[2]).toBe('next');
 expect(board.strokes).toEqual(['1,2 3,4']);
});
