// Wrap raw 16-bit mono PCM chunks in a WAV header. Uncompressed audio transcribes noticeably better than opus.
export function makeWav(chunks, rate) {
  const bytes = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new ArrayBuffer(44 + bytes);
  const v = new DataView(out);
  const str = (at, s) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, bytes, true);
  let at = 44;
  for (const c of chunks) { new Uint8Array(out, at, c.byteLength).set(new Uint8Array(c)); at += c.byteLength; }
  return out;
}
