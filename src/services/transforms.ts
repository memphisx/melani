export const operations = ['trim', 'sort-lines', 'unique-lines', 'uppercase', 'lowercase', 'quote'] as const;
export type Operation = (typeof operations)[number];
export function transform(input: string, steps: Operation[]) {
  if (!Array.isArray(steps) || steps.length > 8) throw Error('Choose up to eight transformations.');
  let result = input;
  for (const step of steps) {
    if (result.length > 2000000) throw Error('Draft too large.');
    switch (step) {
      case 'trim':
        result = result.trim();
        break;
      case 'uppercase':
        result = result.toUpperCase();
        break;
      case 'lowercase':
        result = result.toLowerCase();
        break;
      case 'quote':
        result = result.replace(/^/gm, '> ');
        break;
      case 'unique-lines':
      case 'sort-lines': {
        const rows = result.split(/\r?\n/);
        if (rows.length > 50000) throw Error('Too many lines.');
        result = (step === 'sort-lines' ? rows.sort() : Array.from(new Set(rows))).join('\n');
        break;
      }
      default:
        throw Error('Unsupported transformation.');
    }
  }
  if (result.length > 2000000) throw Error('Draft too large.');
  return result;
}
