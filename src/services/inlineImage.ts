// Only decode image bytes already present in the Markdown. Never fetch a URL.
export async function inlineImage(url: string, width: number, height: number) {
  const match = /^data:image\/(png|jpeg|gif);base64,/i.exec(url);
  if (!match) return;
  try {
    const data = Uint8Array.from(atob(url.slice(match[0].length)), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([data]));
    const scale = Math.min(1, width / bitmap.width, height / bitmap.height);
    const transformation = {
      width: Math.max(1, Math.round(bitmap.width * scale)),
      height: Math.max(1, Math.round(bitmap.height * scale)),
    };
    bitmap.close();
    const type = match[1]!.toLowerCase();
    return { type: type === 'jpeg' ? 'jpg' as const : type as 'png' | 'gif', mime: 'image/' + type, data, transformation };
  } catch { return; }
}
