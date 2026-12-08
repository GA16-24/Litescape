// Furniture and machines that aren't redstone: workbenches, ovens, shelves, pots, lights and fire.
import { mix, noise, Tile } from './paint.mjs';
import { blank, shape } from './sprites.mjs';
import { cobbles, fibres, grains, ingot, knit, mottle, planks, slab, stone, strokes } from './surfaces.mjs';
import { WOODS } from './wood.mjs';

const OAK = WOODS.oak.plank;

/** A border of boards around a tile. */
export function frame(t, roll, color, w = 2) {
  const f = fibres(roll, color, { by: 0.6 });
  t.each((x, y) => {
    if (Math.min(x, y, 15 - x, 15 - y) >= w) return;
    const upright = Math.min(x, 15 - x) < w;
    const i = upright ? f.i(x, y) : f.i(y, x);
    t.dot(x, y, color, f.tone[i]);
  });
  t.bevel(0, 0, 16, 16, 1.4, -1.8);
  return t
    .lift(w, w - 1, -1.2, 16 - 2 * w, 1)
    .lift(w - 1, w, -1, 1, 16 - 2 * w)
    .lift(w, w, -2.2, 16 - 2 * w, 1)
    .lift(w, w + 1, -1.4, 1, 15 - 2 * w);
}
/** Machine stone: a dressed block with a sunk face. */
const casing = (r, color, face = true) => {
  const t = slab(r, color, { face: 0.5 });
  return face ? t.lift(0, 4, -1.2, 16, 1).lift(0, 5, 0.9, 16, 1) : t;
};
const BOOKS = ['8e3a2e', '3f5f86', '4f7a3c', '8a6a2c', '6a4580', 'a3602c', '2f6e6a'];
function books(t, roll, x0, y0, w, h) {
  t.rect(x0, y0, w, h, '2c1e12', -0.5);
  let x = x0;
  let last = -1;
  while (x < x0 + w) {
    const wide = Math.min(roll.pick([1, 2, 2, 3]), x0 + w - x);
    const tall = h - roll.pick([0, 0, 1, 1, 2]);
    let k = roll.int(0, BOOKS.length - 1);
    if (k === last) k = (k + 1) % BOOKS.length;
    last = k;
    for (let j = 0; j < wide; j++)
      t.rect(x + j, y0 + h - tall, 1, tall, BOOKS[k], j === 0 ? 1 : j === wide - 1 ? -1.2 : 0);
    if (wide > 1) t.dot(x, y0 + h - tall + 1, 'd9b860').dot(x + 1, y0 + h - tall + 1, 'd9b860', -1);
    x += wide;
  }
  return t;
}
const flames = (t, roll, x0, y0, w, h, hot = 'fbe27a', warm = 'ee8f2c', red = 'b8401a') => {
  for (let x = 0; x < w; x++) {
    const tall = h - roll.int(0, Math.max(1, Math.floor(h / 2)));
    for (let k = 0; k < tall; k++)
      t.dot(x0 + x, y0 + h - 1 - k, k < tall * 0.35 ? hot : k < tall * 0.75 ? warm : red, 0);
  }
  return t;
};
/** Fire that licks up a whole tile. */
function fire(roll, hot, warm, red) {
  const t = blank();
  const a = noise(roll, 16, 16, 6, 3);
  const tongues = Array.from({ length: 16 }, (_, x) => 7 + Math.abs(Math.sin(x * 0.85 + roll() * 0.8)) * 8);
  return t.each((x, y, i) => {
    const up = (16 - y) / tongues[x];
    if (up > 1 || (up > 0.45 && a[i] < -0.55)) return;
    t.dot(x, y, up < 0.28 ? hot : up < 0.66 ? warm : red, a[i] > 0.4 ? 1 : 0);
  });
}
/** A torch: the handle runs down from 7,8 and the flame fills 6..9, 5..8. */
export function torch(flame, glow, wood = '7a5c36') {
  const t = blank();
  for (let y = 8; y < 16; y++) t.dot(7, y, wood, 1 - (y - 8) * 0.15).dot(8, y, wood, -1.2 - (y - 8) * 0.1);
  t.dot(7, 13, wood, -0.6);
  return t.dot(7, 6, glow, 1).dot(8, 6, glow, 0).dot(7, 7, flame, 0.6).dot(8, 7, flame, -1);
}

