export const maxTransfer = 16 * 1024 * 1024;
export async function description(pc: RTCPeerConnection) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== 'complete')
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('No local connection address. Retry on a shared network.')), 12000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') {
          clearTimeout(timer);
          resolve();
        }
      };
    });
  return JSON.stringify(pc.localDescription);
}
export function parseCode(text: string, type: 'offer' | 'answer'): RTCSessionDescriptionInit {
  if (text.length > 64000) throw Error('Invalid connection code.');
  const data = JSON.parse(text);
  if (
    data?.type !== type ||
    typeof data.sdp !== 'string' ||
    !data.sdp.includes('m=application') ||
    /^m=(audio|video)/m.test(data.sdp)
  )
    throw Error('Use a Melani ' + type + ' code.');
  return { type, sdp: data.sdp };
}
export class Incoming {
  name = '';
  size = 0;
  received = 0;
  private chunks: Uint8Array<ArrayBuffer>[] = [];
  add(value: unknown) {
    if (typeof value === 'string') {
      if (this.name || value.length > 2048) throw Error('Unexpected transfer.');
      const m = JSON.parse(value);
      if (
        !Number.isSafeInteger(m?.size) ||
        m.size <= 0 ||
        m.size > maxTransfer ||
        typeof m.name !== 'string' ||
        !m.name ||
        m.name.length > 255 ||
        /[\\/\x00-\x1f]/.test(m.name)
      )
        throw Error('Invalid file details.');
      this.name = m.name;
      this.size = m.size;
    } else {
      if (
        !(value instanceof ArrayBuffer) ||
        !value.byteLength ||
        this.received + value.byteLength > this.size ||
        this.chunks.length >= 2048
      )
        throw Error('Incomplete or invalid transfer.');
      this.received += value.byteLength;
      this.chunks.push(new Uint8Array(value));
      if (this.received === this.size) return new File(this.chunks, this.name);
    }
  }
}
export async function sendFile(channel: RTCDataChannel, file: File) {
  if (!file.size || file.size > maxTransfer) throw Error('Choose a non-empty file up to 16 MiB.');
  channel.send(JSON.stringify({ name: file.name, size: file.size }));
  for (let pos = 0; pos < file.size; pos += 16384) {
    while (channel.bufferedAmount > 512 * 1024) {
      if (channel.readyState !== 'open') throw Error('Disconnected');
      await new Promise((r) => setTimeout(r, 25));
    }
    channel.send(await file.slice(pos, pos + 16384).arrayBuffer());
  }
}
