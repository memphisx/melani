import { diff_match_patch } from 'diff-match-patch';
import type { Quote } from './anchor';
import { db } from './db';

export interface Credit { author:string; time:number }
export interface Decision extends Credit { action:'Accepted'|'Rejected'; line:number }
export interface Thread extends Quote { credits?:(Credit|null)[]; id: string; resolved: boolean; messages: string[] }
export interface DraftVersion { id: string; name: string; body: string; base: string; branch: boolean }
export interface Review {
  decisions?:Decision[]; path: string; revision: number; baseline: string | null; threads: Thread[]; versions: DraftVersion[];
}
export function emptyReview(path: string): Review {
  return { path, revision: 0, baseline: null, threads: [], versions: [] };
}
export function saveReview(next: Review) {
  const data = JSON.parse(JSON.stringify(next)) as Review;
  return db.transaction('rw', db.reviews, async () => {
    const previous = await db.reviews.get(data.path);
    if ((previous?.revision ?? 0) !== data.revision) throw new Error('Review changed in another window. Reopen Review.');
    data.revision++;
    await db.reviews.put(data);
    return data;
  });
}
export interface Change { oldStart: number; newStart: number; removed: string; added: string }
export function changes(before: string, after: string) {
  const dmp = new diff_match_patch();
  const diff = dmp.diff_main(before, after);
  dmp.diff_cleanupSemantic(diff);
  const result: Change[] = [];
  let oldStart = 0, newStart = 0;
  let current: Change | undefined;
  for (const [op, text] of diff) {
    if (!op) current = undefined;
    else {
      if (!current) {
        current = { oldStart, newStart, removed: '', added: '' };
        result.push(current);
      }
      if (op < 0) current.removed += text;
      else current.added += text;
    }
    if (op !== 1) oldStart += text.length;
    if (op !== -1) newStart += text.length;
  }
  return result;
}
export function decide(source: string, item: Change, accept: boolean) {
  const start = accept ? item.oldStart : item.newStart;
  const from = accept ? item.removed : item.added;
  const to = accept ? item.added : item.removed;
  if (source.slice(start, start + from.length) !== from) throw new Error('The draft changed. Review the latest text.');
  return source.slice(0, start) + to + source.slice(start + from.length);
}
export function packageReview(review: Review, content: string) {
  const { baseline, threads, decisions } = review;
  return JSON.stringify({ format: 'melani-review-1', baseline, threads, content, decisions });
}
export function readReview(text: string) {
  const data = JSON.parse(text);
  const bad = new Error('Invalid Melani review package.');
  if (data?.format !== 'melani-review-1' || typeof data.content !== 'string' ||
    (data.baseline !== null && typeof data.baseline !== 'string') || !Array.isArray(data.threads)) throw bad;
  function credit(v: Credit) {
    if (!v || typeof v.author !== 'string' || !v.author.trim() || v.author.length > 80 ||
        !Number.isSafeInteger(v.time) || v.time < 0 || v.time > 8640000000000000) throw bad;
    return {author:v.author,time:v.time};
  }
  if (data.decisions !== undefined && !Array.isArray(data.decisions)) throw bad;
  const decisions:Decision[] = (data.decisions ?? []).map((d:Decision) => {
    if (!d || !['Accepted','Rejected'].includes(d.action) || !Number.isSafeInteger(d.line) || d.line < 1) throw bad;
    return {...credit(d),line:d.line,action:d.action};
  });
  const threads = data.threads.map((t: Thread) => {
    if (!t || !Number.isSafeInteger(t.start) || t.start < 0 || typeof t.resolved !== 'boolean' ||
      !Array.isArray(t.messages) || !t.messages.length || ![t.exact,t.prefix,t.suffix,...t.messages].every(v => typeof v === 'string')) throw bad;
    const { exact, prefix, suffix, start, resolved, messages } = t;
    if (t.credits !== undefined && (!Array.isArray(t.credits) || t.credits.length !== messages.length)) throw bad;
    const credits = t.credits?.map(c => c === null ? null : credit(c)) ?? messages.map(() => null);
    return { id: crypto.randomUUID(), credits, exact, prefix, suffix, start, resolved, messages };
  }) as Thread[];
  return { content: data.content as string, decisions, baseline: data.baseline as string | null, threads };
}

import {mergeParts} from './merge';
export function consolidate(packages:ReturnType<typeof readReview>[]){
 const baseline=packages[0]?.baseline;
 if(baseline==null||packages.length<2||packages.some(p=>p.baseline!==baseline))throw Error('Choose at least two tracked reviews with the same accepted baseline.');
 let content=baseline,conflicts=0;
 const threads=new Map<string,Thread>(),decisions=new Map<string,Decision>();
 for(const p of packages){
  content=mergeParts(content,baseline,p.content).map(part=>{
    if(part.text!==null)return part.text;
    conflicts++;
    return ['<<<<<<< Earlier reviews',part.options[0],'=======',part.options[2],'>>>>>>> Incoming review',''].join('\n');
  }).join('');
  for(const t of p.threads){
   const key=JSON.stringify([t.start,t.exact,t.prefix,t.suffix,t.messages[0],t.credits?.[0]]);
   const previous=threads.get(key);
   if(!previous){threads.set(key,structuredClone(t));continue}
   previous.resolved&&=t.resolved;
   for(const [i,text] of t.messages.entries()){
    const credit=t.credits?.[i]??null;
    if(previous.messages.some((m,j)=>m===text&&JSON.stringify(previous.credits?.[j]??null)===JSON.stringify(credit)))continue;
    previous.credits??=previous.messages.map(()=>null);
    previous.messages.push(text);previous.credits.push(credit);
   }
  }
  for(const d of p.decisions)decisions.set(JSON.stringify(d),d);
 }
 return {content,baseline,threads:[...threads.values()],decisions:[...decisions.values()].sort((a,b)=>a.time-b.time),conflicts};
}