/** Shulker boxes by dye; '' is the undyed one. */
export const SHULKERS = {
  '': '976797',
  black: '19191e',
  blue: '2c2e8c',
  brown: '6a4224',
  cyan: '147987',
  gray: '373b3e',
  green: '4f641f',
  light_blue: '31a3d4',
  light_gray: '7c7c73',
  lime: '63ac17',
  magenta: 'ad36a3',
  orange: 'ea6a08',
  pink: 'e67a9d',
  purple: '67209c',
  red: '8c1f1e',
  white: 'd7dcdd',
  yellow: 'f8bc1d',
};

export default function workshop(add) {
  // Benches.
  add('block/crafting_table_top', (r) => {
    const t = mottle(new Tile().fill('8a5634'), r, { by: 0.3 });
    for (const k of [2, 6, 10])
      t.lift(k, 2, -2, 1, 12)
        .lift(2, k, -2, 12, 1)
        .lift(k + 1, 2, 0.8, 1, 12)
        .lift(2, k + 1, 0.8, 12, 1);
    return frame(t, r, '65401f', 2);
  });
  const bench = (r, tools) => {
    const t = planks(r, '8d7045');
    t.rect(0, 0, 16, 3, '74512f').lift(0, 0, 1.4, 16, 1).lift(0, 2, -1.4, 16, 1).lift(0, 3, -1.2, 16, 1);
    t.rect(0, 3, 2, 13, '6b4a2a')
      .rect(14, 3, 2, 13, '6b4a2a')
      .lift(0, 3, 1, 1, 13)
      .lift(1, 3, -1.4, 1, 13)
      .lift(14, 3, 1, 1, 13)
      .lift(15, 3, -1.4, 1, 13);
    return shape(t, tools, { s: 'b9bcc0', w: '5a3a1e', k: '3a2a1c' }, 3, 5);
  };
  add('block/crafting_table_front', (r) =>
    bench(r, [
      '..........',
      'sss....w..',
      'sssss..ww.',
      '.sssss..ww',
      '..sssssw.w',
      '....ssswww',
      '..........',
      '..........',
    ]),
  );
  add('block/crafting_table_side', (r) =>
    bench(r, [
      '.ssss.....',
      '.ssss..s..',
      '.ssss..s..',
      '...w...s..',
      '...w...s..',
      '...w..www.',
      '...w...w..',
      '...w...w..',
    ]),
  );
  add('block/cartography_table_top', (r) => {
    const t = planks(r, '4c3622');
    t.lift(0, 0, -0.8, 16, 16)
      .rect(2, 3, 11, 9, 'cdb98c')
      .bevel(2, 3, 11, 9, 1, -1.6)
      .lift(2, 12, -2.4, 12, 1)
      .lift(13, 3, -2, 1, 9);
    const a = noise(r, 16, 16, 4, 4);
    t.each(
      (x, y, i) => x > 2 && x < 12 && y > 3 && y < 11 && a[i] > 0.1 && t.dot(x, y, a[i] > 0.4 ? 'a9a868' : 'c4b98a'),
    );
    for (const [x, y] of [
      [4, 10],
      [5, 10],
      [6, 9],
      [8, 8],
      [9, 7],
      [10, 6],
    ])
      t.dot(x, y, '8a4a34');
    return t
      .dot(10, 5, 'b03a2c', 1)
      .dot(11, 4, 'b03a2c', 1)
      .dot(9, 4, 'b03a2c', 1)
      .dot(11, 6, 'b03a2c', 1)
      .dot(9, 6, 'b03a2c', 1);
  });
  const desk = (r, c) => {
    const t = planks(r, c);
    return t.lift(0, 0, 1.4, 16, 1).rect(0, 2, 1, 14, c, 1).rect(15, 2, 1, 14, c, -2);
  };
  add('block/cartography_table_side1', (r) => desk(r, '4a3524').rect(5, 3, 6, 5, 'cfbe94', 0).lift(5, 7, -1.4, 6, 1));
  add('block/cartography_table_side2', (r) => {
    const t = desk(r, '4a3424');
    for (const x of [2, 6, 10]) t.rect(x, 8, 4, 7, '2a1c10').rect(x, 10, 3, 5, 'd2c297', 0.4).lift(x, 10, 0.8, 3, 1);
    return t;
  });
  add('block/cartography_table_side3', (r) => desk(r, '452d16'));
  add('block/fletching_table_top', (r) => {
    const t = frame(planks(r, 'cdbd8c'), r, 'b8a26c', 2);
    for (let k = 0; k < 8; k++) t.dot(4 + k, 11 - k, '7a5c38', 0);
    return t
      .dot(12, 3, '6e6e72', 1)
      .dot(11, 3, '6e6e72')
      .dot(12, 4, '6e6e72', -1)
      .dot(3, 12, 'eeeeea')
      .dot(3, 11, 'eeeeea')
      .dot(4, 12, 'eeeeea', -1)
      .dot(2, 12, 'eeeeea');
  });
  add('block/fletching_table_side', (r) => {
    const t = desk(r, 'c2aa80');
    for (const [x, c] of [
      [4, 'f0f0ec'],
      [8, 'c94c3c'],
      [11, '8aa6c8'],
    ])
      t.rect(x, 5, 2, 5, c)
        .lift(x + 1, 5, -1.4, 1, 5)
        .rect(x, 10, 1, 4, '7a5c38');
    return t;
  });
  add('block/fletching_table_front', (r) => {
    const t = desk(r, 'b29d72');
    t.each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 8.5);
      if (d < 5.2)
        t.dot(x, y, d < 1.4 ? 'b8382c' : d < 2.8 ? 'e9e2cf' : d < 4 ? 'b8382c' : 'e9e2cf', x + y < 15 ? 0.6 : -0.6);
    });
    return t;
  });
  add('block/smithing_table_top', (r) => {
    const t = ingot(r, '3a3c48', { glint: 0 });
    return t
      .rect(5, 6, 6, 4, '4b4e5c')
      .bevel(5, 6, 6, 4, 1.8, -1.8)
      .dot(2, 2, '8a8d98')
      .dot(13, 2, '8a8d98')
      .dot(2, 13, '8a8d98')
      .dot(13, 13, '8a8d98');
  });
  const smith = (r, front) => {
    const t = planks(r, '3b2222').rect(0, 0, 16, 5, '343642').bevel(0, 0, 16, 5, 1.6, -1.8);
    return front
      ? shape(t, ['ssssss', 'ssssss', '..ww..', '..ww..', '..ww..', '..ww..'], { s: '6d7080', w: '6b4a2c' }, 5, 7)
      : t.rect(3, 7, 3, 8, '2a1718').rect(10, 7, 3, 8, '2a1718').lift(3, 7, -1, 3, 1).lift(10, 7, -1, 3, 1);
  };
  add('block/smithing_table_front', (r) => smith(r, 1));
  add('block/smithing_table_side', (r) => smith(r, 0));
  add('block/smithing_table_bottom', (r) => planks(r, '401e1a'));
  add('block/loom_top', (r) => {
    const t = frame(knit(r, 'cfc3a4', { by: 0.6 }), r, '86673f', 3);
    return t.lift(3, 7, -1.8, 10, 1).lift(3, 8, 1, 10, 1);
  });
  add('block/loom_front', (r) => {
    const t = planks(r, '8d6c42').rect(3, 2, 10, 11, 'e2dac4');
    for (let x = 3; x < 13; x += 2) t.lift(x, 2, -2, 1, 11);
    for (let y = 8; y < 13; y++)
      for (let x = 3; x < 13; x++) t.dot(x, y, (x + y) % 4 < 2 ? 'b4604c' : 'd8c9a4', x % 2 ? 0.5 : -0.5);
    return t.rect(2, 7, 12, 1, '5a3f22', 0.5).lift(2, 13, -2, 12, 1);
  });
  add('block/loom_side', (r) => desk(r, '8a5f42').rect(5, 4, 6, 6, 'a87a58').bevel(5, 4, 6, 6, 1, -1.6));
  add('block/loom_bottom', (r) => planks(r, '4c3c24'));

  // Stoves.
  const mouth = (t, roll, lit, x, y, w, h) => {
    t.rect(x, y, w, h, '1c1816').lift(x, y, -1, w, 1);
    return lit
      ? flames(t, roll, x + 1, y + 1, w - 2, h - 1)
      : t
          .rect(x + 1, y + h - 2, w - 2, 2, '38302a', 0)
          .lift(x + 2, y + h - 2, 1.6)
          .lift(x + w - 4, y + h - 2, 1.2);
  };
  const oven = (r, lit) => {
    const t = casing(r, lit ? '787673' : '6c6b6b');
    for (const x of [3, 6, 9, 12]) t.rect(x, 2, 2, 1, '222020', 0).lift(x, 3, 1.2, 2, 1);
    t.bevel(2, 7, 12, 9, 1.4, -1.4);
    return mouth(t, r, lit, 4, 9, 8, 6).rect(4, 9, 1, 1, '6c6b6b', -1).rect(11, 9, 1, 1, '6c6b6b', -1);
  };
  add('block/furnace_front', (r) => oven(r, false));
  add('block/furnace_front_on', (r) => oven(r, true));
  add('block/furnace_side', (r) => casing(r, '797878'));
  add('block/furnace_top', (r) => slab(r, '6e6e6e', { face: 0.5 }).bevel(3, 3, 10, 10, -1.6, 1.2));
  const blast = (r, c = '6c6b6c') => {
    const t = casing(r, c, false).lift(0, 8, -2, 16, 1).lift(0, 9, 1.2, 16, 1);
    for (const x of [2, 13]) for (const y of [2, 6, 11, 14]) t.lift(x, y, 2.2).lift(x, y + 1, -1.4);
    return t;
  };
  add('block/blast_furnace_side', (r) => blast(r));
  add('block/blast_furnace_top', (r) => {
    const t = slab(r, '565556', { face: 0.3 }).bevel(2, 2, 12, 12, -1.4, 1.2);
    for (const y of [4, 7, 10]) t.rect(4, y, 8, 2, '232223').lift(4, y + 1, 1.2, 8, 1);
    return t;
  });
  for (const lit of [0, 1])
    add(`block/blast_furnace_front${lit ? '_on' : ''}`, (r) => {
      const t = blast(r, '757474');
      t.rect(4, 2, 8, 4, '2b2a2b').lift(4, 2, -1.2, 8, 1);
      for (const x of [5, 7, 9, 11]) t.rect(x, 2, 1, 4, '4a494a', 1);
      return lit
        ? flames(mouth(t, r, false, 4, 11, 8, 3), r, 5, 11, 6, 3, 'fff2b8', 'f6b54a', 'd9742a')
        : mouth(t, r, false, 4, 11, 8, 3);
    });
  const smoker = (r) => {
    const t = planks(r, '6b5738')
      .rect(0, 0, 16, 4, '6e6c69')
      .bevel(0, 0, 16, 4, 1.4, -1.8)
      .rect(0, 13, 16, 3, '6e6c69')
      .bevel(0, 13, 16, 3, 1.2, -1.8);
    return t.rect(0, 4, 2, 9, '4c3820').rect(14, 4, 2, 9, '4c3820').lift(0, 4, 1, 1, 9).lift(14, 4, 1, 1, 9);
  };
  add('block/smoker_side', (r) => smoker(r));
  for (const lit of [0, 1])
    add(`block/smoker_front${lit ? '_on' : ''}`, (r) =>
      mouth(smoker(r).rect(4, 5, 8, 1, '232019', 0).rect(5, 6, 6, 1, '8a7a60', 0), r, lit, 4, 8, 8, 6),
    );
  add('block/smoker_top', (r) => {
    const t = slab(r, '5b5a57', { face: 0.4 });
    for (const [x, y] of [
      [4, 4],
      [9, 4],
      [4, 9],
      [9, 9],
    ])
      t.rect(x, y, 3, 3, '262523').lift(x, y + 2, 1, 3, 1);
    return t;
  });
  add('block/smoker_bottom', (r) => slab(r, '6b6a68'));

  // Storage.
  add('block/bookshelf', (r) => {
    const t = planks(r, OAK);
    books(t, r, 1, 2, 14, 5);
    books(t, r, 1, 9, 14, 5);
    t.rect(0, 0, 16, 2, OAK)
      .rect(0, 7, 16, 2, OAK)
      .rect(0, 14, 16, 2, OAK)
      .rect(0, 2, 1, 12, OAK)
      .rect(15, 2, 1, 12, OAK, -1.4);
    for (const y of [0, 7, 14]) t.lift(0, y, 1, 16, 1).lift(0, y + 1, -1.2, 16, 1);
    return t;
  });
  const slots = [
    [0, 6],
    [6, 5],
    [11, 5],
  ];
  const rack = (r, full) => {
    const t = planks(r, full ? 'a5854f' : '9f8150');
    const colors = [...BOOKS];
    for (const y of [0, 8])
      slots.forEach(([x, w], k) => {
        t.rect(x + 1, y + 1, w - 1, 6, '33230f', 0).lift(x + 1, y + 1, -1.4, w - 1, 1);
        if (full) {
          const c = colors[(k + (y ? 3 : 0)) % colors.length];
          t.rect(x + 2, y + 2, w - 3, 5, c)
            .lift(x + 2, y + 2, 1.2, 1, 5)
            .lift(x + w - 2, y + 2, -1.4, 1, 5)
            .dot(x + 3, y + 3, 'd9b860')
            .dot(x + 2, y + 5, 'd9b860', -1);
        }
        t.lift(x + 1, y + 7, 1, w - 1, 1);
      });
    return t.rect(15, 0, 1, 16, OAK, -1.6);
  };
  add('block/chiseled_bookshelf_empty', (r) => rack(r, false));
  add('block/chiseled_bookshelf_occupied', (r) => rack(r, true));
  const board = (c) => (r) => frame(planks(r, c), r, mix(c, '000000', 0.08), 2);
  add('block/chiseled_bookshelf_side', board('b39158'));
  add('block/chiseled_bookshelf_top', board('b5945b'));
  add('block/barrel_side', (r) => {
    const t = fibres(r, '725534');
    for (const x of [0, 4, 8, 12]) t.lift(x, 0, -2.4, 1, 16).lift(x + 1, 0, 0.8, 1, 16);
    for (const y of [2, 12])
      t.rect(0, y, 16, 2, '5b5a58')
        .lift(0, y, 1.2, 16, 1)
        .lift(0, y + 1, -1.2, 16, 1)
        .lift(0, y + 2, -1.6, 16, 1);
    for (const x of [3, 11]) t.dot(x, 2, '8f8e8c').dot(x, 12, '8f8e8c');
    return t;
  });
  const lid = (c, open) => (r) => {
    const t = planks(r, c);
    t.each((x, y) => {
      const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5), (Math.abs(x - 7.5) + Math.abs(y - 7.5)) * 0.72);
      if (e > 6.3) t.dot(x, y, '6a4c2b', e > 7.4 ? (x + y < 15 ? 1 : -1) : -1.4);
      else if (open) t.dot(x, y, e > 4.8 && x + y > 15 ? '5a3d20' : '2a1b0c', e > 4.8 ? 0.6 : y % 4 === 3 ? -1 : 0.6);
    });
    return open ? t : t.rect(7, 7, 2, 2, '4d3418', -0.5).lift(7, 9, 1, 2, 1);
  };
  add('block/barrel_top', lid('947044', 0));
  add('block/barrel_top_open', lid('7a5830', 1));
  add('block/barrel_bottom', (r) => lid('7c5c36', 0)(r).rect(7, 7, 2, 3, '7c5c36', 0));
  for (const [n, c] of Object.entries(SHULKERS))
    add(`block/${n ? `${n}_` : ''}shulker_box`, (r) => slab(r, c, { face: 0.3 }).bevel(4, 4, 8, 8, -1.2, 1));

  // Vessels.
  const IRON = '4a494b';
  const iron = (r, c = IRON) => slab(r, c, { face: 0.35, light: 1.6 });
  add('block/cauldron_side', (r) => iron(r).lift(0, 3, -1.6, 16, 1).lift(0, 4, 1, 16, 1).lift(0, 12, -1.4, 16, 1));
  add('block/cauldron_inner', (r) => mottle(new Tile().fill('313135'), r, { by: 0.4 }).lift(0, 0, 1, 16, 2));
  add('block/cauldron_top', (r) => iron(r).bevel(1, 1, 14, 14, -1.2, 1).clear(2, 2, 12, 12));
  add('block/cauldron_bottom', (r) => {
    const t = mottle(new Tile().fill('2b2b30'), r, { by: 0.4 });
    return t.clear(4, 0, 8, 16).clear(0, 4, 16, 8);
  });
  add('block/hopper_outside', (r) =>
    mottle(new Tile().fill('434244'), r, { by: 0.3 })
      .lift(0, 0, 1.6, 16, 1)
      .lift(0, 5, -1.4, 16, 1)
      .lift(0, 12, -1.2, 16, 1)
      .lift(0, 6, 0.8, 16, 1)
      .lift(4, 6, 0.8, 1, 6)
      .lift(11, 6, -1, 1, 6),
  );
  add('block/hopper_inside', (r) => mottle(new Tile().fill('313135'), r, { by: 0.4 }));
  add('block/hopper_top', (r) => iron(r, '4c4b4c').bevel(1, 1, 14, 14, -1.2, 1).clear(2, 2, 12, 12));
  add('block/composter_side', (r) => {
    const t = fibres(r, '744a24');
    for (const x of [3, 8, 12]) t.lift(x, 2, -2.6, 1, 12).lift(x + 1, 2, 1, 1, 12);
    return t
      .lift(0, 0, 1.4, 16, 1)
      .lift(0, 1, -1, 16, 1)
      .lift(0, 2, -1.8, 16, 1)
      .lift(0, 13, -1.8, 16, 1)
      .lift(0, 14, 1, 16, 1)
      .lift(0, 15, -1.2, 16, 1);
  });
  add('block/composter_top', (r) => fibres(r, '996334').bevel(0, 0, 16, 16, 1.2, -1.4).clear(2, 2, 12, 12));
  add('block/composter_bottom', (r) => planks(r, '754820'));
  add('block/composter_compost', (r) =>
    cobbles(r, '593d18', { n: 20, gap: -1.6 })
      .clear(0, 0, 16, 2)
      .clear(0, 14, 16, 2)
      .clear(0, 0, 2, 16)
      .clear(14, 0, 2, 16),
  );
  add('block/composter_ready', (r) => {
    const t = cobbles(r, '6a4a20', { n: 20, gap: -1.6 });
    for (let k = 0; k < 22; k++) t.dot(r.int(2, 13), r.int(2, 13), 'e2dccb', r.pick([-1, 0, 1]));
    return t.clear(0, 0, 16, 2).clear(0, 14, 16, 2).clear(0, 0, 2, 16).clear(14, 0, 2, 16);
  });
  add('block/flower_pot', (r) => {
    const t = mottle(new Tile().rect(5, 5, 6, 11, '7e4736'), r, { by: 0.3 });
    return t
      .lift(5, 5, 1.2, 6, 1)
      .lift(5, 10, 1.4, 6, 1)
      .lift(5, 11, -1.6, 6, 1)
      .lift(5, 10, 0.8, 1, 6)
      .lift(10, 10, -1.2, 1, 6)
      .lift(5, 15, -1, 6, 1);
  });
  add('block/brewing_stand_base', (r) => cobbles(r, '756a6a', { n: 12, gap: -1.8 }));
  // The stand's rod, and one arm on each half: empty on the left, holding a bottle on the right.
  add('block/brewing_stand', () => {
    const t = blank();
    const G = '8ba3aa';
    for (let y = 2; y < 16; y++) t.dot(7, y, y < 5 ? 'e8a83a' : '8f6a3a', 1).dot(8, y, y < 5 ? 'e8a83a' : '8f6a3a', -1);
    for (let x = 2; x < 7; x++)
      t.dot(x, 8 - (x < 4 ? 0 : 1), '6f6a6a', 0.6).dot(x, 9 - (x < 4 ? 0 : 1), '6f6a6a', -1.4);
    for (let x = 9; x < 14; x++) t.dot(x, 8 - (x > 11 ? 0 : 1), '6f6a6a', 0.6);
    t.art(['.gg.', '.gg.', 'gwwg', 'gwwg', 'gwwg', '.gg.'], { g: [G, 0], w: ['80465a', 0.5] }, 11, 8);
    return t.dot(2, 10, '6f6a6a', 0).dot(2, 11, '6f6a6a', -1);
  });
  add('block/lectern_top', (r) => {
    const t = planks(r, 'ae8a53');
    return t
      .lift(0, 1, 1.4, 16, 1)
      .lift(0, 12, -2, 16, 1)
      .lift(0, 13, 1, 16, 1)
      .lift(0, 1, 1, 1, 13)
      .lift(15, 1, -1.6, 1, 13);
  });
  add('block/lectern_base', (r) => planks(r, 'a3794a'));
  add('block/lectern_front', (r) => {
    const t = planks(r, '8a6b3c');
    books(t, r, 1, 2, 6, 4);
    books(t, r, 1, 8, 6, 4);
    return t.lift(8, 3, 1.2, 1, 13).lift(15, 3, -1.6, 1, 13).lift(0, 0, 1, 1, 13).lift(7, 0, -1.6, 1, 13);
  });
  add('block/lectern_sides', (r) => planks(r, '967544').lift(2, 8, 1, 13, 1).lift(0, 0, 1, 16, 1).lift(0, 4, 1, 16, 1));
  add('block/grindstone_round', (r) =>
    grains(r, '8e8e8e', { n: 70, tones: [-0.8, 0, 0, 0.8] })
      .lift(0, 0, 1, 1, 12)
      .lift(7, 0, -1.2, 1, 12)
      .clear(8, 0, 8, 16)
      .clear(0, 12, 16, 4),
  );
  add('block/grindstone_side', (r) => {
    const t = grains(r, '8c8c8c', { n: 70, tones: [-0.8, 0, 0, 0.8] });
    t.each((x, y) => {
      const d = Math.hypot(x - 5.5, y - 5.5);
      if (d > 4.6 && d < 6) t.lift(x, y, x + y < 11 ? 1 : -1);
      if (d < 2.2) t.dot(x, y, '4c3520', d < 1 ? 1 : -0.6);
    });
    return t.clear(12, 0, 4, 16).clear(0, 12, 16, 4).clear(0, 0).clear(11, 0).clear(0, 11).clear(11, 11);
  });
  add('block/grindstone_pivot', (r) =>
    fibres(r, '4a3018').bevel(0, 0, 6, 6, 1.4, -1.6).clear(10, 0, 6, 16).clear(0, 6, 16, 10),
  );
  add('block/stonecutter_top', (r) => {
    const t = slab(r, '7d7973', { face: 0.5 });
    return t
      .rect(2, 7, 12, 2, '2b2926')
      .lift(2, 9, 1.2, 12, 1)
      .rect(0, 6, 2, 4, '7a5632')
      .rect(14, 6, 2, 4, '7a5632', -0.6);
  });
  add('block/stonecutter_side', (r) => {
    const t = stone(r, '767573')
      .rect(0, 13, 16, 3, '6b4c2b')
      .bevel(0, 13, 16, 3, 1.2, -1.6)
      .rect(0, 7, 2, 9, '6b4c2b')
      .rect(14, 7, 2, 9, '6b4c2b', -0.8);
    return t.lift(0, 7, 1.4, 16, 1).clear(0, 0, 16, 7);
  });
  add('block/stonecutter_bottom', (r) => slab(r, '767676'));
  add('block/stonecutter_saw', () => {
    const t = blank();
    return t.each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 15.5);
      const a = Math.atan2(y - 15.5, x - 7.5);
      if (d < 6 + (Math.sin(a * 11) > 0 ? 0.8 : -0.4) && y > 8)
        t.dot(x, y, 'd9dadb', d > 5 ? 1 : d < 2 ? -3 : x < 8 ? 0 : -1.2);
    });
  });
  add('block/item_frame', (r) => {
    const t = knit(r, '7a4630', { by: 0.5 });
    return t.bevel(0, 0, 16, 16, 0.8, -1);
  });
  add('block/glow_item_frame', (r) => knit(r, '946740', { by: 0.5 }).bevel(0, 0, 16, 16, 0.8, -1));
  add('block/cake_top', (r) => {
    const t = mottle(new Tile().rect(1, 1, 14, 14, 'f8e6df'), r, { by: 0.3 }).bevel(1, 1, 14, 14, 0.8, -1);
    for (const [x, y] of [
      [3, 3],
      [10, 4],
      [7, 7],
      [3, 9],
      [11, 10],
      [7, 12],
    ])
      t.art(['rR', 'rd'], { r: ['d63f3a', 0.4], R: ['d63f3a', 1.6], d: ['d63f3a', -1] }, x, y).lift(
        x,
        y + 2,
        -1.2,
        2,
        1,
      );
    return t;
  });
  const sponge = (r, inner) => {
    const t = mottle(new Tile().rect(1, 8, 14, 8, inner ? '7a4a30' : 'bb7a45'), r, { by: 0.5, fx: 6, fy: 6 });
    if (inner) t.rect(1, 12, 14, 1, 'b5604c');
    for (let x = 1; x < 15; x++) {
      const h = inner ? 1 + (x % 5 === 2 ? 1 : 0) : [3, 2, 4, 3, 2, 2, 5, 3, 2, 3, 4, 2, 2, 3][x - 1];
      t.rect(x, 8, 1, h, 'f6ebe6', 0).lift(x, 8 + h, -1.4);
    }
    return t.lift(1, 15, -1.4, 14, 1).lift(1, 8, 0.6, 14, 1);
  };
  add('block/cake_side', (r) => sponge(r, false));
  add('block/cake_inner', (r) => sponge(r, true));
  add('block/cake_bottom', (r) => mottle(new Tile().rect(1, 1, 14, 14, '863e21'), r, { by: 0.5 }));

  // Light and fire.
  add('block/torch', () => torch('f2a83a', 'fff0a0'));
  add('block/soul_torch', () => torch('3fc6cc', 'c6f6f4', '7a5c40'));
  add('block/copper_torch', () => torch('6fc85a', 'd8f5b0', '8a5a42'));
  add('block/fire_0', (r) => fire(r, 'fbe17a', 'e8932e', 'c0561c'));
  add('block/fire_1', (r) => fire(r, 'fbe17a', 'e8932e', 'c0561c'));
  add('block/soul_fire_0', (r) => fire(r, 'a8f4ee', '3acfd4', '1a9aa8'));
  add('block/soul_fire_1', (r) => fire(r, 'a8f4ee', '3acfd4', '1a9aa8'));
  add('block/campfire_fire', (r) => campfire(r, 'fbe17a', 'e59a30', 'c45f20'));
  add('block/soul_campfire_fire', (r) => campfire(r, 'b0f5f0', '50d2d6', '259fae'));
  function campfire(r, ...colors) {
    const t = fire(r, ...colors);
    return t.each((x, y) => (Math.abs(x - 7.5) > 7 - Math.max(0, 9 - y) * 0.6 || y < 2) && t.clear(x, y));
  }
  // Logs lie along rows 0-4 and 4-8 (ends at 0,4), embers fill rows 8-14 and the ash strip is at the bottom.
  const logs = (r, ember) => {
    const t = new Tile();
    const b = strokes(fibres(r, '4b3c2c'), r, { n: 10, len: [2, 5], by: -1 });
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 16; x++)
        t.dot(x, y, '4b3c2c', b.tone[b.i(y, x)] + (y % 4 === 0 ? 1.4 : y % 4 === 3 ? -1.6 : 0));
    t.rect(0, 4, 4, 4, 'a07c4a').bevel(0, 4, 4, 4, -1, -1.6).dot(1, 5, 'a07c4a', 1.5);
    const a = cobbles(r, '5c5650', { n: 16, gap: -2 });
    t.paste(a, 0, 8);
    if (ember)
      for (let k = 0; k < 40; k++) t.dot(r.int(0, 15), r.pick([4, 5, 9, 10, 11, 12, 13, 2]), ember, r.pick([-1, 0, 1]));
    return t;
  };
  add('block/campfire_log', (r) => logs(r, null).clear(0, 14, 16, 1));
  add('block/campfire_log_lit', (r) => logs(r, 'e07a24'));
  add('block/soul_campfire_log_lit', (r) => logs(r, '2fb0c4'));
  add('block/glowstone', (r) => {
    const t = cobbles(r, 'b08a56', { n: 18, gap: -2.4, dome: 1 });
    for (let k = 0; k < 9; k++) {
      const [x, y] = [r.int(0, 15), r.int(0, 15)];
      t.dot(x, y, 'f6dc94', 0.5).dot((x + 1) % 16, y, 'f6dc94', -0.5);
    }
    return t;
  });
  add('block/shroomlight', (r) => {
    const t = cobbles(r, 'ef9144', { n: 14, gap: -1.6, dome: 0.8 });
    for (const [x, y] of [
      [3, 3],
      [10, 2],
      [7, 8],
      [13, 10],
      [4, 12],
    ])
      t.rect(x, y, 2, 2, 'ffd596', 0.5);
    return t;
  });
  add('block/sea_lantern', (r) => {
    const t = slab(r, 'a9c8c1', { face: 0.2, light: 0.8, dark: -1.4 });
    t.each((x, y) => {
      const [u, v] = [x - 7.5, y - 7.5];
      const d = Math.abs(u) + Math.abs(v);
      if (d < 4) t.dot(x, y, 'f2fbf6');
      else if (d < 8) t.dot(x, y, 'cfe6de', (v < 0 ? 0.8 : -0.8) + (u < 0 ? 0.4 : -0.4));
      else if (d < 9) t.lift(x, y, -1.8);
      else if (d > 11 && Math.max(Math.abs(u), Math.abs(v)) < 6.6) t.lift(x, y, 1.2);
    });
    return t;
  });
  for (const [n, side, top, dark] of [
    ['ochre', 'f5e8b0', 'fbf4ca', 'dfc877'],
    ['verdant', 'd1eacd', 'e4f4e2', 'a4d0a2'],
    ['pearlescent', 'eadfe4', 'f6f0f0', 'cdb4cf'],
  ]) {
    add(`block/${n}_froglight_side`, (r) => {
      const t = mottle(new Tile().fill(side), r, { by: 0.3, fx: 5, fy: 2 });
      return t.each((x, y) => (y < 2 || y > 13) && t.dot(x, y, mix(side, dark, 0.6), y === 1 || y === 14 ? -1 : 0.6));
    });
    add(`block/${n}_froglight_top`, (r) =>
      mottle(new Tile().fill(top), r, { by: 0.3 }).bevel(2, 2, 12, 12, -0.8, 0.6).bevel(5, 5, 6, 6, -0.6, 0.6),
    );
  }
}
