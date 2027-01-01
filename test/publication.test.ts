import { expect, test } from 'vitest';
import { catalog, compile, defaults, readBook, writeBook } from '@/services/publication';
import { indexEntry } from '@/services/knowledge';
import { toHtml } from '@/services/export';

test('a portable manuscript respects selections, reference sheets and chapter-local citations', () => {
  const page = (name: string, content: string) => indexEntry({ name, content, id: '/root/' + name });
  const { chapters, files } = catalog([page('A.md', '# Start\n\n[[B]] [^cite-1]\n\n[^cite-1]: First source'),
    page('B.md', '# End\n\nFinal [^cite-1]\n\n[^cite-1]: Second source'),
    page('A.research.md', 'Secret'), page('Characters/test.md', 'Secret'), page('X.md', '---\npublish: false\n---\nSecret')], '/root');
  const book = readBook(writeBook({ ...defaults(), chapters }));
  const result = compile(book, files);
  expect(result.count).toBe(2);
  expect(result.content).not.toContain('Secret');
  expect(result.content).toContain('Chapter 2');
  expect(toHtml(result.content, 'T', 'A4', false)).toMatch(/First source.*Second source/s);
  files.delete('A.md');
  expect(compile(book, files).content).toBe('');
  expect(() => readBook('title: A\nchapters: [../private.md]')).toThrow();
});

test('a large book resolves references against the reordered manuscript once per compilation', () => {
  const pages = Array.from({ length:500 }, (_,i) => indexEntry({
    name:'Island'+i+'.md', id:'/root/Island'+i+'.md', content:'# Island '+i+'\n\nSee [[Island'+((i+1)%500)+']].',
  }));
  const {chapters,files} = catalog(pages,'/root');
  const result = compile({...defaults(),chapters:chapters.reverse()},files);
  expect(result.count).toBe(500);
  expect(result.content).toMatch(/^# Island 499\s+See Chapter 500\./);
  expect(result.content).toMatch(/# Island 0\s+See Chapter 499\.$/);
});

test('a chapter index follows the manuscript order and skips hidden material and code',()=>{
 const page=(name:string,content:string)=>indexEntry({name,id:'/root/'+name,content});
 const {chapters,files}=catalog([
   page('A.md','---\ntitle: hidden\n---\n# First\n\nNew **York** and York. [[B]] [[Lost]]\n\n`hidden`'),
   page('B.md','# Second\n\nYorkshire. ΝΗΣΟΣ. [[A]]'),
   page('A.notes.md','hidden')
 ],'/root');
 const book=readBook(writeBook({...defaults(),chapters:chapters.reverse(),chapterLabel:'Kapitel',indexTitle:'Register',indexTerms:'York\nNew York\nνησος\nHidden\nyork'}));
 const result=compile(book,files);
 expect(result.content).toContain('Kapitel 1 [[Lost]]');
 expect(result.content).toContain('# Register');
 expect(result.content).toContain('- New York — 2');
 expect(result.content).toContain('- York — 2');
 expect(result.content).toContain('- νησος — 1');
 expect(result.unused).toEqual(['Hidden']);
 expect(result.unresolved).toEqual(['A.md → Lost']);
 expect(result.words).toBe(compile({...book,indexTerms:''},files).words);
});

test('manual index markers join the book index once while legacy exports keep heading locators',()=>{
  const content='# Coast\n\n{{index:Harbour}} and {{index:Ship}}. See [[B]].';
  const {files,chapters}=catalog([indexEntry({id:'/root/A.md',name:'A.md',content})],'/root');
  const book={...defaults(),chapters};
  expect(compile(book,files).content).toBe(content);
  const result=compile({...book,indexTerms:'Ship'},files);
  expect(result.content).toContain('Harbour and Ship. See [[B]].');
  expect(result.content).toContain('Ship — 1');
  expect(result.content).toContain('Harbour — 1');
  expect(result.content).not.toContain('{{index:');
});

test('reusable print layouts omit running text and manuscript metadata',async()=>{
  const {layoutFile,readLayout,printLayouts}=await import('@/services/publication');
  const book={...defaults(),...printLayouts.Paperback,author:'Private name',chapters:[{path:'draft.md',include:true,part:''}]};
  const file=layoutFile({...book,style:{...book.style,header:'Private name',footer:'Private footer'}});
  expect(file).not.toMatch(/Private|draft\.md|chapters/);
  expect(readLayout(file)).toEqual(printLayouts.Paperback);
  expect(()=>readLayout(writeBook(book))).toThrow();
});
