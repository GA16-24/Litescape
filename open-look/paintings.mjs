// Pictures for the walls: Litescape's own, one for each size of canvas the game hangs.
import { mix, noise, Tile } from './paint.mjs';

const canvas = (w, h) => {
  const t = new Tile(w, h);
  t.settle = false;
  return t;
};
/** A thin frame. */
const framed = (t, c = '4a3522') =>
  t.each((x, y) => {
    const e = Math.min(x, y, t.w - 1 - x, t.h - 1 - y);
    if (e === 0) t.dot(x, y, c, x === 0 || y === 0 ? 1.2 : -1.2);
  });
/** Colors from top to bottom in brushed bands. */
function wash(t, r, colors) {
  const a = noise(r, t.w, t.h, Math.max(2, t.w / 8), Math.max(2, t.h / 4));
  return t.each((x, y, i) => {
    const v = Math.max(0, Math.min(0.999, (y + a[i] * 2.5) / t.h)) * colors.length;
    t.dot(x, y, colors[Math.floor(v)], v % 1 > 0.75 && a[i] > 0 ? 0.6 : 0);
  });
}
function disc(t, cx, cy, rad, c, lit = true) {
  return t.each((x, y) => {
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d < rad) t.dot(x, y, c, lit ? (x - cx + y - cy < -rad * 0.5 ? 1 : x - cx + y - cy > rad * 0.7 ? -1.4 : 0) : 0);
  });
}
/** Hills: each [height from the top 0..1, bumpiness, color], far ones first. */
function hills(t, r, list) {
  list.forEach(([at, amp, c], k) => {
    const p = r() * 6;
    for (let x = 0; x < t.w; x++) {
      const top = Math.round(
        t.h * (at + amp * (Math.sin(x * (9 / t.w) + p) * 0.6 + Math.sin(x * (21 / t.w) + p * 2 + k) * 0.4)),
      );
      for (let y = Math.max(0, top); y < t.h; y++)
        t.dot(x, y, c, y === top ? 1.2 : (x * 3 + y * 5 + k) % 11 === 0 ? -0.9 : 0);
    }
  });
  return t;
}
function tree(t, x, y, s, leaf, trunk = '4a3422') {
  for (let k = 0; k < s; k++) t.dot(x, y - k, trunk, 0);
  return disc(t, x + 0.5, y - s - s * 0.3, s * 0.75, leaf);
}
function house(t, x, y, w, wall, roof) {
  const h = Math.ceil(w * 0.6);
  t.rect(x, y - h, w, h, wall)
    .lift(x, y - h, 0.8, 1, h)
    .rect(x + Math.floor(w / 2), y - Math.ceil(h / 2), Math.max(1, Math.floor(w / 5)), Math.ceil(h / 2), '3a2a20');
  for (let k = 0; k <= w / 2; k++) t.rect(x - 1 + k, y - h - k, w + 2 - 2 * k, 1, roof, k % 2 ? 0.6 : -0.4);
  return t;
}
function water(t, r, y0, c) {
  for (let y = y0; y < t.h; y++) for (let x = 0; x < t.w; x++) t.dot(x, y, c, r() < 0.16 ? 1.4 : r() < 0.2 ? -1 : 0);
  return t;
}
/** Somebody seen from the front, s pixels tall, their feet at y. */
function person(t, x, y, s, coat, skin = 'c89a78', hair = '4a3222') {
  const cx = x + s * 0.12;
  const wide = (v) => Math.max(0.8, s * v);
  return t.each((px, py) => {
    const v = (py + 0.5 - (y - s)) / s;
    const u = px + 0.5 - cx;
    const d = Math.abs(u);
    if (v < 0 || v > 1) return;
    const tone = u < -s * 0.05 ? 0.8 : u > s * 0.06 ? -1 : 0;
    if (v < 0.26) {
      if (d > wide(0.1) * Math.sqrt(Math.max(0, 1 - ((v - 0.13) / 0.135) ** 2)) + 0.2) return;
      t.dot(px, py, v < 0.09 || (v < 0.16 && d > wide(0.08)) ? hair : skin, tone);
    } else if (v < 0.3 && s > 12) {
      if (d < wide(0.05)) t.dot(px, py, skin, -1.2);
    } else if (v < 0.68) {
      const reach = wide(0.14 + Math.min(0.05, (v - 0.26) * 0.4));
      if (d < reach) t.dot(px, py, coat, tone);
      else if (d < reach + wide(0.05) * 0.8 && v < 0.6 && s > 8) t.dot(px, py, v > 0.55 ? skin : coat, tone - 1.4);
    } else if (d < wide(0.13) && (d > s * 0.02 || s < 10)) t.dot(px, py, v > 0.95 ? '241c18' : '3f3835', tone);
  });
}
/** A marble head and shoulders on a plinth. */
function bust(t) {
  t.each((x, y) => {
    const [u, v] = [x - 15.5, y];
    const on =
      Math.hypot(u / 4.6, (v - 9.5) / 5.6) < 1 ||
      (Math.abs(u) < 2.4 && v > 13 && v < 19) ||
      (v < 24 && Math.hypot(u / 8.6, (v - 24) / 6.4) < 1);
    if (on) t.dot(x, y, 'dcd5c8', u < -2 ? 1 : u > 2 ? -2 : 0);
  });
  t.rect(12, 4, 8, 2, 'c4bbac').rect(11, 5, 1, 4, 'c4bbac').rect(20, 5, 1, 4, 'a89e90');
  t.rect(13, 9, 2, 1, '8f8678').rect(17, 9, 2, 1, '8f8678').rect(16, 10, 1, 2, 'b5ab9c').rect(14, 13, 4, 1, '9a9082');
  return t.rect(10, 24, 12, 2, '9a8f80', 1).rect(12, 26, 8, 5, '857b6e').lift(18, 26, -1.6, 2, 5);
}
/** A compass lying on a chart. */
function compass(t) {
  for (let y = 4; y < 64; y += 9)
    for (let x = 0; x < 64; x++) if ((x + y) % 4 < 2) t.lift(x, y + Math.round(Math.sin(x / 9) * 2), -1.4);
  t.each((x, y) => {
    const [u, v] = [x - 31.5, y - 31.5];
    const d = Math.hypot(u, v);
    if (d < 24)
      t.dot(x, y, d > 20.5 ? 'c8963c' : 'f0e6cc', d > 20.5 ? (u + v < -8 ? 2 : u + v > 12 ? -2 : 0) : d > 19 ? -2 : 0);
    if (d > 16 && d < 18.5 && Math.min(Math.abs(u), Math.abs(v)) < 1) t.dot(x, y, '5a4632');
    // The needle points up and to the right.
    const along = (u - v) / Math.SQRT2;
    const across = Math.abs(u + v) / Math.SQRT2;
    if (Math.abs(along) < 15 && across < 4 * (1 - Math.abs(along) / 15))
      t.dot(x, y, along > 0 ? 'c23a2c' : '4a5a70', u + v < 0 ? 1 : -1.2);
  });
  return disc(t, 32, 32, 2, 'e0b44c');
}
/** A vase of flowers on a table. */
function vase(t, r, wall, table, pot, blooms, leaf = '4f7a3c') {
  wash(t, r, wall);
  const [cx, base] = [t.w / 2, Math.round(t.h * 0.84)];
  t.rect(0, Math.round(t.h * 0.78), t.w, t.h, table).lift(0, Math.round(t.h * 0.78), 1, t.w, 1);
  for (let k = 0; k < t.w * 0.35; k++) {
    const a = -Math.PI * r();
    const d = t.w * (0.12 + r() * 0.24);
    const [x, y] = [cx + Math.cos(a) * d * 1.2, t.h * 0.44 + Math.sin(a) * d];
    for (let j = 0; j < 8; j++)
      t.dot(
        Math.round(cx + ((x - cx) * j) / 8),
        Math.round(t.h * 0.62 + ((y - t.h * 0.62) * j) / 8),
        leaf,
        j % 2 ? 0 : -1,
      );
    disc(t, x, y, Math.max(1.4, t.w * 0.075), r.pick(blooms));
    if (t.w > 20) t.dot(Math.round(x), Math.round(y), '5a3a1c');
  }
  for (let y = Math.round(t.h * 0.58); y < base; y++) {
    const u = (y - t.h * 0.58) / (base - t.h * 0.58);
    const w = t.w * (0.07 + 0.07 * Math.sin(u * Math.PI * 0.9 + 0.3));
    for (let x = Math.round(cx - w); x <= Math.round(cx + w); x++)
      t.dot(x, y, pot, x < cx - w / 2 ? 1.4 : x > cx + w / 2 ? -1.6 : 0);
  }
  return t;
}
/** Patches of color with dark seams. */
function blocks(t, r, colors, n) {
  const list = [[0, 0, t.w, t.h]];
  while (list.length < n) {
    list.sort((a, b) => b[2] * b[3] - a[2] * a[3]);
    const [x, y, w, h] = list.shift();
    const k = 0.35 + r() * 0.3;
    if (w > h) list.push([x, y, Math.round(w * k), h], [x + Math.round(w * k), y, w - Math.round(w * k), h]);
    else list.push([x, y, w, Math.round(h * k)], [x, y + Math.round(h * k), w, h - Math.round(h * k)]);
  }
  for (const [k, [x, y, w, h]] of list.entries())
    t.rect(x, y, w, h, colors[k % colors.length]).bevel(x, y, w, h, 0.9, -1.6);
  return t;
}
function skull(t, cx, cy, s, c = 'ded6c2') {
  disc(t, cx, cy, s, c);
  t.rect(Math.round(cx - s * 0.55), Math.round(cy + s * 0.5), Math.round(s * 1.1), Math.round(s * 0.7), c, -0.5);
  for (const d of [-1, 1]) disc(t, cx + d * s * 0.42, cy + s * 0.05, s * 0.26, '2a2220', false);
  t.dot(Math.round(cx), Math.round(cy + s * 0.45), '2a2220');
  for (let k = -2; k <= 2; k++) t.dot(Math.round(cx + k * s * 0.22), Math.round(cy + s * 0.95), '5a5048');
  return t;
}
function blaze(t, r, y0, h, colors = ['f8dc6a', 'ee8f2c', 'b83c1a']) {
  for (let x = 0; x < t.w; x++) {
    const tall = h * (0.55 + 0.45 * Math.abs(Math.sin(x * 0.7 + r() * 0.8)));
    for (let k = 0; k < tall; k++) t.dot(x, y0 - k, colors[Math.min(2, Math.floor((k / tall) * 3.2))]);
  }
  return t;
}
const stars = (t, r, n, c = 'f4f0d8') => {
  for (let k = 0; k < n; k++) t.dot(r.int(0, t.w - 1), r.int(0, t.h - 1), c, r.pick([-2, 0, 0.6]));
  return t;
};

