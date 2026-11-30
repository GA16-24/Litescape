// The pairing QR code (qr.js) must scan. Each reference is the same text, error correction level M and mask from
// python-qrcode 8, one hex number per row; every one of the 8 masks was also checked against it, and the auto-masked
// code against OpenCV's decoder, when qr.js was written.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { qr } from '../src/client/resources/web/qr.js';

const hex = (m) => m.map((row) => BigInt(`0b${row.map((d) => (d ? 1 : 0)).join('')}`).toString(16));

const CASES = [
  [
    'a',
    0,
    1,
    '1fc17f 105d41 17465d 17495d 17555d 104d41 1fd57f 300 154a12 cbc46 2d111 101844 10d155 12ab 1fc2ef 104bb8 1752ed 174046 175111 104c46 1fd957',
  ],
  [
    'http://192.168.1.20:8723/?pair=3dc4d5e4.MsfqdfKs2bp6q-pBYLUFkDf6ZL4GU6-Dm3cNVE8Zl3w',
    5,
    5,
    '1fce6a6a7f 105adcd041 175443c75d 17582fde5d 174bb3f05d 104848c441 1fd555557f 10457700 105760c4ce 1a0044bc9e 14da815f0b 6b17640c9 115b4305c9 68ff77688 116931deeb 39283351f 15628c1df5 ab98341aa cd3eaf7e9 18b5763209 11652d6b78 f1acb7b16 1e6da54a7b 1c88b527f0 14d6886be1 11b2f20124 14c4b19297 1395f0251e 12f86b4bf5 1a2eb714 1fcef7b959 1048d65112 174a38effd 174636ff47 1748e09a87 10441163b1 1fd0062541',
  ],
  [
    'x'.repeat(150),
    2,
    8,
    '1fc3f61ac117f 1042434f94741 175831e53e35d 17561eb06ba5d 1759dcfec185d 1057264794c41 1fd555555557f 11bc453e700 17c6877c6b17c 15ad12dac18ce b56008f94e9b 1d98f5253e731 1e7074706b164 132a0bdac18ce 1449558f94e9b 10a0c3253e731 4d7eb706b164 10234adac18ce 14609c8f94e9b 101d45253e731 1be84b706b164 1ea42adac18ce 7f2bcff94ffb 11089c53e711 95b27d46b354 d150646c191e df76c7f94dfb 1c05894d3e591 97630a46b234 149c08b2c1a6e 1666a85b94dcb eb2e54d3e590 a4e17a46b237 179522b2c1a6e 652185b94dcb 1527014d3e591 1df473a46b234 1b2ea6b2c1a6e 8f4305b94dcb e35bd4d3e591 1c5c6ffc6b3f4 117ac6c1b1e 1fc994d794f5b 105a1dc53e711 1755cf7c6b1f4 175ca666c193f 17537cf394c68 1046a1993e6c1 1fd5af0c6b397',
  ],
];

for (const [text, mask, version, rows] of CASES)
  test(`version ${version}, mask ${mask}, ${text.length} bytes`, () => {
    const m = qr(text, mask);
    assert.equal(m.length, version * 4 + 17);
    assert.deepEqual(hex(m), rows.split(' '));
  });

test('the best mask makes a square code; too long is null', () => {
  const m = qr('http://192.168.1.20:8723/?pair=3dc4d5e4.MsfqdfKs2bp6q-pBYLUFkDf6ZL4GU6-Dm3cNVE8Zl3w');
  assert.ok(m.every((row) => row.length === m.length));
  assert.equal(qr('x'.repeat(213)).length, 57);
  assert.equal(qr('x'.repeat(214)), null);
});
