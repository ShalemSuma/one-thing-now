// Audio-thread code that turns microphone samples into 16-bit PCM chunks of about 100 ms.
// Loaded from a Blob URL, not a file: on Android, worklet fetches skip Capacitor's local server
// (they 404 after a live update), so the code must never be fetched over https://localhost.
export const PCM_TAP_NAME = 'pcm-tap';

export const PCM_TAP_SOURCE = `
class PcmTap extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round(sampleRate / 10); this.fresh(); }
  fresh() { this.buf = new Int16Array(this.size); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.size) { this.port.postMessage(this.buf.buffer, [this.buf.buffer]); this.fresh(); }
    }
    return true;
  }
}
registerProcessor('${PCM_TAP_NAME}', PcmTap);
`;

/** Register the processor on an AudioContext without any network fetch. */
export async function addPcmTap(ctx) {
  const url = URL.createObjectURL(new Blob([PCM_TAP_SOURCE], { type: 'text/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
}
