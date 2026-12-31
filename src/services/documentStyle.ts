export const fonts = ['Arial', 'Georgia', 'Times New Roman', 'Verdana', 'Courier New'] as const;
export interface DocumentStyle {
  font: typeof fonts[number];
  size: number;
  margin: number;
  line: number;
  gap: number;
  header?: string;
  footer?: string;
  pageNumbers?: boolean;
}
export const defaultStyle = (): DocumentStyle => ({ font: 'Arial', size: 11, margin: 20, line: 1.5, gap: 8 });

// Only interpolate recognised font names and bounded numbers into CSS and Office XML.
export function documentStyle(value?: DocumentStyle | null) {
  if (!value) return;
  const base = defaultStyle();
  const range = (n: number, min: number, max: number, fallback: number) =>
    Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  return {
    ...(typeof value.header === 'string' && value.header ? {header:value.header.slice(0,100)} : {}),
    ...(typeof value.footer === 'string' && value.footer ? {footer:value.footer.slice(0,100)} : {}),
    ...(value.pageNumbers === true ? {pageNumbers:true} : {}),
    font: fonts.includes(value.font) ? value.font : base.font,
    size: range(value.size, 8, 20, base.size),
    margin: range(value.margin, 5, 35, base.margin),
    line: range(value.line, 1, 2.5, base.line),
    gap: range(value.gap, 0, 24, base.gap),
  };
}
