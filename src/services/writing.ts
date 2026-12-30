import type { Nodes } from 'mdast';
import { parseMarkdown } from './markdown';

export interface Heading { label: string; depth: number; offset: number }
export function writingStats(source: string) {
  const outline: Heading[] = [];
  const parts: string[] = [];
  let paragraphs = 0;
  function visit(n: Nodes): string {
    if (n.type === 'text' || n.type === 'inlineCode') return n.value;
    if (n.type === 'break') return '\n';
    if (!('children' in n)) return '';
    const text = n.children.map(visit).join('');
    if (n.type === 'heading') {
      outline.push({ label: text || 'Untitled heading', depth: n.depth, offset: n.position!.start.offset! });
    }
    if (n.type === 'paragraph') paragraphs++;
    if (n.type === 'paragraph' || n.type === 'heading' || n.type === 'tableCell') parts.push(text);
    return text;
  }
  visit(parseMarkdown(source.replace(/\r\n?/g, '\n')));
  const text = parts.join('\n');
  const tokens = text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
  const words = tokens.length;
  return { outline, words, insights: () => insights(tokens, parts), characters: Array.from(text).length, paragraphs, minutes: Math.ceil(words / 200) };
}

function insights(tokens: string[], parts: string[]) {
  const counts = new Map<string, number>();
  let characters = 0;
  for (const token of tokens) {
    const word = token.normalize().toLowerCase();
    const length = Array.from(word.replace(/[^\p{L}\p{N}]/gu, '')).length;
    characters += length;
    if (length >= 4) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const frequent = [...counts].filter(([, count]) => count >= 3)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6);
  const sentences = parts.reduce((sum, part) =>
    sum + part.split(/[.!?。！？]+(?:\s+|$)/u).filter(s => /[\p{L}\p{N}]/u.test(s)).length, 0);
  const average = sentences ? tokens.length / sentences : 0;
  // Automated Readability Index is an English-language estimate. Avoid scoring short samples.
  const grade = tokens.length >= 100 && sentences && tokens.every(t => !/[^\p{Script=Latin}\p{M}\d’'-]/u.test(t))
    ? Math.max(1, Math.round(4.71 * characters / tokens.length + 0.5 * average - 21.43)) : null;
  return { frequent, average: Math.round(average * 10) / 10, grade };
}
