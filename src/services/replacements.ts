export interface SearchDocument { id: string; content: string }
export interface SearchOptions { find: string; replacement: string; regex: boolean; caseSensitive: boolean }
export interface Change { start: number; end: number; line: number; replacement: string }
export interface MatchGroup { id: string; changes: Change[] }
export interface Edit { id: string; before: string; after: string }
export interface PreviewRequest { documents: SearchDocument[]; options: SearchOptions }
export type PreviewResponse = { groups: MatchGroup[] } | { error: string };

// Expand capture references against this exact match. Literal searches never interpret dollars.
function expand(template: string, match: RegExpMatchArray) {
  return template.replace(/\$(\$|&|\d{1,2}|<[^>]+>)/g, (token, key: string) => {
    if (key === '$') return '$';
    if (key === '&') return match[0];
    if (key.startsWith('<')) return match.groups ? match.groups[key.slice(1, -1)] ?? '' : token;
    const n = Number(key);
    if (n > 0 && n < match.length) return match[n] ?? '';
    const first = Number(key[0]);
    if (key.length === 2 && first > 0 && first < match.length) return (match[first] ?? '') + key[1];
    return token;
  });
}

export function previewReplacements({ documents, options }: PreviewRequest): MatchGroup[] {
  const { find, replacement, regex, caseSensitive } = options;
  if (!find) throw new Error('Enter text to find.');
  const pattern = regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(pattern, caseSensitive ? 'gmu' : 'gimu');
  const groups: MatchGroup[] = [];
  let count = 0;
  let output = 0;
  for (const { id, content } of documents) {
    const changes: Change[] = [];
    // Keep binary data out of the preview and never rewrite any part of an embedded image.
    const images = content.matchAll(/data:image\/[\w.+-]+;base64,[a-z0-9+/=]+/gi);
    let image = images.next().value;
    let line = 1, scanned = 0;
    for (const match of content.matchAll(re)) {
      const start = match.index!;
      const end = start + match[0].length;
      if (end === start) throw new Error('The expression matched empty text. Use a pattern that consumes at least one character.');
      while (image && image.index! + image[0].length <= start) image = images.next().value;
      if (image && image.index! < end) continue;
      const value = regex ? expand(replacement, match) : replacement;
      if (value === match[0]) continue;
      output += value.length;
      if (++count > 5000 || output > 8_000_000) throw new Error('Too many changes to preview. Narrow your search and try again.');
      for (; scanned < start; scanned++) {
        if (content[scanned] === '\n' || (content[scanned] === '\r' && content[scanned + 1] !== '\n')) line++;
      }
      changes.push({ start, end, line, replacement: value });
    }
    if (changes.length) groups.push({ id, changes });
  }
  return groups;
}

export function applyChanges(source: string, changes: Change[]) {
  let pos = 0;
  const pieces: string[] = [];
  for (const change of changes) {
    if (change.start < pos || change.end <= change.start || change.end > source.length) throw new Error('Invalid replacement range.');
    pieces.push(source.slice(pos, change.start), change.replacement);
    pos = change.end;
  }
  return pieces.join('') + source.slice(pos);
}
