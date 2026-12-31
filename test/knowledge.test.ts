import { expect, it } from 'vitest';
import { connections, inCollection, indexEntry, linkIssues, matches } from '@/services/knowledge';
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

it('reports missing and ambiguous references once per source and ignores examples and self-links', () => {
  const source = page('Report.md', '# Report\n\n[[Report]] [[Missing]] [[Missing]] [[TRAVEL]] [[Πόλη]]\n\n~~~\n[[Example]]\n~~~');
  const a = page('Travel.md', '# Travel');
  const b = page('Other.md', '# Travel');
  const destination = page('Πόλη.md', '# Πόλη');
  expect(linkIssues([source, a, b, destination])).toEqual([
    { source, label: 'Missing', candidates: [] },
    { source, label: 'TRAVEL', candidates: [a,b] },
  ]);
  expect(linkIssues([source, a, destination, page('Missing.md','')])).toEqual([]);
});

it('combines typed properties, YAML tags and project-relative folders with path boundaries', () => {
  const md = '---\ntags:\n  - Coast\n  - Θάλασσα\nreviewed: false\n---\n# Chapter\n\n#prose';
  const chapter = page('C:\\Project\\Chapters\\01.md', md);
  const filter = { name: 'WIP', tag: '#ΘΆΛΑΣΣΑ', folder: 'Chapters', property: 'Reviewed', value: 'false' };
  expect(matches(chapter, '#coast #prose')).toBe(true);
  expect(inCollection(chapter, filter, 'C:/Project')).toBe(true);
  expect(inCollection(chapter, { ...filter, folder: 'Chap' }, 'C:/Project')).toBe(false);
  expect(inCollection(chapter, { ...filter, value: 'true' }, 'C:/Project')).toBe(false);
  expect(inCollection(chapter, { ...filter, value: '' }, 'C:/Project')).toBe(true);
});

it('uses only current page content and bounds retained index entries',async()=>{
  const {pageCache}=await import('@/services/knowledge');
  const cache=pageCache(2,10);
  const entry={id:'a',name:'a.md',content:'hello'};
  const first=cache.read(entry);
  expect(cache.read(entry)).toBe(first);
  expect(cache.read({...entry,content:'next'}).plain).toBe('next');
  const latest=cache.read(entry);
  cache.read({...entry,id:'b',content:'bigger'});
  expect(cache.read(entry)).not.toBe(latest);
  cache.clear();
  expect(cache.read(entry)).not.toBe(first);
});

it.runIf(process.env.MELANI_PROFILE==='1')('profiles repeated indexing and cross-references',async()=>{
  const {pageCache}=await import('@/services/knowledge');
  const entries=Array.from({length:500},(_,i)=>({id:String(i),name:i+'.md',
    content:'# Chapter '+i+'\n\n[[Chapter '+((i+1)%500)+']]\n\n'+('One paragraph of text. '.repeat(60))+'\n\n- [ ] Task'}));
  const cache=pageCache();
  for(const pass of ['cold','repeat']){
    const heap=process.memoryUsage().heapUsed, start=performance.now();
    const pages=entries.map(cache.read);
    const parsed=performance.now();
    expect(linkIssues(pages)).toEqual([]);
    console.log(pass,{indexMs:Math.round(parsed-start),linksMs:Math.round(performance.now()-parsed),
      heapDeltaMiB:Math.round((process.memoryUsage().heapUsed-heap)/1048576)});
  }
},30000);
