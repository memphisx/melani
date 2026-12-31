import type { Task } from './markdown';

export const columns = ['To do', 'In progress', 'Done'] as const;
export type Column = typeof columns[number];
export interface Plan { repeat?: string; column: Column; due: string; scheduled: string; title: string }

export function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

// Only interpret consecutive markers directly after the checkbox. Preserve
// everything else, including links, code, trailing hard breaks and subtasks.
export function taskPlan(task: Task): Plan {
  let repeat = '', title = task.label, due = '', scheduled = '', doing = false;
  while (title) {
    const marker = /^@(doing|repeat\((?:daily|weekly|monthly)\)|(?:due|scheduled)\((\d{4}-\d{2}-\d{2})\))(?=\s|$)/.exec(title);
    if (!marker) break;
    const date = marker[2];
    if (date && !validDay(date)) break;
    if (marker[1]!.startsWith('repeat(') && !repeat) repeat = marker[1]!.slice(7,-1);
    else if (marker[1] === 'doing' && !doing) doing = true;
    else if (date && marker[1]!.startsWith('due') && !due) due = date;
    else if (date && marker[1]!.startsWith('scheduled') && !scheduled) scheduled = date;
    else break;
    title = title.slice(marker[0].length).trimStart();
  }
  return { ...(repeat ? {repeat} : {}), title, column: task.checked ? 'Done' : doing ? 'In progress' : 'To do', due, scheduled };
}

export function changeTask(source: string, task: Task, next: Omit<Plan, 'title'>) {
  const pos = task.offset;
  const line = source.slice(pos + 2).split(/\r?\n/, 1)[0]!;
  if (line.trim() !== task.label || !/^\[[ xX]\]$/.test(source.slice(pos - 1, pos + 2))) throw new Error('Refresh the workspace before editing this task.');
  if ((next.scheduled && !validDay(next.scheduled)) || (next.due && !validDay(next.due))) throw new Error('Choose a valid date.');
  const { title } = taskPlan(task);
  if (next.repeat) {
    if (!['daily','weekly','monthly'].includes(next.repeat) || !(next.due || next.scheduled)) throw new Error('Choose a date for recurring tasks.');
    if (next.column === 'Done' && !task.checked) next = {...next, column:'To do',
      scheduled:advance(next.scheduled,next.repeat), due:advance(next.due,next.repeat)};
  }
  const markers = [next.column === 'In progress' && '@doing', next.repeat && '@repeat('+next.repeat+')', next.scheduled && '@scheduled(' + next.scheduled + ')',
    next.due && '@due(' + next.due + ')', title].filter(Boolean).join(' ');
  if (!markers) throw new Error('Give this task a title in its source before removing its last marker.');
  const start = pos + 2 + line.length - line.trimStart().length;
  return source.slice(0, pos) + (next.column === 'Done' ? 'x' : ' ') +
    source.slice(pos + 1, start) + markers + source.slice(start + task.label.length);
}

function advance(value:string, period:string) {
  if (!value) return '';
  const d = new Date(value);
  if (period === 'monthly') {
    const day = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth()+2,0);
    d.setUTCDate(Math.min(day,d.getUTCDate()));
  } else d.setUTCDate(d.getUTCDate()+(period === 'weekly' ? 7 : 1));
  const result = d.toISOString().slice(0,10);
  if (!validDay(result)) throw new Error('Next date is out of range.');
  return result;
}
