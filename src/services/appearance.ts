import { tokens } from '@etesian-design/tokens';
import { db } from './db';
export const accents = ['documents', 'maps', 'contacts', 'photos', 'music', 'default'] as const;
export function accent(name: string) {
  const key = accents.find((a) => a === name) ?? 'documents';
  document.documentElement.style.setProperty('--mm-app-color', tokens.color.accent[key]);
}
let active: FontFace | undefined;
export async function localFont(file?: File) {
  const source = file ?? (await db.attachments.get('local-font'))?.file;
  if (!source) return;
  if (!/\.(ttf|otf|woff2?)$/i.test(source.name) || source.size > 10 * 1024 * 1024)
    throw Error('Use a font under 10 MiB.');
  const face = await new FontFace('Melani Custom', await source.arrayBuffer()).load();
  if (file) await db.attachments.put({ id: 'local-font', scope: 'appearance', file, text: '' });
  if (active) document.fonts.delete(active);
  document.fonts.add(face);
  active = face;
}
