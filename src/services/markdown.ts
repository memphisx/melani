import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import type { Root } from 'mdast';

export const parseMarkdown = (md: string): Root => fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });

export interface Task { offset: number; checked: boolean; label: string }

export function checklist(text: string, tree?: Root) {
  const tasks: Task[] = [];
  if (!/\[[ xX]\]/.test(text)) return tasks;
  // Only GFM task items count. Code samples and escaped markers stay untouched.
  function visit(node: import('mdast').Nodes) {
    const start = node.position?.start.offset;
    if (node.type === 'listItem' && typeof node.checked === 'boolean' && start !== undefined) {
      const marker = /^(?:[-+*]|\d+[.)])[ \t]+\[[ xX]\]/.exec(text.slice(start));
      if (marker) {
        const offset = start + marker[0].length - 2;
        const label = text.slice(offset + 2).split(/\r?\n/, 1)[0]!.trim();
        tasks.push({ offset, checked: node.checked, label });
      }
    }
    if ('children' in node) node.children.forEach(visit);
  }
  visit(tree ?? parseMarkdown(text));
  return tasks;
}

export function toggleTask(text: string, task: Task) {
  const i = task.offset;
  if (!/^\[[ xX]\]$/.test(text.slice(i - 1, i + 2))) return text;
  return text.slice(0, i) + (task.checked ? ' ' : 'x') + text.slice(i + 1);
}
