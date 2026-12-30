import { accents } from './greek';
import nspell from 'nspell';
import aff from '../../node_modules/dictionary-en/index.aff?raw';
import dic from '../../node_modules/dictionary-en/index.dic?raw';
import { parseMarkdown } from './markdown';
import type { Nodes } from 'mdast';

const english = nspell(aff,dic);
export function spelling(source: string, personal: string[], mode = 'auto', greek?:Set<string>) {
  const known = new Set(personal.map(w => w.toLowerCase()));
  const issues: {word:string; start:number}[] = [];
  function visit(node: Nodes) {
    if (node.type === 'link' || issues.length >= 100) return;
    if ('children' in node) node.children.forEach(visit);
    if (node.type !== 'text' || !node.position) return;
    const start = node.position.start.offset!;
    const raw = source.slice(start,node.position.end.offset).replace(/\$+[^$\n]+\$+/g,m => ' '.repeat(m.length));
    for (const match of raw.matchAll(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu)) {
      const word = match[0];
      const el = /\p{Script=Greek}/u.test(word);
      if (el ? mode === 'English (US)' || !greek : mode === 'Ελληνικά' || /[^a-zA-Z'’]/.test(word)) continue;
      const normal = word.normalize().toLowerCase();
      if (word.length <= 48 && !known.has(normal) && !(el ? greek?.has(normal) : english.correct(word.replaceAll('’',"'")))) {
        issues.push({word,start:start+match.index});
        if (issues.length >= 100) break;
      }
    }
  }
  visit(parseMarkdown(source));
  return issues;
}
export const suggestions = (word:string, greek?:Set<string>) => greek && /\p{Script=Greek}/u.test(word) ? accents(word,greek) : english.suggest(word).slice(0,6);
