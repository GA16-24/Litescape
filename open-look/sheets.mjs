// Sheets folded around boxes: chests, boats, heads, bells, beds, armor. Where each face lies follows the models that use them.

import { DYES } from './dyed.mjs';
import { COPPER } from './metal.mjs';
import { mix, Tile } from './paint.mjs';
import { shape } from './sprites.mjs';
import { mottle, strokes } from './surfaces.mjs';
import { WOODS } from './wood.mjs';
import { SHULKERS } from './workshop.mjs';

const IRON = 'b5b7ba';
const SLATE = '4c5160';

/** The six faces of a box w x h x d whose sheet starts at u, v, as [name, x, y, width, height]. */
const faces = (u, v, w, h, d) => [
  ['top', u + d, v, w, d],
  ['under', u + d + w, v, w, d],
  ['right', u, v + d, d, h],
  ['front', u + d, v + d, w, h],
  ['left', u + d + w, v + d, d, h],
  ['back', u + 2 * d + w, v + d, w, h],
];
/** Paints every face of a box: paint(x, y, w, h, name) draws one. */
function box(u, v, w, h, d, paint) {
  for (const [name, x, y, fw, fh] of faces(u, v, w, h, d)) if (fw && fh) paint(x, y, fw, fh, name);
}
/** A plain face: its color, a little mottled, lit and shaded along its edges. */
const face =
  (t, roll, color, { by = 0.5, light = 1.2, dark = -1.6, flip = false } = {}) =>
  (x, y, w, h) => {
    for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) t.dot(x + k, y + j, color, roll.pick([-by, 0, 0, by]));
    if (w > 2 && h > 2) t.bevel(x, y, w, h, flip ? dark : light, flip ? light : dark);
  };
/** A face of boards running along its longer side, size pixels wide. */
export const boards =
  (t, roll, color, { size = 4, across = null } = {}) =>
  (x, y, w, h) => {
    const flat = across ?? w >= h;
    const [a, b] = flat ? [h, w] : [w, h];
    const lift = (p, q, by) => (flat ? t.lift(x + q, y + p, by) : t.lift(x + p, y + q, by));
    for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) t.dot(x + k, y + j, color, 0);
    for (let p = 0; p < a; p++)
      for (let q = 0; q < b; q++) {
        const row = p % size;
        lift(p, q, (a > size && row === 0 ? -2 : row === 1 ? 0.8 : 0) + (roll() < 0.18 ? roll.pick([-1, 0.8]) : 0));
      }
  };

/** A chest. Its sheet is upside down: on the sides, the lid's and base's lower edges are at the top. */
function chest(roll, { wood, rim, lock = IRON, part = '', bands, plate }) {
  const t = new Tile(64);
  const w = part ? 15 : 14;
  const side = (x, y, fw, fh, name) => {
    if (plate) face(t, roll, wood, { by: 0.6 })(x, y, fw, fh);
    else boards(t, roll, wood, { across: true })(x, y, fw, fh);
    if (plate && fw > 6 && fh > 6) t.bevel(x + 2, y + 2, fw - 4, fh - 4, -1.6, 1.4);
    const upright = name !== 'top' && name !== 'under';
    for (let k = 0; k < fw; k++)
      for (const j of [0, fh - 1]) t.dot(x + k, y + j, rim, j === 0 ? (upright ? -1.6 : 1) : upright ? 1.2 : -1);
    for (let j = 0; j < fh; j++) {
      const open = part && upright && (name === 'front' || name === 'back');
      const flat = part && !upright;
      // A double chest's halves meet without a rim: the left half's right end and the right half's left one.
      const skipL = (flat && part === 'left' && name === 'top') || (open && part === 'left' && name === 'front');
      if (!skipL && !(part === 'right' && ((flat && name === 'under') || (open && name === 'back'))))
        t.dot(x, y + j, rim, 0.8);
      if (
        !(part === 'left' && ((flat && name === 'under') || (open && name === 'back'))) &&
        !(part === 'right' && ((flat && name === 'top') || (open && name === 'front')))
      )
        t.dot(x + fw - 1, y + j, rim, -1.2);
    }
    if (plate)
      for (const [k, j] of [
        [0, 0],
        [fw - 1, 0],
        [0, fh - 1],
        [fw - 1, fh - 1],
      ])
        t.dot(x + k, y + j, plate, 1);
    if (bands)
      for (let k = 2; k < fw - 2; k++)
        if (!upright || fh > 5) t.dot(x + k, y + Math.floor(fh / 2), bands, k % 2 ? 0.6 : -0.6);
  };
  box(0, 0, w, 5, 14, side);
  box(0, 19, w, 10, 14, side);
  box(0, 0, part ? 1 : 2, 4, 1, (x, y, fw, fh) => t.rect(x, y, fw, fh, lock, 0.6).lift(x, y + fh - 1, -1.6, fw, 1));
  return t;
}

