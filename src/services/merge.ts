import { diff3Merge } from 'node-diff3';
const lines = (s: string) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];
export function mergeParts(left: string, base: string, right: string) {
  return diff3Merge(lines(left), lines(base), lines(right)).map(part => {
    if (part.ok) return { text: part.ok.join(''), options: [] as string[] };
    const { a, o, b } = part.conflict!;
    return { text: null as string | null, options: [a.join(''),o.join(''),b.join('')] };
  });
}
