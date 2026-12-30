import { db } from './db';

export async function personalWords() {
  const key = 'melani.personalDictionary';
  const legacy = typeof window !== 'undefined' && window.localStorage.getItem(key);
  if (legacy) {
    const words = JSON.parse(legacy);
    if (!Array.isArray(words) || !words.every(w => typeof w === 'string')) throw new Error('Invalid personal dictionary.');
    await db.words.bulkPut(words.map(word => ({word})));
    localStorage.removeItem(key);
  }
  return db.words.toCollection().primaryKeys();
}
