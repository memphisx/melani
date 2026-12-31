import { calculate } from './sheet';
import type { Page } from './knowledge';

export function calculated(page: Pick<Page, 'fields'>, formula: string) {
  if (!formula.trim()) return '';
  const inputs: string[] = [];
  const expression = formula
    .trim()
    .replace(/^=/, '')
    .replace(/\{([^{}]+)\}/g, (_, key: string) => {
      const item = page.fields.find((f) => f.key === key.trim());
      if (!item || item.type !== 'Number' || inputs.length >= 25) return '?';
      inputs.push(item.value);
      return String.fromCharCode(64 + inputs.length) + '1';
    });
  return calculate([[...inputs, '=' + expression]])[0]!.at(-1)!;
}
export function summaryValues(values: string[]) {
  const numbers = values.filter((v) => v.trim() && Number.isFinite(Number(v))).map(Number);
  const sum = numbers.reduce((a, b) => a + b, 0);
  return numbers.length ? 'Sum ' + sum.toLocaleString() + ' · Average ' + (sum / numbers.length).toLocaleString() : '';
}
