import { expect, it } from 'vitest';
import { Incoming, maxTransfer, parseCode } from '@/services/peer';
it('requires matching data-only connection codes', () => {
  expect(() => parseCode('{"type":"answer","sdp":"m=application"}', 'offer')).toThrow();
  expect(() => parseCode(JSON.stringify({ type: 'offer', sdp: 'm=application\nm=video' }), 'offer')).toThrow();
});
it('only completes declared files and enforces a transfer limit', async () => {
  const transfer = new Incoming();
  expect(() => transfer.add(JSON.stringify({ name: 'huge', size: maxTransfer + 1 }))).toThrow();
  transfer.add(JSON.stringify({ name: 'test.md', size: 3 }));
  expect(transfer.add(new Uint8Array([65]).buffer)).toBeUndefined();
  expect(await transfer.add(new Uint8Array([66, 67]).buffer)?.text()).toBe('ABC');
  expect(() => transfer.add(new Uint8Array([68]).buffer)).toThrow();
});
