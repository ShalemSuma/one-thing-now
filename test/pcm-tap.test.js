import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PCM_TAP_SOURCE, PCM_TAP_NAME } from '../www/js/pcm-tap.js';

test('the worklet source registers the named processor and converts to 16-bit PCM', () => {
  const posted = [];
  let Registered;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage: b => posted.push(new Int16Array(b)) }; } };
  globalThis.sampleRate = 20; // 2 samples per chunk
  globalThis.registerProcessor = (name, cls) => { assert.equal(name, PCM_TAP_NAME); Registered = cls; };
  new Function(PCM_TAP_SOURCE)();
  const p = new Registered();
  assert.equal(p.process([[new Float32Array([1, -1, 0.5])]]), true);
  assert.deepEqual([...posted[0]], [32767, -32768]);
  assert.equal(p.process([]), true);
});