function boat(roll, p, withChest, raft) {
  const t = new Tile(128, withChest ? 128 : 64);
  const wood = boards(t, roll, p);
  if (raft) {
    const stalks = (x, y, w, h) => {
      boards(t, roll, p, { across: true })(x, y, w, h);
      for (let k = 6; k < w; k += 8) t.rect(x + k, y, 1, h, mix(p, '3f6a1c', 0.3), -1);
    };
    box(0, 0, 28, 20, 4, stalks);
    for (const u of [0, 40]) {
      box(u, 24, 2, 2, 18, wood);
      box(u, 24, 1, 6, 7, wood);
    }
  } else {
    box(0, 0, 28, 16, 3, wood);
    box(0, 19, 18, 6, 2, wood);
    box(0, 27, 16, 6, 2, wood);
    box(0, 35, 28, 6, 2, wood);
    box(0, 43, 28, 6, 2, wood);
    for (const v of [0, 20]) {
      box(62, v, 2, 2, 18, wood);
      box(62, v, 1, 6, 7, wood);
    }
  }
  if (withChest) {
    const c = chest(roll, { wood: 'a2702c', rim: '4a3320' });
    const part = (x, y, w, h) =>
      t
        .paste(c, x, y, { x: 14, y: h > 10 ? 1 : 33, w, h })
        .rect(x, y, w, 1, '4a3320')
        .rect(x, y + h - 1, w, 1, '4a3320')
        .rect(x, y, 1, h, '4a3320')
        .rect(x + w - 1, y, 1, h, '4a3320');
    box(0, 59, 12, 4, 12, part);
    box(0, 76, 12, 8, 12, part);
    box(0, 59, 2, 4, 1, (x, y, w, h) => t.rect(x, y, w, h, IRON));
  }
  return t;
}

/** A head: eight pixels a side, with a face on its front drawn as rows of letters. */
function head(t, roll, skin, look, key, hair, rows = 2) {
  box(0, 0, 8, 8, 8, (x, y, w, h, name) => {
    for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) t.dot(x + k, y + j, skin, roll.pick([-0.7, 0, 0, 0.7]));
    if (name === 'under') t.lift(x, y, -1.4, w, h);
    if (hair && name === 'top') t.rect(x, y, w, h, hair, 0.4);
    if (hair && name !== 'top' && name !== 'under')
      for (let k = 0; k < w; k++)
        t.rect(
          x + k,
          y,
          1,
          name === 'front' ? rows : name === 'back' ? 6 : rows + 2 + (k % 3 === 0 ? 1 : 0),
          hair,
          k % 2 ? 0 : -0.8,
        );
  });
  return shape(t, look, key, 8, 8, { by: 0 });
}

