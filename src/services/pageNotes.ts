import { db } from './db';
export interface PageNote { file:string; page:number; text:string; bookmark?:boolean; highlights?:{quote:string;comment:string;pin?:[number,number]}[] }
export function savePageNote(note:PageNote, expected:string | PageNote) {
  return db.transaction('rw',db.pageNotes,async () => {
    const key:[string,number] = [note.file,note.page];
    const existing = await db.pageNotes.get(key);
    const state = (v?:PageNote) => JSON.stringify([v?.text ?? '',!!v?.bookmark,v?.highlights ?? []]);
    if (typeof expected === 'string' ? (existing?.text ?? '') !== expected : state(existing) !== state(expected)) throw new Error('This note changed in another window. Copy your text and reopen the file.');
    if (note.text.trim() || note.bookmark || note.highlights?.length) await db.pageNotes.put(note);
    else await db.pageNotes.delete(key);
  });
}
export async function collectNotes(file:string, name:string) {
  const notes = await db.pageNotes.where('file').equals(file).sortBy('page');
  return ['# '+name,...notes.map(n => '## Page '+n.page+(n.bookmark ? ' ★' : '')+'\n\n'+[n.text,...(n.highlights ?? []).map(h => '> '+h.quote.replaceAll('\n','\n> ')+'\n\n'+h.comment)].filter(Boolean).join('\n\n'))].join('\n\n');
}
