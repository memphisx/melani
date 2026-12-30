import { db, type QuickNote } from './db';
import { parseMarkdown } from './markdown';
import { splitTarget } from './wiki';
import { noteTitle } from './notes';

const fold = (value: string) => value.normalize().toLowerCase();
type Range = { from: number; to: number };
const same = (a: QuickNote, b: QuickNote) =>
  a.id === b.id && a.content === b.content && a.updatedAt === b.updatedAt && a.pinned === b.pinned;

// Replace only the title text. Keep blank lines, Markdown heading markers and CRLF.
function titleRange(content: string) {
  const start = content.length - content.trimStart().length;
  const line = content.slice(start).split(/\r?\n/, 1)[0]!;
  const prefix = /^#{1,6}[ \t]+/.exec(line)?.[0] ?? '';
  return { from: start + prefix.length, to: start + Math.max(prefix.length, line.trimEnd().length) };
}

function references(content: string, title: string) {
  const ranges: Range[] = [];
  if (!content.includes('[[')) return ranges;
  function visit(node: import('mdast').Nodes) {
    if (node.type === 'link' || node.type === 'linkReference') return;
    if ('children' in node) node.children.forEach(visit);
    const start = node.position?.start.offset;
    if (node.type !== 'text' || start === undefined) return;
    const raw = content.slice(start, node.position?.end.offset);
    for (const match of raw.matchAll(/\[\[([^\[\]\r\n]+)\]\]/g)) {
      const rawLabel = match[1]!;
      const label = splitTarget(rawLabel).name;
      if (!label) continue;
      if (fold(label.trim()) !== title) continue;
      const before = raw.slice(0, match.index);
      if ((/\\+$/.exec(before)?.[0].length ?? 0) % 2) continue;
      const from = start + match.index + 2 + rawLabel.length - rawLabel.trimStart().length;
      ranges.push({ from, to: from + label.trim().length });
    }
  }
  visit(parseMarkdown(content));
  return ranges;
}

export function previewRename(notes: QuickNote[], target: QuickNote) {
  const title = fold(noteTitle(target.content));
  const ambiguous = notes.some(n => n.id !== target.id && fold(noteTitle(n.content)) === title);
  const links = notes.flatMap(note => {
    const ranges = references(note.content, title);
    if (!ranges.length) return [];
    // A link in another note's title would rename that note too.
    const end = titleRange(note.content).to;
    return [{ note, ranges: ranges.filter(r => r.from >= end), inTitle: ranges.some(r => r.from < end) }];
  });
  return { target, ambiguous, links };
}

type Preview = ReturnType<typeof previewRename>;

export function renameProblem(notes: QuickNote[], target: QuickNote, value: string) {
  const title = value.trim();
  if (!title || /[\r\n\[\]]|^#{1,6}\s/.test(title)) return 'Enter a title without brackets, line breaks or a heading prefix.';
  if (title === noteTitle(target.content)) return 'Choose a different title.';
  if (notes.some(n => n.id !== target.id && fold(noteTitle(n.content)) === fold(title))) return 'Another quick note already has this title.';
  return '';
}

export async function renameNote(preview: Preview, value: string, updateLinks: boolean) {
  const title = value.trim();
  return db.transaction('rw', db.notes, async () => {
    const notes = await db.notes.toArray();
    const target = notes.find(n => n.id === preview.target.id);
    const conflict = 'Notes changed in another window. Reopen Notes to review the latest links.';
    if (!target || !same(target, preview.target)) throw new Error(conflict);
    const problem = renameProblem(notes, target, value);
    if (problem) throw new Error(problem);
    const fresh = previewRename(notes, target);
    const reviewed = new Map(preview.links.map(link => [link.note.id, link.note]));
    if (fresh.ambiguous !== preview.ambiguous || fresh.links.length !== preview.links.length ||
        fresh.links.some(({ note }) => {
          const old = reviewed.get(note.id);
          return !old || !same(note, old);
        })) throw new Error(conflict);
    if (fresh.ambiguous && updateLinks) throw new Error('Several quick notes share the original title.');
    const edits = new Map<string, Range[]>();
    if (updateLinks) for (const { note, ranges } of fresh.links) {
      if (ranges.length) edits.set(note.id, ranges);
    }
    edits.set(target.id, [titleRange(target.content), ...(edits.get(target.id) ?? [])]);
    const updatedAt = Date.now();
    const result = notes.map(note => {
      const ranges = edits.get(note.id);
      if (!ranges) return note;

      // All offsets refer to the original Markdown, even when the title changes length.
      let offset = 0;
      let content = '';
      for (const { from, to } of ranges) {
        content += note.content.slice(offset, from) + title;
        offset = to;
      }
      content += note.content.slice(offset);
      return { ...note, content, updatedAt };
    });
    await db.notes.bulkPut(result.filter(note => edits.has(note.id)));
    return result;
  });
}
