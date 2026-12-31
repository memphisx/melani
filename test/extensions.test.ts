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