const ARMOR = {
  leather: 'b4b4b4',
  chainmail: '8a8a8a',
  iron: 'd4d4d6',
  gold: 'f0cf45',
  diamond: '4fdccb',
  netherite: '463d42',
  copper: 'c97456',
  turtle_scute: '4aa24c',
};
function armor(roll, color, kind) {
  const t = new Tile(64, 32);
  const plate = face(t, roll, color, { light: 1.4, dark: -2 });
  const clear = (x, y, w, h) => t.clear(x, y, w, h);
  if (kind === 'humanoid') {
    box(0, 0, 8, 8, 8, plate);
    clear(16, 0, 8, 8); // open below
    clear(9, 12, 6, 4); // the face
    t.lift(8, 11, -1.6, 8, 1);
    box(16, 16, 8, 12, 4, plate);
    box(40, 16, 4, 12, 4, plate);
    clear(40, 24, 16, 8); // sleeves end above the elbow
    clear(52, 16, 4, 4);
    clear(20, 16, 8, 4);
    t.lift(20, 24, -1.4, 8, 1).lift(23, 21, -1.2, 2, 8);
    box(0, 16, 4, 12, 4, plate);
    clear(0, 20, 16, 6); // boots reach a little above the ankle
    clear(4, 16, 4, 4);
  } else {
    box(16, 16, 8, 12, 4, plate);
    clear(16, 16, 24, 11); // a belt
    box(0, 16, 4, 12, 4, plate);
    clear(0, 29, 16, 3);
    clear(4, 16, 8, 4);
    t.lift(4, 24, -1.4, 4, 1);
  }
  if (color === ARMOR.chainmail) t.each((x, y) => x % 2 === 0 && y % 2 === 0 && t.clear(x, y));
  return t;
}

/** The name Recorder.java gives a 26.3 trim: Java's Objects.hash of its pattern's and its palette's ids. */
function paletted(pattern, palette) {
  const hash = (s) => [...s].reduce((n, c) => (Math.imul(31, n) + c.charCodeAt(0)) | 0, 0);
  const id = (path) => Math.imul(31, hash('minecraft')) + hash(path);
  return ((Math.imul(31, 31 + id(pattern)) + id(palette)) >>> 0).toString(16);
}

