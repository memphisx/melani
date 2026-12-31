import { strFromU8, strToU8 } from 'fflate';

export interface PrivatePage {
  name: string;
  content: string;
}
const magic = strToU8('Melani-v1\n');
const maxSize = 64 * 1024 * 1024;
async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export async function seal(pages: PrivatePage[], password: string) {
  if (password.length < 12) throw Error('Use at least 12 characters.');
  const bytes = strToU8(JSON.stringify(pages));
  if (!pages.length || pages.length > 1000 || bytes.length + magic.length + 44 > maxSize)
    throw Error('Use 1–1,000 pages and less than 64 MiB.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(password, salt);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array(bytes));
  const output = new Uint8Array(magic.length + 28 + encrypted.byteLength);
  output.set(magic);
  output.set(salt, magic.length);
  output.set(iv, magic.length + 16);
  output.set(new Uint8Array(encrypted), magic.length + 28);
  return output;
}
export async function unseal(input: Uint8Array, password: string): Promise<PrivatePage[]> {
  const offset = magic.length;
  if (input.length > maxSize || input.length < offset + 44 || !magic.every((n, i) => input[i] === n))
    throw Error('Choose a Melani encrypted file.');
  const key = await keyFor(password, input.slice(offset, offset + 16));
  try {
    const data = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: input.slice(offset + 16, offset + 28) },
      key,
      input.slice(offset + 28),
    );
    const pages = JSON.parse(strFromU8(new Uint8Array(data)));
    if (
      !Array.isArray(pages) ||
      !pages.length ||
      pages.length > 1000 ||
      pages.some((p) => typeof p?.name !== 'string' || typeof p.content !== 'string')
    )
      throw Error();
    return pages.map((p) => ({ name: p.name, content: p.content }));
  } catch {
    throw Error('Incorrect password or damaged workspace.');
  }
}
