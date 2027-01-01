import { expect,test } from 'vitest';
import example from '@/assets/writing.json';
import { parsePack, createDraft } from '@/services/extensions';

test('example creates an outline and outstanding tasks with a local date',() => {
  const pack = parsePack(JSON.stringify(example));
  const doc = {name:'A.md',content:'# Story\n\n## Detail\n\n- [ ] revise\n- [x] done'};
  const draft = createDraft(pack.commands[0]!,doc,'',new Date(2026,1,4));
  expect(draft).toContain('2026-02-04');
  expect(draft).toContain('- Story\n  - Detail');
  expect(draft).toContain('- [ ] revise');
  expect(draft).not.toContain('done');
  expect(createDraft(pack.commands[1]!,doc,'{{document}}')).toContain('{{document}}');
  expect(() => createDraft(pack.commands[1]!,doc,'')).toThrow(/Select/);
});
test('rejects scripts, duplicate commands, unknown substitutions and oversized output',() => {
  const cmd = example.commands[0]!;
  for (const commands of [[cmd,cmd],[{...cmd,script:'ignore'}],[{...cmd,template:'{{files}}'}]]) {
    expect(() => parsePack(JSON.stringify({...example,commands}))).toThrow();
  }
  expect(() => createDraft({...cmd,template:'{{document}}{{document}}'},{name:'x',content:'x'.repeat(1000000)},'')).toThrow(/large/);
});
test('supports only bounded transformation steps',async()=>{
  const {transform}=await import('@/services/transforms');
  expect(transform('b\na\nb',['unique-lines','sort-lines','quote'])).toBe('> a\n> b');
  expect(()=>parsePack(JSON.stringify({...example,commands:[{...example.commands[0],steps:['unknown']}]}))).toThrow();
});

test('WebAssembly has explicit execution and data permissions and only a memory import',async()=>{
  const {default:example}=await import('@/assets/plugin.json');
  const {canRun}=await import('@/services/extensions');
  const {runModule}=await import('@/services/plugin');
  const pack=parsePack(JSON.stringify(example)),cmd=pack.commands[0]!;
  expect(canRun({pack,enabled:true,grants:['execute']},cmd)).toBeFalsy();
  expect(canRun({pack,enabled:true,grants:['execute','selection']},cmd)).toBe(true);
  expect(await runModule(cmd.wasm!,'Χαίρε')).toBe('Χαίρε!');
  await expect(runModule('AGFzbQEAAAA=','x')).rejects.toThrow('memory');
});
test('commands requesting metadata and append need both grants',async()=>{
 const {canRun}=await import('@/services/extensions');
 const pack=parsePack(JSON.stringify({...example,commands:[{...example.commands[0],output:'append',template:'{{properties}}'}]}));
 const cmd=pack.commands[0]!;
 expect(canRun({pack,enabled:true,grants:['properties']},cmd)).toBe(false);
 expect(canRun({pack,enabled:true,grants:['properties','append']},cmd)).toBe(true);
 expect(createDraft(cmd,{name:'story',content:'---\nname: Jane\n---\nsecret'},'')).toBe('{"name":"Jane"}');
});

test('custom workspace views, imports, downloads and edits have distinct grants',async()=>{
 const {canRun}=await import('@/services/extensions');
 const parse=(extra:object)=>parsePack(JSON.stringify({...example,commands:[{id:'sample',label:'Sample',template:'{{document}}',...extra}]}));
 for(const grant of ['workspace','replace','export','file']){
  const pack=parse(grant==='file'?{input:'file'}:{output:grant});
  expect(canRun({pack,enabled:true,grants:['document']},pack.commands[0]!)).toBe(false);
  expect(canRun({pack,enabled:true,grants:['document',grant]},pack.commands[0]!)).toBe(true);
 }
 for(const extra of [{input:'file',output:'replace'},{output:'workspace',steps:['trim']},{output:'export',extension:'exe'},{event:'Saved'}])expect(()=>parse(extra)).toThrow();
});
test('local rules filter events, filenames and text and only copy on save',async()=>{
 const {matchesRule,actions}=await import('@/services/automations');
 const rule={event:'Edited' as const,action:actions[0],filename:'chapter',contains:'todo',enabled:true,message:''};
 const doc={name:'Chapter.md',id:'1',content:'TODO'};
 expect(matchesRule(rule,'Edited',doc)).toBe(true);
 expect(matchesRule(rule,'Saved',doc)).toBe(false);
 expect(matchesRule({...rule,action:actions[2]},'Edited',doc)).toBe(false);
 expect(matchesRule(rule,'Edited',{...doc,content:''})).toBe(false);
});
