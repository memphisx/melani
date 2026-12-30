export const fonts = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'] as const;
export interface DocumentStyle {
  font: typeof fonts[number];
  size: number;
  margin: number;
  line: number;
  gap: number;
}
export const defaultStyle = (): DocumentStyle => ({ font: 'Arial', size: 11, margin: 20, line: 1.5, gap: 8 });

// Only interpolate recognised font names and bounded numbers into CSS and Office XML.
export function documentStyle(value?: DocumentStyle | null) {
  if (!value) return;
  const base = defaultStyle();
  const range = (n: number, min: number, max: number, fallback: number) =>
    Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  return {
    font: fonts.includes(value.font) ? value.font : base.font,
    size: range(value.size, 8, 20, base.size),
    margin: range(value.margin, 5, 35, base.margin),
    line: range(value.line, 1, 2.5, base.line),
    gap: range(value.gap, 0, 24, base.gap),
  };
}
