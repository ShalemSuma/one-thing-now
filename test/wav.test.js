import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWav } from '../www/js/wav.js';

test('makeWav writes a 16 kHz mono 16-bit header and the samples in order', () => {
  const wav = Buffer.from(makeWav([new Int16Array([1, 2]).buffer, new Int16Array([-1]).buffer], 16000));
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + 6);
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.deepEqual([wav.readUInt16LE(20), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt32LE(28), wav.readUInt16LE(32), wav.readUInt16LE(34)], [1, 1, 16000, 32000, 2, 16]);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), 6);
  assert.deepEqual([wav.readInt16LE(44), wav.readInt16LE(46), wav.readInt16LE(48)], [1, 2, -1]);
  assert.equal(makeWav([], 16000).byteLength, 44);
});
