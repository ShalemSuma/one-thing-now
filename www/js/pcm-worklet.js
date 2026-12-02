// Audio thread: turn microphone samples into 16-bit PCM chunks of about 100 ms for live transcription.
/* global sampleRate */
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
registerProcessor('pcm-tap', PcmTap);
