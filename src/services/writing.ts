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
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:[’'-][\p{L}\p{M}\p{N}]+)*/gu)?.length ?? 0;
  return { outline, words, characters: Array.from(text).length, paragraphs, minutes: Math.ceil(words / 200) };
}
