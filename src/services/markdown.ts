import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import type { Root } from 'mdast';

// Require a mapping key so a leading slide separator alone stays Markdown.
export function frontMatter(md: string) {
  if (!/^\uFEFF?---[ \t]*\r?\n/.test(md)) return '';
  const match = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(md);
  if (!match) return '';
  const first = match[1]!.split(/\r?\n/).find(line => line.trim() && !line.trimStart().startsWith('#'));
  return first && /^[^#\s][^\r\n]*:(?:[ \t]|$)/.test(first) ? match[0] : '';
}

export function parseMarkdown(md: string): Root {
  const header = frontMatter(md);
  // Preserve offsets used by tasks, images, headings and reference edits.
  if (header) md = header.replace(/[^\r\n]/g, ' ') + md.slice(header.length);
  return fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
}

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
