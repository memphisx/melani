import { db } from './db';
export interface PageNote { file:string; page:number; text:string; bookmark?:boolean; highlights?:{quote:string;comment:string}[] }
export function savePageNote(note:PageNote, expected:string) {
  return db.transaction('rw',db.pageNotes,async () => {
    const key:[string,number] = [note.file,note.page];
    if (((await db.pageNotes.get(key))?.text ?? '') !== expected) throw new Error('This note changed in another window. Copy your text and reopen the file.');
    if (note.text.trim() || note.bookmark || note.highlights?.length) await db.pageNotes.put(note);
    else await db.pageNotes.delete(key);
  });
}
export async function collectNotes(file:string, name:string) {
  const notes = await db.pageNotes.where('file').equals(file).sortBy('page');
  return ['# '+name,...notes.map(n => '## Page '+n.page+'\n\n'+n.text)].join('\n\n');
}
