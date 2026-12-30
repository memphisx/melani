import { gunzipSync,strFromU8 } from 'fflate';
let lexicon: Promise<Set<string>> | undefined;
export function greekWords() {
  return lexicon ??= load().catch(e => { lexicon=undefined; throw e; });
}
async function load() {
  const dev = import.meta.env.DEV;
  const result = await fetch(dev ? '/node_modules/dictionary-el/index.dic' : './assets/greek.bin');
  if (!result.ok) throw new Error('Greek dictionary unavailable');
  const text = dev ? await result.text() : strFromU8(gunzipSync(new Uint8Array(await result.arrayBuffer())));
  const words = new Set<string>();
  for (const line of text.matchAll(/^[^/\r\n]+/gm)) words.add(line[0].normalize().toLowerCase());
  return words;
}
export function accents(word:string, words:Set<string>) {
  const plain = word.normalize('NFD').replaceAll('\u0301','').normalize();
  const variants = [plain];
  for (const m of plain.matchAll(/[αεηιουωΑΕΗΙΟΥΩ]/g))
    variants.push((plain.slice(0,m.index+1)+'\u0301'+plain.slice(m.index+1)).normalize());
  return variants.filter(v => words.has(v.toLowerCase()));
}
