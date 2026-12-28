// Location data is blanked from phone videos without moving anything else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stripVideoMetadata } from '../../src/lib/videoMetadata.js';

const box = (type, ...inside) => {
  const body = Buffer.concat(inside.map((part) => Buffer.from(part)));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const PLACE = '+09.9281-084.0907/';
const sample = () => new Uint8Array(Buffer.concat([
  box('ftyp', 'qt  '),
  box('mdat', 'the pictures and sound'),
  box('moov',
    box('mvhd', 'timing'),
    box('trak', box('tkhd', 'track'), box('udta', PLACE), box('mdia', box('mdhd', 'media'), box('meta', PLACE))),
    box('udta', box('\u00a9xyz', PLACE)),
    box('meta', `com.apple.quicktime.location.ISO6709${PLACE}`)),
]));

test('every place the location is written is blanked, and nothing else moves', () => {
  const bytes = sample();
  const length = bytes.length;
  assert.equal(stripVideoMetadata(bytes), true);
  const after = Buffer.from(bytes).toString('latin1');
  assert.equal(after.includes(PLACE), false);
  assert.equal(after.includes('location'), false);
  assert.equal(bytes.length, length);
  for (const kept of ['the pictures and sound', 'timing', 'track', 'media']) {
    assert.equal(after.indexOf(kept), Buffer.from(sample()).toString('latin1').indexOf(kept), kept);
  }
});

test('a file that is not a readable MP4 is refused', () => {
  assert.equal(stripVideoMetadata(new Uint8Array(Buffer.from('not a video at all'))), false);
  assert.equal(stripVideoMetadata(new Uint8Array(box('mdat', 'no movie header'))), false);
  assert.equal(stripVideoMetadata(sample().slice(0, 60)), false, 'cut short');
});