export default function sheets(add, tile) {
  const put = (n, fn) => add(`entity/${n}`, fn);

  const chests = {
    normal: { wood: 'a2702c', rim: '4a3320' },
    trapped: { wood: 'a2702c', rim: '4a3320', lock: 'b8402e' },
    christmas: { wood: '8f2416', rim: '4f1a10', lock: 'e8c14a', bands: '3f6a1c' },
  };
  Object.entries(COPPER).forEach(([p, c]) => {
    chests[`copper${p ? `_${p.slice(0, -1)}` : ''}`] = {
      wood: c,
      rim: mix(c, '2a1a14', 0.35),
      plate: mix(c, 'ffffff', 0.25),
      lock: mix(c, 'ffffff', 0.4),
    };
  });
  for (const [n, o] of Object.entries(chests))
    for (const part of ['', 'left', 'right'])
      put(`chest/${n}${part ? `_${part}` : ''}`, (r) =>
        chest(r, {
          ...o,
          ...(part && n === 'christmas' ? { wood: '46601a', rim: '2c3c10', bands: '9a2a1c' } : {}),
          part,
        }),
      );
  put('chest/ender', (r) => {
    const t = chest(r, { wood: '22383c', rim: '14201f', lock: '58e0a0', plate: '7fae9a' });
    for (let k = 0; k < 60; k++) {
      const [x, y] = [r.int(0, 55), r.int(0, 42)];
      if (t.solid(x, y) && y > 5) t.lift(x, y, r.pick([-1.4, 2.4])).lift(x + 1, y, -0.8);
    }
    return t;
  });

  for (const [w, o] of Object.entries({ ...WOODS, bamboo: { plank: 'b7a64d' } })) {
    if (w === 'crimson' || w === 'warped') continue;
    put(`boat/${w}`, (r) => boat(r, o.plank, false, w === 'bamboo'));
    put(`chest_boat/${w}`, (r) => boat(r, o.plank, true, w === 'bamboo'));
  }
  const cart = (r) => {
    const t = new Tile(64, 32);
    box(0, 0, 16, 8, 2, face(t, r, '7a7f84', { by: 0.6 }));
    box(0, 10, 20, 16, 2, face(t, r, '666b70', { by: 0.6 }));
    for (const x of [4, 15, 22, 33]) for (const y of [4, 8]) t.lift(x, y, 2);
    return t;
  };
  put('minecart/minecart', cart);
  put('minecart', cart);
  const stand = (r) => {
    const t = new Tile(64);
    const wood = boards(t, r, '9c7a4a', { size: 8 });
    for (const [u, v, w, h, d] of [
      [0, 0, 2, 7, 2],
      [48, 16, 2, 7, 2],
      [40, 16, 2, 11, 2],
      [32, 16, 2, 12, 2],
      [24, 0, 2, 12, 2],
      [8, 0, 2, 11, 2],
      [16, 0, 2, 7, 2],
      [0, 48, 8, 2, 2],
      [0, 26, 12, 3, 3],
    ])
      box(u, v, w, h, d, wood);
    box(0, 32, 12, 1, 12, face(t, r, 'a3a3a3'));
    return t;
  };
  put('armorstand/armorstand', stand);
  put('armorstand/wood', stand);
  put('end_crystal/end_crystal', (r) => {
    const t = new Tile(128, 64);
    for (const u of [0, 64])
      box(u, 0, 16, 16, 16, (x, y, w, h) => {
        for (let j = 0; j < h; j++)
          for (let k = 0; k < w; k++) {
            const e = Math.min(j, k, h - 1 - j, w - 1 - k);
            if (u === 0 ? e < 2 || Math.abs(j - k) < 1 : true)
              t.dot(
                x + k,
                y + j,
                u === 0 ? 'd8d4e4' : 'c06ad0',
                u === 0 ? (e === 0 ? 1 : -1) : Math.sin(Math.hypot(j - 7.5, k - 7.5) * 1.3) * 1.6,
              );
          }
      });
    box(0, 32, 24, 8, 24, (x, y, w, h) => {
      for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) t.dot(x + k, y + j, '54545a', r.pick([-1, 0, 0, 1]));
      t.bevel(x, y, w, h, 1.4, -1.8);
    });
    return t;
  });
  for (const [p, c] of Object.entries(COPPER)) {
    const golem = (r) => {
      const t = new Tile(64);
      const copper = face(t, r, c, { by: 0.4, light: 1.4, dark: -1.8 });
      for (const [u, v, w, h, d] of [
        [0, 0, 8, 5, 10],
        [0, 15, 8, 6, 6],
        [36, 16, 3, 10, 4],
        [50, 16, 3, 10, 4],
        [0, 27, 4, 5, 4],
        [16, 27, 4, 5, 4],
        [56, 0, 2, 3, 2],
        [37, 8, 2, 4, 2],
        [37, 0, 4, 4, 4],
      ])
        box(u, v, w, h, d, copper);
      for (const x of [11, 15]) t.rect(x, 11, 2, 2, '2a1a14').dot(x, 11, 'ffd695');
      return t.rect(11, 14, 6, 1, mix(c, '000000', 0.3)).lift(7, 23, -1.6, 6, 1);
    };
    put(`copper_golem/${p}copper_golem`, golem); // before 26.1
    if (p) put(`copper_golem/copper_golem_${p.slice(0, -1)}`, golem);
  }

  // Heads.
  const heads = (h, skin, look, key, hair) => (r) => head(new Tile(64, h), r, skin, look, key, hair);
  put(
    'skeleton/skeleton',
    heads(
      32,
      'b4b3b0',
      ['........', '........', '........', '.kk..kk.', '.kk..kk.', '...dd...', '.kdkdkd.', '........'],
      { k: ['3a3a3a', 0], d: ['6a6a68', 0] },
    ),
  );
  put(
    'skeleton/wither_skeleton',
    heads(
      32,
      '343434',
      ['........', '........', '........', '.kk..kk.', '.kk..kk.', '...dd...', '.kdkdkd.', '........'],
      { k: ['0e0e0e', 0], d: ['1c1c1c', 0] },
    ),
  );
  put(
    'creeper/creeper',
    heads(
      32,
      '62ad56',
      ['........', '........', '.kk..kk.', '.kk..kk.', '........', '.k.kk.k.', '..k..k..', '........'],
      { k: ['16261a', 0] },
    ),
  );
  put(
    'zombie/zombie',
    heads(
      64,
      '5a8f4e',
      ['........', '........', '........', '........', '.kk..kk.', '...dd...', '........', '..dddd..'],
      { k: ['1c2a1c', 0], d: ['42703a', 0] },
    ),
  );
  // The player's head is nobody's in particular: a builder with red hair and a moustache.
  for (const kind of ['wide', 'slim'])
    put(
      `player/${kind}/steve`,
      heads(
        64,
        'c08c6c',
        ['........', 'h..hhhhh', 'h.....hh', '........', '.ee..ee.', '........', '..nnnn..', '...mm...'],
        { h: ['8a4a26', 0], e: ['33261f', 0], n: ['8a4a26', 0], m: ['a4624e', 0] },
        '8a4a26',
      ),
    );
  put('piglin/piglin', (r) => {
    const t = new Tile(64);
    const skin = face(t, r, 'e0a086', { by: 0.7, light: 0.8, dark: -1.2 });
    box(0, 0, 10, 8, 8, skin);
    box(31, 1, 4, 4, 1, skin);
    box(2, 4, 1, 2, 1, face(t, r, 'ece4d2'));
    box(2, 0, 1, 2, 1, face(t, r, 'ece4d2'));
    box(39, 6, 1, 5, 4, skin);
    box(51, 6, 1, 5, 4, skin);
    t.rect(9, 11, 2, 1, 'f4ecdc').rect(15, 11, 2, 1, 'f4ecdc').dot(10, 11, '2a1c18').dot(15, 11, '2a1c18');
    return t.dot(33, 3, '8a4c3c', -1).dot(34, 3, '8a4c3c', -1).rect(13, 8, 5, 2, 'c9a24a', 0);
  });
  put('enderdragon/dragon', (r) => {
    const t = new Tile(256);
    const hide = face(t, r, '2a2a2c', { by: 1, light: 1.6, dark: -1 });
    box(176, 44, 12, 5, 16, hide);
    box(112, 30, 16, 16, 16, hide);
    box(0, 0, 2, 4, 6, face(t, r, '8a8a8a'));
    box(112, 0, 2, 2, 4, face(t, r, '8a8a8a'));
    box(176, 65, 12, 4, 16, hide);
    for (const x of [129, 139]) t.rect(x, 51, 4, 2, 'd050f0', 0).rect(x + (x < 132 ? 2 : 1), 51, 1, 2, '1c0a24');
    for (let x = 192; x < 204; x += 2) t.dot(x, 81, 'e0e0da', 0);
    return t;
  });

  // Banners' poles and cloth, shulker boxes, bells, conduits, pots.
  const pole = (r) => {
    const t = new Tile(64);
    box(0, 42, 20, 2, 2, boards(t, r, '8a6a3c', { size: 8 }));
    box(44, 0, 2, 42, 2, boards(t, r, '8a6a3c', { size: 8 }));
    return t;
  };
  put('banner/banner_base', pole);
  put('banner_base', pole);
  const shulker = (c) => (r) => {
    const t = new Tile(64);
    const shell = (x, y, w, h, name) => {
      face(t, r, c, { by: 0.4, light: 1.4, dark: -1.8 })(x, y, w, h);
      if (w === 16 && h === 16) t.bevel(x + 4, y + 4, 8, 8, name === 'top' ? -1.2 : 1, name === 'top' ? 1 : -1.2);
    };
    box(0, 0, 16, 12, 16, shell);
    box(0, 28, 16, 8, 16, shell);
    // The closed lid overlaps the base by four pixels. Its teeth reach all the way down; between them the base's dark
    // rim shows. Only one of the two is painted at each spot, as they lie in the same plane.
    for (let x = 0; x < 64; x++) {
      const tooth = x % 16 < 3 || x % 16 > 12 || Math.abs((x % 16) - 7.5) < 2;
      t.clear(x, 44, 1, 2);
      if (tooth) t.clear(x, 46, 1, 2).lift(x, 27, -1.6).lift(x, 48, -4);
      else t.clear(x, 26, 1, 2).lift(x, 25, -1.6).lift(x, 46, -5.5).lift(x, 47, -4);
    }
    return t;
  };
  for (const [dye, c] of Object.entries(SHULKERS)) put(`shulker/shulker${dye && `_${dye}`}`, shulker(c));
  put('bell/bell_body', (r) => {
    const t = new Tile(32);
    const gold = face(t, r, 'e8bb42', { by: 0.4, light: 1.6, dark: -2 });
    box(0, 0, 6, 7, 6, gold);
    box(0, 13, 8, 2, 8, gold);
    for (const x of [0, 6, 12, 18]) t.lift(x, 10, -1.4, 6, 1).lift(x, 11, 1, 6, 1);
    return t;
  });
  put('conduit/base', (r) => {
    const t = new Tile(32, 16);
    box(0, 0, 6, 6, 6, (x, y, w, h) => {
      face(t, r, 'a6927a')(x, y, w, h);
      t.rect(x + 2, y + 2, 2, 2, '5f4c3c').lift(x + 2, y + 2, -1.4, 2, 1);
    });
    return t;
  });
  const CLAY = '8f4e3c';
  put('decorated_pot/decorated_pot_base', (r) => {
    const t = new Tile(32);
    const clay = face(t, r, CLAY, { by: 0.5 });
    clay(0, 13, 14, 14);
    clay(14, 13, 14, 14);
    box(0, 0, 8, 3, 8, clay);
    box(0, 5, 6, 1, 6, clay);
    return t.rect(10, 2, 4, 4, '3a1c16').rect(9, 3, 6, 2, '3a1c16').rect(11, 1, 2, 6, '3a1c16');
  });
  const pot = (r) => {
    const t = mottle(new Tile().fill(CLAY), r, { by: 0.3 });
    return t
      .lift(0, 0, 1.4, 16, 1)
      .lift(0, 2, -1.4, 16, 1)
      .lift(0, 13, -1.4, 16, 1)
      .lift(0, 15, -1.6, 16, 1)
      .lift(1, 0, 0.8, 1, 16)
      .lift(14, 0, -1.4, 1, 16);
  };
  put('decorated_pot/decorated_pot_side', pot);
  for (const n of 'angler archer arms_up blade brewer burn danger explorer flow friend guster heart heartbreak howl miner mourner plenty prize scrape sheaf shelter skull snort'.split(
    ' ',
  ))
    put(`decorated_pot/${n}_pottery_pattern`, (r) => {
      // The sherd's own mark, so a pot shows what it was made of.
      const t = pot(r).lift(3, 4, 0.6, 10, 8);
      const sherd = tile(`item/${n}_pottery_sherd`);
      return t.each((x, y) => {
        const i = sherd.i(x, y);
        if (sherd.inks[sherd.ink[i]] === '4a241c') t.dot(x, y, '4a241c', 0).lift(x + 1, y + 1, 0.8);
      });
    });

  // What armor stands wear and hold. Minecraft 1.21.1 has its armor and elytra under other names.
  const worn = (n, sheet, paint) => {
    put(`equipment/${sheet}/${n}`, paint);
    const [, metal, over = ''] = n.match(/^([a-z]+?)(?:_scute)?(_overlay)?$/);
    if (n !== 'copper') add(`models/armor/${metal}_layer_${sheet === 'humanoid' ? 1 : 2}${over}`, paint);
  };
  for (const [n, c] of Object.entries(ARMOR)) {
    worn(n, 'humanoid', (r) => armor(r, c, 'humanoid'));
    if (n !== 'turtle_scute') worn(n, 'humanoid_leggings', (r) => armor(r, c, 'leggings'));
  }
  worn('leather_overlay', 'humanoid', () =>
    new Tile(64, 32)
      .rect(20, 28, 8, 1, '5a3a24')
      .rect(0, 31, 16, 1, '5a3a24')
      .rect(0, 11, 32, 1, '5a3a24', -1)
      .clear(8, 11, 8, 1),
  );
  worn('leather_overlay', 'humanoid_leggings', () => new Tile(64, 32).rect(16, 28, 24, 1, '5a3a24'));
  for (const n of ['equipment/wings/elytra', 'elytra'])
    put(n, (r) => {
      const t = new Tile(64, 32);
      box(22, 0, 10, 20, 2, (x, y, w, h) => {
        for (let j = 0; j < h; j++)
          for (let k = 0; k < w; k++) t.dot(x + k, y + j, '8a8a94', (k + Math.floor(j / 3)) % 3 === 0 ? -1.4 : 0.4);
      });
      return strokes(t, r, { n: 10, len: [2, 4], by: 0.8, down: true, box: [22, 2, 24, 20] });
    });
  for (const n of ['trident/trident', 'trident'])
    put(n, (r) => {
      const t = new Tile(32);
      const prongs = face(t, r, '7fd4c4', { by: 0.4, light: 1.2, dark: -1.6 });
      box(0, 6, 1, 25, 1, face(t, r, '3f8f86', { by: 0.6, light: 1, dark: -1.2 }));
      box(4, 0, 3, 2, 1, prongs);
      box(0, 0, 1, 4, 1, prongs);
      box(4, 3, 1, 4, 1, prongs);
      return t;
    });
  const TRIMS = {
    _amethyst: '9a5cc6',
    _copper: 'b4684d',
    _copper_darker: '8a4a34',
    _diamond: '6eecd2',
    _diamond_darker: '3aa89a',
    _emerald: '11a036',
    _gold: 'deb12d',
    _gold_darker: 'a8801c',
    _iron: 'dfe3e4',
    _iron_darker: 'a0a4a6',
    _lapis: '416e97',
    _netherite: '625859',
    _netherite_darker: '3c3436',
    _quartz: 'e3d4c4',
    _redstone: '971607',
    _resin: 'fc7812',
  };
  for (const part of ['helmet', 'chestplate', 'leggings', 'boots'])
    for (const [name, c] of Object.entries(TRIMS))
      add(`trims/items/${part}_trim${name}`, () => {
        const worn = tile(`item/iron_${part}`);
        const t = new Tile();
        t.settle = false;
        return t.each((x, y) => worn.solid(x, y) && !worn.solid(x, y + 1) && t.dot(x, y, c));
      });
  // Trims on worn armor, under the names versions before 1.21.2, before 26.3 and since have: the smithing template's mark on the chest
  // and the helmet, and a line along each edge.
  const trim = (pattern, color, sheet) => () => {
    const t = new Tile(64, 32);
    t.settle = false;
    const suit = tile(`entity/equipment/${sheet}/iron`);
    const on = (x, y, tone = 0) => suit.solid(x, y) && t.dot(x, y, color, tone);
    const line = (x, y, w) => {
      for (let k = 0; k < w; k++) on(x + k, y, k % 4 === 3 ? -1.2 : 0.6);
    };
    const template = tile(`item/${pattern}_armor_trim_smithing_template`);
    const mark = (x0, y0, rows) =>
      template.each((x, y, i) => template.ink[i] === 2 && y < 4 + rows && on(x0 + x - 4, y0 + y - 4, x > 7 ? -1 : 0.6));
    if (sheet === 'humanoid') {
      for (const x of [20, 32]) mark(x, 21, 7);
      mark(8, 8, 3);
      line(0, 15, 32);
      line(40, 23, 16);
      line(0, 27, 16);
    } else {
      line(16, 28, 24);
      line(0, 21, 16);
      for (const x of [4, 12]) mark(x - 1, 22, 5);
    }
    return t;
  };
  for (const pattern of 'bolt coast dune eye flow host raiser rib sentry shaper silence snout spire tide vex ward wayfinder wild'.split(
    ' ',
  ))
    for (const [name, c] of Object.entries(TRIMS))
      for (const sheet of ['humanoid', 'humanoid_leggings']) {
        const part = sheet === 'humanoid' ? '' : '_leggings';
        add(`trims/entity/${sheet}/${pattern}${name}`, trim(pattern, c, sheet));
        add(`trims/models/armor/${pattern}${part}${name}`, trim(pattern, c, sheet));
        add(
          `litescape:paletted/${paletted(`trims/entity/${sheet}/${pattern}`, `trim/${name.slice(1)}`)}`,
          trim(pattern, c, sheet),
        );
      }
  // Signs and beds, as versions before 26.2 lay them out.
  for (const [w, o] of Object.entries({ ...WOODS, bamboo: { plank: 'c1ad52', bark: '7f903c' } })) {
    put(`signs/${w}`, (r) => {
      const t = new Tile(64, 32);
      box(0, 0, 24, 12, 2, boards(t, r, o.plank, { across: true }));
      box(0, 14, 2, 14, 2, boards(t, r, o.bark, { size: 8 }));
      return t;
    });
    put(`signs/hanging/${w}`, (r) => {
      const t = new Tile(64, 32);
      const iron = (x, y, fw, fh) => {
        for (let j = 0; j < fh; j++)
          for (let k = 0; k < fw; k++)
            if ((j % 3 === 0) === (k % 2 === 1) || fw > 4) t.dot(x + k, y + j, SLATE, j % 3 === 0 ? 1 : -0.6);
      };
      box(0, 0, 16, 2, 4, boards(t, r, o.core ?? o.plank, { size: 4 }));
      box(0, 12, 14, 10, 2, boards(t, r, o.plank, { across: true }));
      for (const [u, n] of [
        [0, 3],
        [6, 3],
        [14, 12],
      ])
        iron(u, 6, n, 6);
      return t;
    });
  }
  for (const dye of Object.keys(DYES))
    put(`bed/${dye}`, (r) => {
      const t = new Tile(64);
      const [up, foot] = [tile(`block/${dye}_bed_head_up`), tile(`block/${dye}_bed_foot_up`)];
      const under = tile('block/bed_down');
      const edge = tile(`block/${dye}_bed_foot_west`);
      const side = (y0) => {
        for (let j = 0; j < 16; j++)
          for (let k = 0; k < 6; k++) {
            const i = edge.i(j, 7 + k);
            t.dot(5 - k, y0 + j, edge.inks[edge.ink[i]], edge.tone[i]).dot(
              22 + k,
              y0 + j,
              edge.inks[edge.ink[i]],
              edge.tone[i],
            );
          }
      };
      t.paste(up, 6, 6).paste(under, 28, 6).paste(foot, 6, 28).paste(under, 28, 28);
      side(6);
      side(28);
      t.paste(under, 6, 0, { h: 6 }).paste(edge, 22, 22, { y: 7, h: 6 });
      for (const v of [0, 6, 12, 18]) box(50, v, 3, 3, 3, boards(t, r, 'a2834f', { size: 4 }));
      return t;
    });
}
