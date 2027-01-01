import type { Slide } from './slides';

export const animations = ['None', 'Fade', 'Rise'] as const;
export type Animation = (typeof animations)[number];
export interface Playback {
  motion: Animation;
  objects: Animation;
  overrides: Record<string, Animation>;
  audio: string;
  video?:string;
  delays?:Record<string,number>;
}
export function initialPlayback(): Playback {
  return { motion: 'None', objects: 'None', overrides: {}, audio: '' };
}
export function readPlayback(raw: string): Playback | undefined {
  if (!raw.startsWith('<!-- playback: ') || !raw.endsWith(' -->')) return;
  try {
    const value = JSON.parse(raw.slice(15, -4));
    if (
      !animations.includes(value.motion) ||
      !animations.includes(value.objects) ||
      typeof value.audio !== 'string' ||
      (value.audio &&
        (value.audio.length > 12000000 ||
          !/^data:audio\/(mpeg|ogg|wav|mp4|webm);base64,[a-zA-Z0-9+/]+=*$/.test(value.audio)))
    )
      return;
    const overrides: Playback['overrides'] = {};
    for (const [key, v] of Object.entries(value.overrides)) {
      if (!/^(title|body|image\d+)$/.test(key) || !animations.includes(v as Animation)) return;
      overrides[key] = v as Animation;
    }
    if(value.video!==undefined&&(typeof value.video!=='string'||value.video.length>24000000||(value.video&&!/^data:video\/(mp4|webm);base64,[a-zA-Z0-9+/]+=*$/.test(value.video))))return;
    if(value.delays&&Object.entries(value.delays).some(([k,v])=>!/^(title|body|image\d+)$/.test(k)||typeof v!=='number'||!Number.isFinite(v)||v<0||v>60))return;
    return { ...(value.delays?{delays:value.delays}:{}),...(value.video?{video:value.video}:{}),motion: value.motion, objects: value.objects, overrides, audio: value.audio };
  } catch {
    return;
  }
}
export function playbackMarker(md: string, slide: Slide, change: Partial<Playback>) {
  const value = { ...(slide.playback ?? initialPlayback()), ...change };
  const marker = '<!-- playback: ' + JSON.stringify(value) + ' -->';
  if (!readPlayback(marker)) throw Error('Unsupported playback settings.');
  const [start, end] = slide.playbackRange ?? [slide.start, slide.start];
  const gap = md.includes('\r\n') ? '\r\n\r\n' : '\n\n';
  return md.slice(0, start) + (start === end && start ? gap : '') + marker + (start === end ? gap : '') + md.slice(end);
}