const DUSK = ['5a5f8f', '8f7aa0', 'd49a90', 'f0c08a'];
const DAY = ['7fb0d8', '9cc4e0', 'bcd8e6', 'd8e6e4'];
const STORM = ['3c4654', '556270', '748290', '98a4a8'];
const WARM = ['6a4a34', '7a583c', '8a6644'];
const NIGHT = ['141a34', '1e2848', '2c3a60', '44507a'];

/** name: [width, height, (t, roll) => paints it]. */
const PICTURES = {
  kebab: [16, 16, (t, r) => blocks(t, r, ['c9a04c', '7a3c2c', '4f6a4c', 'd8c498', 'a8582c'], 7)],
  aztec: [
    16,
    16,
    (t) =>
      t
        .fill('c8aa74')
        .rect(3, 11, 10, 3, '8a6238', 0)
        .rect(4, 8, 8, 3, '9c7040', 0)
        .rect(6, 5, 4, 3, 'b0824c', 0)
        .rect(7, 11, 2, 3, '3a2a1c')
        .rect(12, 3, 2, 2, 'e8c24a'),
  ],
  aztec2: [
    16,
    16,
    (t) =>
      t
        .fill('6f8f5c')
        .rect(2, 9, 12, 5, '7a6a54')
        .rect(4, 6, 8, 3, '8c7a60')
        .rect(6, 4, 4, 2, 'a08c6c')
        .rect(7, 10, 2, 4, '2c241c'),
  ],
  alban: [16, 16, (t, r) => blocks(t, r, ['3c4a5c', 'c8b070', '8a3a34', 'd8d0c0', '56705a'], 6)],
  bomb: [
    16,
    16,
    (t, r) =>
      disc(wash(t, r, ['c8a05c', 'b4863f']), 8, 9, 4.4, '2c2a2e')
        .rect(8, 3, 1, 2, '8a6a44')
        .rect(9, 2, 1, 1, 'f0a03c'),
  ],
  plant: [16, 16, (t, r) => vase(t, r, ['b8c4b0', 'a4b09c'], '7a5638', '9c5a40', ['5a9a4c', '7ab05c'])],
  wasteland: [
    16,
    16,
    (t, r) =>
      hills(wash(t, r, ['d8b48c', 'e8cfa0']), r, [
        [0.5, 0.06, 'b08858'],
        [0.75, 0.04, '8a6440'],
      ]),
  ],
  meditative: [16, 16, (t, r) => person(hills(wash(t, r, DUSK), r, [[0.7, 0.05, '4a5a54']]), 7, 13, 7, 'b8603c')],
  back: [
    16,
    16,
    (t, r) => {
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++)
          t.dot(x, y, '8a6a44', y % 8 === 0 ? -2 : (x * 5 + y * 3 + r.int(0, 3)) % 7 === 0 ? -0.8 : 0);
      return t;
    },
  ],
  wanderer: [
    16,
    32,
    (t, r) =>
      person(
        hills(wash(t, r, STORM), r, [
          [0.55, 0.08, '8a98a0'],
          [0.72, 0.06, '4a4c4c'],
        ]),
        6,
        26,
        15,
        '2f4a3c',
      ),
  ],
  graham: [
    16,
    32,
    (t, r) =>
      person(wash(t, r, WARM), 3, 46, 42, '34506a')
        .rect(6, 9, 1, 1, '2c2420')
        .rect(9, 9, 1, 1, '2c2420')
        .rect(7, 12, 3, 1, '9c6450')
        .art(['w...w', '.w.w.'], { w: 'e8e0d0' }, 6, 16),
  ],
  prairie_ride: [
    16,
    32,
    (t, r) =>
      hills(wash(t, r, DAY), r, [
        [0.55, 0.03, 'c8a850'],
        [0.75, 0.03, '8f7a38'],
      ]).art(
        [
          '....hhhh....',
          '.....ss.....',
          '....ccc.....',
          '....cccss...',
          '....ccc..mm.',
          '.t.bcccbmbbb',
          't.bbbcbbmb.b',
          't.bbbcbbbb..',
          '..bbbbbbb...',
          '..b.b..b.b..',
          '.b..b..b..b.',
          '.k..k..k..k.',
        ],
        { h: '3a2c22', s: 'd0a07c', c: ['9c4236', 0], b: ['6a442a', 0], m: '2c1c14', t: '2c1c14', k: '1c1410' },
        2,
        15,
      ),
  ],
  pool: [32, 16, (t, r) => water(wash(t, r, ['c8b890', 'b8a478']), r, 8, '4fa0b8').rect(2, 6, 28, 2, 'e0d6c0')],
  courbet: [
    32,
    16,
    (t, r) =>
      person(
        person(
          hills(wash(t, r, DAY), r, [
            [0.6, 0.06, '7a9058'],
            [0.82, 0.02, 'b09a64'],
          ]),
          10,
          14,
          7,
          '6a4a34',
        ),
        20,
        14,
        8,
        '3a4a6a',
      ),
  ],
  sea: [
    32,
    16,
    (t, r) =>
      water(wash(t, r, DAY), r, 8, '3f7aa8')
        .rect(20, 5, 1, 4, '5a4030')
        .rect(21, 4, 4, 3, 'e8e0d0')
        .rect(18, 9, 7, 1, '5a4030'),
  ],
  sunset: [
    32,
    16,
    (t, r) =>
      hills(disc(wash(t, r, ['5c4f80', 'b8688a', 'f09a5c', 'f8cf7a']), 16, 10, 4, 'fbe9a8'), r, [
        [0.72, 0.04, '4a3a52'],
        [0.88, 0.02, '2c2434'],
      ]),
  ],
  creebet: [
    32,
    16,
    (t, r) => {
      hills(wash(t, r, DAY), r, [[0.6, 0.04, '6f9a5c']]);
      return tree(tree(t, 6, 13, 4, '4f8a44'), 25, 12, 4, '5f944c')
        .rect(14, 6, 4, 7, '5aa04c')
        .rect(14, 8, 1, 1, '1c2c1c')
        .rect(17, 8, 1, 1, '1c2c1c');
    },
  ],
  match: [
    32,
    32,
    (t, r) =>
      blaze(wash(t, r, ['2c2430', '3a2c34']), r, 16, 0)
        .rect(15, 14, 2, 16, 'c8a470')
        .rect(14, 8, 4, 6, 'f09a3c')
        .rect(15, 5, 2, 6, 'f8e08a'),
  ],
  bust: [32, 32, (t, r) => bust(wash(t, r, WARM))],
  stage: [
    32,
    32,
    (t, r) =>
      person(
        person(
          wash(t, r, ['3a2c28', '54382c'])
            .rect(0, 25, 32, 7, '8a6038')
            .rect(0, 0, 6, 26, 'a02c30')
            .rect(26, 0, 6, 26, 'a02c30')
            .rect(0, 0, 32, 4, 'b83a3a'),
          12,
          27,
          10,
          '3f6a9a',
        ),
        20,
        27,
        9,
        'c8a03c',
      ),
  ],
  void: [32, 32, (t, r) => stars(t.fill('0e0c18'), r, 34).rect(13, 13, 6, 6, '3a2c5c').bevel(13, 13, 6, 6, 2, -1)],
  skull_and_roses: [
    32,
    32,
    (t, r) => {
      skull(wash(t, r, ['4a3a34', '5c463c']), 16, 13, 8);
      for (const [x, y] of [
        [6, 25],
        [13, 27],
        [20, 26],
        [26, 24],
      ])
        disc(t, x, y, 3, 'b8303a').dot(x, y, '7a1c28');
      return t;
    },
  ],
  wither: [
    32,
    32,
    (t, r) =>
      skull(
        skull(skull(blaze(wash(t, r, ['2a2030', '4a2c30']), r, 31, 9), 16, 13, 5, '4a4848'), 7, 16, 3.6, '3c3a3a'),
        25,
        16,
        3.6,
        '3c3a3a',
      ),
  ],
  fire: [32, 32, (t, r) => blaze(wash(t, r, ['3a2028', '6a2c24']), r, 31, 24)],
  water: [
    32,
    32,
    (t, r) => {
      wash(t, r, ['2c5a8f', '3a74a8', '5a98bc']);
      for (let k = 0; k < 32; k++)
        t.dot(k, Math.round(12 + Math.sin(k * 0.5) * 4), 'd8ecf0', 0).dot(
          k,
          Math.round(22 + Math.sin(k * 0.4 + 2) * 3),
          'a8d0e0',
        );
      return t;
    },
  ],
  earth: [
    32,
    32,
    (t, r) =>
      hills(tree(tree(wash(t, r, ['a0bc8c', 'b8cc9c']), 9, 18, 6, '4f7a3c'), 22, 20, 5, '5f8a44'), r, [
        [0.55, 0.04, '7a8f4c'],
        [0.72, 0.04, '7a5638'],
        [0.86, 0.03, '54392a'],
      ]),
  ],
  wind: [
    32,
    32,
    (t, r) => {
      wash(t, r, ['b8d0d8', 'cfe0e0', 'e0e8e0']);
      for (const [y, a] of [
        [8, 3],
        [14, 4],
        [21, 3],
        [26, 2],
      ])
        for (let x = 2; x < 30; x++) t.dot(x, Math.round(y + Math.sin(x * 0.35 + y) * a), '7a9cb0', x % 3 ? 0 : 1);
      return t;
    },
  ],
  humble: [32, 32, (t, r) => person(hills(wash(t, r, DAY), r, [[0.7, 0.03, '8aa05c']]), 15, 28, 18, '8a5a34')],
  baroque: [
    32,
    32,
    (t, r) =>
      disc(
        disc(wash(t, r, ['2c2420', '4a3628']).rect(0, 23, 32, 9, '6a3c2c'), 12, 20, 4, 'd89a3c'),
        19,
        21,
        3.4,
        '8f2c38',
      )
        .rect(22, 10, 4, 13, '4f6a5c')
        .rect(23, 7, 2, 3, '4f6a5c'),
  ],
  lowmist: [
    64,
    32,
    (t, r) =>
      hills(wash(t, r, ['c8ccd4', 'd8d8d8', 'e4e0d8']), r, [
        [0.4, 0.12, 'a8b0b8'],
        [0.58, 0.1, '8a98a0'],
        [0.78, 0.05, '5f7470'],
      ]),
  ],
  finding: [
    64,
    32,
    (t, r) =>
      person(
        person(
          hills(wash(t, r, DUSK), r, [
            [0.5, 0.08, '6f6a8a'],
            [0.75, 0.04, '4a5a4c'],
          ]),
          20,
          27,
          10,
          'b8603c',
        ),
        40,
        26,
        9,
        '3f6a8a',
      ),
  ],
  passage: [
    64,
    32,
    (t, r) => {
      wash(t, r, ['8a8478', '7a7468']).rect(0, 26, 64, 6, '5f5a50');
      for (const x of [4, 18, 32, 46])
        t.rect(x, 6, 10, 20, '3a3630')
          .rect(x + 1, 5, 8, 1, '3a3630')
          .rect(x + 2, 10, 6, 10, 'a8c4d0');
      return t;
    },
  ],
  changing: [
    64,
    32,
    (t, r) => {
      for (const [x, c, l] of [
        [0, DAY, '6fa04c'],
        [16, ['f0d8a0', 'f4e4b8'], 'd8a03c'],
        [32, STORM, 'b8603c'],
        [48, ['c8d4dc', 'dce4e8'], 'e8f0f2'],
      ]) {
        const p = hills(wash(canvas(16, 32), r, c), r, [[0.75, 0.02, mix(l, '5a4a34', 0.4)]]);
        t.paste(tree(p, 8, 25, 9, l), x, 0);
      }
      return t;
    },
  ],
  fighters: [
    64,
    32,
    (t, r) =>
      person(
        person(wash(t, r, ['5c6a9c', '8a7aa8', 'd8a08c']).rect(0, 26, 64, 6, '6a5a48'), 20, 27, 17, 'b83c34'),
        42,
        27,
        17,
        '3c5cb0',
      ),
  ],
  skeleton: [64, 48, (t, r) => skull(hills(wash(t, r, NIGHT), r, [[0.7, 0.04, '2c3430']]), 32, 22, 13)],
  // A building site at dusk: beams, a ladder and a crane.
  donkey_kong: [
    64,
    48,
    (t, r) => {
      wash(t, r, DUSK).rect(0, 40, 64, 8, '5a4a3c');
      for (const x of [8, 22, 36]) t.rect(x, 12, 2, 28, '8a5a3c', 0).lift(x, 12, 1, 1, 28);
      for (const y of [12, 21, 30]) t.rect(6, y, 34, 2, '8a5a3c').lift(6, y, 1.2, 34, 1);
      for (let y = 22; y < 40; y += 3)
        t.rect(28, y, 4, 1, 'd8b878').rect(28, y, 1, 3, 'd8b878').rect(31, y, 1, 3, 'd8b878');
      t.rect(52, 6, 2, 34, 'e0b03c')
        .rect(30, 5, 30, 2, 'e0b03c')
        .rect(33, 7, 1, 8, '4a4a4a')
        .rect(31, 15, 5, 4, 'a8683c');
      return person(t, 16, 30, 8, 'd8703c');
    },
  ],
  orb: [
    64,
    64,
    (t, r) =>
      disc(stars(wash(t, r, NIGHT), r, 40), 32, 30, 18, '7ac0d0').each(
        (x, y) => Math.abs(Math.hypot(x - 32, y - 30) - 12) < 0.6 && t.lift(x, y, 1.4),
      ),
  ],
  pigscene: [
    64,
    64,
    (t, r) => {
      house(
        hills(wash(t, r, DAY), r, [
          [0.5, 0.05, '7aa050'],
          [0.7, 0.02, '8fb05c'],
        ]),
        8,
        44,
        16,
        'c8b08c',
        '8a3c30',
      );
      return t
        .rect(32, 44, 18, 11, 'e8a0a0')
        .bevel(32, 44, 18, 11, 1.2, -1.4)
        .rect(47, 40, 9, 9, 'f0b0ac')
        .rect(54, 44, 4, 3, 'c87078')
        .rect(34, 55, 3, 5, 'c87078')
        .rect(45, 55, 3, 5, 'c87078')
        .dot(51, 42, '2a1c1c')
        .dot(54, 42, '2a1c1c');
    },
  ],
  pointer: [64, 64, (t, r) => compass(wash(t, r, ['b8ac8c', 'c4b898', 'b4a684']))],
  burning_skull: [64, 64, (t, r) => skull(blaze(wash(t, r, ['1c1420', '34181c', '5a2018']), r, 62, 52), 32, 36, 15)],
  unpacked: [
    64,
    64,
    (t, r) => {
      wash(t, r, ['c8b898', 'b8a684']).rect(0, 46, 64, 18, '7a5c40');
      t.rect(16, 28, 32, 24, 'b08a58')
        .bevel(16, 28, 32, 24, 1.2, -1.8)
        .rect(16, 24, 12, 5, 'c8a470')
        .rect(36, 24, 12, 5, 'c8a470')
        .rect(29, 28, 6, 24, 'd8bc8c');
      return disc(t, 32, 20, 6, '5a9a5c').rect(31, 20, 2, 9, '6a4a30');
    },
  ],
  bouquet: [
    48,
    48,
    (t, r) => vase(t, r, ['4a4440', '5a5048'], '6a4830', '4f7a98', ['e8b8c8', 'd85c70', 'f0e8dc', 'e8a03c']),
  ],
  sunflowers: [48, 48, (t, r) => vase(t, r, ['c8d0b8', 'd8d8bc'], 'b88a4c', 'd8b45c', ['f0b82c', 'e09a24', 'f4cc4c'])],
  fern: [48, 48, (t, r) => vase(t, r, ['d8d0c0', 'c8beac'], '5a4638', 'b86a4c', ['4f8a4c', '6aa05c', '3f7444'])],
  cavebird: [
    48,
    48,
    (t, r) =>
      disc(
        disc(stars(wash(t, r, ['2c2c34', '3a383c', '4a4440']), r, 20, '7a746a'), 24, 26, 10, '5c7aa8'),
        30,
        18,
        6,
        '6f8cb8',
      )
        .rect(35, 18, 5, 2, 'e0a03c')
        .dot(32, 17, '14141c')
        .rect(12, 28, 8, 3, '44608c')
        .rect(22, 36, 1, 5, 'e0a03c')
        .rect(26, 36, 1, 5, 'e0a03c'),
  ],
  cotan: [
    48,
    48,
    (t, r) =>
      house(
        tree(
          hills(wash(t, r, DAY), r, [
            [0.4, 0.1, '9cb0b8'],
            [0.62, 0.05, '7a9a54'],
            [0.82, 0.02, 'a89a5c'],
          ]),
          38,
          40,
          9,
          '4f7a3c',
        ),
        10,
        38,
        14,
        'e0d4bc',
        'a8583c',
      ),
  ],
  endboss: [
    48,
    48,
    (t, r) => {
      wash(t, r, ['1c1428', '2c2040', '3a2c50']).rect(0, 38, 48, 10, 'd0cc98');
      for (const x of [8, 36]) t.rect(x, 18, 5, 20, '241c34').bevel(x, 18, 5, 20, 1.4, -1);
      return disc(t, 24, 18, 5, '121018')
        .rect(8, 14, 12, 3, '121018')
        .rect(28, 14, 12, 3, '121018')
        .rect(21, 17, 2, 1, 'd060f0')
        .rect(25, 17, 2, 1, 'd060f0');
    },
  ],
  owlemons: [
    48,
    48,
    (t, r) => {
      wash(t, r, ['5c6a5c', '6f7a64']).rect(0, 36, 48, 12, '8a6238');
      disc(t, 20, 24, 11, '8a6a4c');
      for (const x of [16, 24]) disc(t, x, 20, 3.4, 'f0d878').dot(x, 20, '1c1812');
      t.rect(19, 23, 2, 2, 'd89a3c');
      return disc(disc(t, 36, 34, 5, 'f0d44c'), 42, 38, 4, 'e8c43c');
    },
  ],
  tides: [
    48,
    48,
    (t, r) => {
      water(wash(t, r, STORM), r, 20, '3a6a84');
      for (const [y, a] of [
        [24, 3],
        [32, 4],
        [41, 3],
      ])
        for (let x = 0; x < 48; x++) t.rect(x, Math.round(y + Math.sin(x * 0.28 + y) * a), 1, 2, 'cfe4e4', 0);
      return t;
    },
  ],
  dennis: [
    48,
    48,
    (t, r) =>
      person(tree(hills(wash(t, r, DAY), r, [[0.65, 0.04, '7aa054']]), 38, 40, 10, '4f8a44'), 18, 44, 26, 'c85c34'),
  ],
  backyard: [
    48,
    64,
    (t, r) =>
      tree(
        house(hills(wash(t, r, DAY), r, [[0.5, 0.03, '7aa054']]), 6, 44, 22, 'd8c8a8', '7a4c3c'),
        38,
        52,
        14,
        '5a9048',
      )
        .rect(0, 52, 48, 1, 'e8e0d0')
        .rect(6, 48, 1, 8, 'e8e0d0')
        .rect(16, 48, 1, 8, 'e8e0d0')
        .rect(26, 48, 1, 8, 'e8e0d0'),
  ],
  pond: [
    48,
    64,
    (t, r) => {
      water(hills(wash(t, r, DAY), r, [[0.3, 0.06, '5f8a4c']]), r, 30, '4a8a94');
      for (const [x, y] of [
        [10, 40],
        [30, 36],
        [22, 50],
        [38, 54],
        [8, 56],
      ])
        disc(t, x, y, 4, '6aa04c')
          .dot(x, y, 'f0b8d0', 1)
          .dot(x + 1, y, 'f0b8d0');
      return t;
    },
  ],
};

export default function paintings(add) {
  for (const [n, [w, h, paint]] of Object.entries(PICTURES)) {
    const draw = (r) => (n === 'back' ? paint(canvas(w, h), r) : framed(paint(canvas(w, h), r)));
    // Asked for by its place in the game's files, and by its bare name where the game drew it.
    add(`painting/${n}`, draw);
    add(n, draw);
  }
}
