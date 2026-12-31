import { Cite } from '@citation-js/core';
import '@citation-js/plugin-bibtex';
import '@citation-js/plugin-ris';
import '@citation-js/plugin-csl';

export function bibliography(text: string, style: string, ris: boolean) {
  if (!['apa', 'vancouver', 'harvard1'].includes(style) || text.length > 2000000)
    throw Error('Choose a supported style and a bibliography under 2 MB.');
  const data = new Cite(text, { forceType: ris ? '@ris/file' : '@bibtex/text' } as NonNullable<
    ConstructorParameters<typeof Cite>[1]
  >).data;
  if (!data.length || data.length > 500) throw Error('Choose a bibliography with 1–500 entries.');
  return data.map((entry, i) => ({
    label: String(entry.title || entry.id || i + 1),
    value: String(new Cite(entry).format('bibliography', { format: 'text', template: style }))
      .trim()
      .replace(/^1\.\s+/, '')
      .replace(/\s+/g, ' '),
  }));
}
