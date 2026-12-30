import type { Doc } from '@/stores/documents';
import type { ResolvedAnnotation } from '@/stores/annotations';

export const SYSTEM_PROMPT = `You are the writing assistant inside "Melani", a Markdown editor.
The user's documents are available through the markdown-master tools.
- Prefer targeted edits with apply_edit / resolve_annotation over rewriting whole documents.
- When the user left notes (annotations), only change the annotated passages, then call resolve_annotation for each one you handled.
- Edits go through the editor so the user can review and undo them; never write files behind the editor's back.
- Keep replies short: summarise what you changed.`;

export const REVIEW_PROMPT = `Review the writing in Melani. Read only the material needed for the request.
Suggest edits in chat. Never change files, open additional documents or resolve notes. Do not use external tools.`;

const clip = (s: string, n = 400) => (s.length > n ? s.slice(0, n) + '…' : s);

export function annotationPrompt(doc: Doc, notes: ResolvedAnnotation[], review = false): string {
  const lines = notes.map(
    (a, i) => `${i + 1}. [annotation ${a.id}] on: "${clip(a.exact)}"\n   note: ${a.note}`,
  );
  if (review) return `Suggest revisions for these notes in "${doc.name}" (document id: ${doc.id}). Leave the document and notes unchanged.\n\n${lines.join('\n')}`;
  return `Please apply my notes in "${doc.path ?? doc.name}" (document id: ${doc.id}).
Only change the annotated passages. Use get_annotation / apply_edit and resolve each annotation when done.

${lines.join('\n')}`;
}
