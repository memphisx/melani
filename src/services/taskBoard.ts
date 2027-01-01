import type { Task } from './markdown';

export const columns = ['To do', 'In progress', 'Done'] as const;
export type Column = typeof columns[number];
export interface Plan { key?:string; parent?:string; after?:string[]; milestone?:boolean; repeat?: string; column: Column; due: string; scheduled: string; title: string }

export function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
}

// Only interpret consecutive markers directly after the checkbox. Preserve
// everything else, including links, code, trailing hard breaks and subtasks.
export function taskPlan(task: Task): Plan {
  let repeat = '', title = task.label, due = '', scheduled = '', doing = false;
  const meta:Partial<Plan>={};
  while (title) {
    const tag=/^@(milestone|(?:id|parent)\([\w-]{1,48}\)|after\([\w-]+(?:,[\w-]+)*\))(?=\s|$)/.exec(title);
    if(tag){
      const name=tag[1]!,value=name.slice(name.indexOf('(')+1,-1);
      if(name==='milestone')meta.milestone=true;
      if(name.startsWith('id('))meta.key=value;
      if(name.startsWith('after('))meta.after=value.split(',');
      if(name.startsWith('parent('))meta.parent=value;
      title=title.slice(tag[0].length).trimStart();continue;
    }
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
  return { ...meta,...(repeat ? {repeat} : {}), title, column: task.checked ? 'Done' : doing ? 'In progress' : 'To do', due, scheduled };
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
  const markers = [next.key&&'@id('+next.key+')',next.parent&&'@parent('+next.parent+')',next.after?.length?'@after('+next.after.join(',')+')':'',next.milestone&&'@milestone',next.column === 'In progress' && '@doing', next.repeat && '@repeat('+next.repeat+')', next.scheduled && '@scheduled(' + next.scheduled + ')',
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

export function validatePlan(plans:Plan[],plan:Plan){
 const unique=new Map<string,Plan>();
 for(const p of plans)if(p.key){
  if(!/^[\w-]{1,48}$/.test(p.key)||unique.has(p.key))throw Error('Use unique task IDs with letters, numbers, underscores or hyphens.');
  unique.set(p.key,p);
 }
 if(plan.scheduled&&plan.due&&plan.due<plan.scheduled)throw Error('The deadline precedes the start.');
 const pending=new Set<Plan>(),seen=new Set<Plan>();
 function visit(p:Plan){
  if(pending.has(p))throw Error('Circular task relationship.');
  if(seen.has(p))return;
  pending.add(p);
  for(const key of [p.parent,...(p.after??[])]){
   if(!key)continue;
   const other=unique.get(key);
   if(!other)throw Error('Unknown task ID '+key);
   visit(other);
  }
  pending.delete(p);seen.add(p);
 }
 plans.forEach(visit);
}
export function moveDates(plan:Plan,days:number){
 const shift=(value:string)=>value?new Date(Date.parse(value)+days*86400000).toISOString().slice(0,10):'';
 return {...plan,scheduled:shift(plan.scheduled),due:shift(plan.due)};
}
export function criticalTasks(plans:Plan[]){
 const byKey=new Map(plans.map(p=>[p.key,p])),memo=new Map<Plan,{days:number;chain:Plan[]}>(),active=new Set<Plan>();
 function visit(p:Plan):{days:number;chain:Plan[]}{
  if(memo.has(p))return memo.get(p)!;
  if(active.has(p))return {days:0,chain:[]};
  active.add(p);
  let best={days:0,chain:[] as Plan[]};
  for(const key of p.after??[]){
   const prior=byKey.get(key);if(!prior)continue;
   const v=visit(prior);if(v.days>best.days)best=v;
  }
  active.delete(p);
  const duration=p.milestone?0:Math.max(1,1+((Date.parse(p.due)-Date.parse(p.scheduled))/86400000||0));
  const result={days:duration+best.days,chain:[...best.chain,p]};
  memo.set(p,result);return result;
 }
 return new Set(plans.filter(p=>p.after?.length).map(visit).sort((a,b)=>b.days-a.days)[0]?.chain??[]);
}
