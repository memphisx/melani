import { expect, test } from 'vitest';
import { checklist } from '@/services/markdown';
import { changeTask, taskPlan } from '@/services/taskBoard';

test('task moves preserve source structure, dates, hard breaks and nested items', () => {
  const md = '---\ntags: [Home]\n---\n1. [ ] @due(2028-02-29) **First** @doing  \r\n   - [ ] Nested';
  const task = checklist(md)[0]!;
  const plan = taskPlan(task);
  expect(plan).toMatchObject({ title: '**First** @doing', due: '2028-02-29', column: 'To do' });
  const doing = changeTask(md, task, { ...plan, scheduled: '2028-02-27', column: 'In progress' });
  expect(doing).toBe(md.replace('@due', '@doing @scheduled(2028-02-27) @due'));
  const moved = checklist(doing)[0]!;
  expect(changeTask(doing, moved, { column: 'Done', scheduled: '', due: '' })).toBe(md.replace('[ ] @due(2028-02-29)', '[x]'));
  expect(() => changeTask(doing, task, plan)).toThrow();
  expect(() => changeTask(md, task, { ...plan, due: '2027-02-29' })).toThrow();
});

test('recurring tasks advance dates without changing source prose or skipping February',()=>{
  const md = '- [ ] @repeat(monthly) @due(2028-01-31) Review';
  const task = checklist(md)[0]!;
  const next = changeTask(md,task,{...taskPlan(task),column:'Done'});
  expect(next).toBe(md.replace('01-31','02-29'));
  expect(()=>changeTask(md,task,{...taskPlan(task),due:''})).toThrow();
});
