// node --test web-dev/record.test.mjs — the video's camera path, its stage timing, the format it picks and the
// duration it writes into WebM files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FPS,
  TURN_FRAMES,
  timelapse,
  turnOffset,
  videoType,
  withDuration,
} from '../src/client/resources/web/record.js';

const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);

test('the turntable makes one even turn at the same height and distance, and loops', () => {
  const off = [3, 5, -4];
  assert.ok(close(turnOffset(off, 0), off));
  assert.ok(close(turnOffset(off, TURN_FRAMES), off), 'the frame after the last is the first again');
  assert.ok(close(turnOffset(off, TURN_FRAMES / 4), [-4, 5, -3]), 'a quarter turn');
  const angle = (i) => {
    const [x, , z] = turnOffset(off, i);
    return Math.atan2(x, z);
  };
  let step = null;
  for (let i = 0; i < TURN_FRAMES; i++) {
    const p = turnOffset(off, i);
    assert.equal(p[1], 5);
    assert.ok(Math.abs(Math.hypot(p[0], p[2]) - 5) < 1e-9);
    const d = (angle(i + 1) - angle(i) + 2 * Math.PI) % (2 * Math.PI);
    step ??= d;
    assert.ok(Math.abs(d - step) < 1e-9, `frame ${i} turns as far as the others`);
  }
  assert.ok(Math.abs(step * TURN_FRAMES - 2 * Math.PI) < 1e-9);
  assert.equal(TURN_FRAMES / FPS, 12);
});

test('the timelapse goes from stage 0 to the finished build, then holds', () => {
  for (const n of [0, 1, 7, 120, 121, 5000]) {
    const shots = timelapse(n);
    const stages = shots.map(([s]) => s);
    assert.equal(stages[0], 0);
    assert.equal(stages.at(-1), n, 'ends on the finished build');
    assert.equal(shots.at(-1)[1], 2 * FPS, 'a two-second hold');
    for (let i = 1; i < stages.length; i++) assert.ok(stages[i] > stages[i - 1], `${n} stages: always forward`);
    assert.ok(shots.length <= 121);
    const per = new Set(shots.slice(0, -1).map(([, f]) => f));
    assert.ok(per.size <= 1, 'every stage shows as long as the others');
  }
  assert.deepEqual(
    timelapse(3).map(([s]) => s),
    [0, 1, 2, 3],
    'a small build shows every stage',
  );
  assert.equal(timelapse(3)[0][1], FPS, 'at most a second each');
  assert.equal(timelapse(5000)[0][1], 4, 'a huge build shows every few stages, quickly');
});

test('the planned frames fit in 19 seconds at the target FPS', () => {
  let longest = 0;
  for (let n = 0; n <= 20000; n++)
    longest = Math.max(
      longest,
      timelapse(n).reduce((s, [, f]) => s + f, 0),
    );
  assert.ok(longest / FPS < 19, `${longest / FPS} s`);
  assert.ok(TURN_FRAMES / FPS < 19);
});

test('WebM comes first; nothing is offered without canvas capture', () => {
  const browser = (types, { capture = true, requestFrame = true } = {}) => ({
    MediaRecorder: { isTypeSupported: (t) => types.includes(t) },
    HTMLCanvasElement: { prototype: capture ? { captureStream() {} } : {} },
    CanvasCaptureMediaStreamTrack: { prototype: requestFrame ? { requestFrame() {} } : {} },
  });
  const all = ['video/mp4', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9'];
  assert.equal(videoType(browser(all)), 'video/webm;codecs=vp9');
  assert.equal(videoType(browser(['video/webm;codecs=vp8', 'video/mp4'])), 'video/webm;codecs=vp8');
  assert.equal(videoType(browser(['video/mp4'])), 'video/mp4');
  assert.equal(videoType(browser([])), '');
  assert.equal(videoType(browser(all, { capture: false })), '');
  assert.equal(videoType(browser(all, { requestFrame: false })), '');
  assert.equal(videoType({}), '');
});

// The start of a file Chrome's MediaRecorder wrote: EBML header, Segment of unknown size, Info, then Tracks.
const CHROME = Uint8Array.from(
  Buffer.from(
    '1a45dfa39f4286810142f7810142f2810442f381084282847765626d42878104428581021853806701ffffffffffffff' +
      '1549a966992ad7b1830f42404d80864368726f6d655741864368726f6d65' +
      '1654ae6b80',
    'hex',
  ),
);

/** Info's children as { id: hex, value bytes }. */
function info(buf) {
  const at = Buffer.from(buf).indexOf(Buffer.from('1549a966', 'hex'));
  const size = buf[at + 4] & 0x7f;
  const out = {};
  for (let i = at + 5; i < at + 5 + size; ) {
    const idLen = Math.clz32(buf[i]) - 23;
    const id = Buffer.from(buf.subarray(i, i + idLen)).toString('hex');
    const len = buf[i + idLen] & 0x7f;
    out[id] = buf.subarray(i + idLen + 1, i + idLen + 1 + len);
    i += idLen + 1 + len;
  }
  return { out, end: at + 5 + size };
}

const webm = (hex) => Uint8Array.from([...CHROME, ...Buffer.from(hex, 'hex')]);
const duration = (buf) => {
  const value = info(buf).out['4489'];
  return new DataView(value.buffer, value.byteOffset).getFloat64(0);
};

test('WebM duration includes late frames across clusters, without changing the recorded data', () => {
  // First a SimpleBlock at zero, then a Chrome BlockGroup at 30,000 + 1,596 ms.
  const source = webm('1f43b675ffe78100a3858100008000' + '1f43b67501ffffffffffffffe7827530a087a18581063c0000');
  const fixed = withDuration(source);
  const { out, end } = info(fixed);
  assert.equal(duration(fixed), 31596 + 1000 / FPS);
  assert.equal(Buffer.from(out['4d80']).toString(), 'Chrome', 'the other fields survive');
  assert.deepEqual(fixed.subarray(end), source.subarray(info(source).end), 'Tracks and the recording are intact');
  assert.equal(withDuration(fixed), fixed, 'a file that has a duration keeps it');
});

test('WebM uses signed block offsets, the latest timestamp and the file’s tick scale', () => {
  // A sized cluster with two frames at ticks 100 and 99. The second offset is -1.
  const source = webm('1f43b67591e78164a3858100008000a38581ffff0000');
  source.set([0x07, 0xa1, 0x20], 57); // 500,000 ns per tick
  assert.equal(duration(withDuration(source)), 100 + 2000 / FPS);
});

test('WebM duration is left alone when the recording cannot be measured', () => {
  const sized = webm('1f43b675ffe78100a3858100008000');
  sized.set([0x01, 0, 0, 0, 0, 0, 0x10, 0], 0x28);
  for (const source of [
    sized,
    CHROME,
    Uint8Array.from([1, 2, 3]),
    webm('1f43b675ffa3858100008000'), // no cluster timestamp
    webm('1f43b675ffe78100a3858100008000a38581'), // truncated after a valid frame
    webm('1f43b675ffe78100a086a1858100008000'), // block overflows its group
    webm('1f43b67589e78100a3858100008000'), // block overflows its cluster
    webm('1f43b675ffe78100a3858100008200'), // laced frames
  ])
    assert.equal(withDuration(source), source);
});
