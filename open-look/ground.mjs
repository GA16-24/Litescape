// What's underfoot: soil, sand, snow, ice, the Nether's and the deep dark's floors, water and lava.
import { cells, mix, noise, Tile } from './paint.mjs';
import { cap, cobbles, grains, leaves, mottle, powder, slab, strokes } from './surfaces.mjs';

const DIRT = '866144';

export function dirt(roll, color = DIRT) {
  const t = grains(roll, color, { n: 54, tones: [-1.8, -1, 0, 0, 0, 0.8, 1] });
  for (const [x, y] of [
    [3, 2],
    [11, 5],
    [6, 10],
    [13, 13],
  ]) {
    const [px, py] = [x + roll.int(-1, 1), y + roll.int(-1, 1)];
    t.lift(px, py, 2, 2, 1).lift(px, py + 1, -1.4, 2, 1);
  }
  return t;
}
/** Grass seen from above: short blades, each a light tip over a dark foot. */
function turf(roll, color, { by = 1, n = 26 } = {}) {
  const t = mottle(new Tile().fill(color), roll, { by: 0.6 * by, fx: 4, fy: 4, fine: 0.3 });
  for (let k = 0; k < n; k++) {
    const x = Math.floor(k * 9.9 + roll() * 2) % 16;
    const y = Math.floor((k * 16) / n + roll() * 2);
    t.lift(x, y, 1.8 * by)
      .lift(x, y + 1, 1 * by)
      .lift(x, y + 2, -1.4 * by)
      .lift(x + 1, y + 1, -0.9 * by);
  }
  return cap(t, -2.4 * by, 2.4 * by);
}
/** How far something growing on a block hangs down its side, per column. */
const fringe = (roll, deep = 3) => {
  const beat = [0, 1, 0, 2, 1, 0, 1, 3, 0, 1, 0, 1, 2, 0, 1, 0];
  const at = roll.int(0, 15);
  return Array.from({ length: 16 }, (_, x) => deep - 1 + beat[(x + at) % 16]);
};
function over(t, roll, color, deep = 3, by = 1) {
  fringe(roll, deep).forEach((h, x) => {
    for (let y = 0; y < h; y++)
      t.dot(x, y, color, (y === 0 ? 1 : y === h - 1 ? -1 : 0) * by + roll.pick([-0.7, 0, 0.7]) * by);
    t.lift(x, h, -1.6);
  });
  return t;
}
/** Low drifts on a smooth white surface. */
function drifts(t) {
  t.contrast = 0.6;
  for (const [x, y, l] of [
    [1, 2, 7],
    [9, 7, 6],
    [3, 12, 8],
  ])
    t.lift(x, y, -1, l, 2).lift(x - 2, y + 1, -1, 3, 1);
  return t;
}
function waves(t, roll, by = 1) {
  const a = noise(roll, t.w, t.h, 3, 5);
  return t.each((x, y, i) => {
    const v = Math.sin((y / t.h) * Math.PI * 8 + a[i] * 3.2 + Math.sin((x / t.w) * Math.PI * 2) * 1.2);
    t.lift(x, y, (v > 0.75 ? 1.6 : v < -0.6 ? -0.8 : 0) * by);
  });
}
function ice(roll, color, alpha = 255) {
  const t = new Tile().fill(color, 0, alpha);
  mottle(t, roll, { by: 0.35, fx: 3, fy: 3, fine: 0 });
  for (const [x, y, l] of [
    [2, 6, 5],
    [9, 3, 4],
    [8, 13, 6],
    [13, 10, 3],
  ])
    for (let k = 0; k < l; k++) t.lift(x + k, y - k, 1.6).lift(x + k, y - k + 1, -0.7);
  return t;
}

export default function ground(add) {
  add('block/dirt', (r) => dirt(r));
  add('block/coarse_dirt', (r) => {
    const t = dirt(r, '77573c');
    for (const [x, y] of [
      [1, 7],
      [7, 3],
      [12, 9],
      [5, 13],
      [10, 14],
    ])
      t.lift(x, y, 2.4, 2, 1)
        .lift(x, y + 1, 0.8, 2, 1)
        .lift(x, y + 2, -2, 2, 1);
    return t;
  });
  add('block/rooted_dirt', (r) => {
    const t = dirt(r, '8a654b');
    for (const [x0, y0] of [
      [2, 0],
      [9, 6],
      [13, 1],
      [5, 10],
    ]) {
      let x = x0;
      for (let y = y0; y < y0 + 6; y++) {
        t.dot(x % 16, y % 16, 'ab8a68', 0.6).lift(x + 1, y, -1.6);
        if (y % 2) x += y0 % 4 ? 1 : -1;
      }
    }
    return t;
  });
  add('block/grass_block_top', (r) => turf(r, '939393'));
  add('block/grass_block_side', (r) => over(dirt(r), r, '6f9040', 4));
  add('block/grass_block_side_overlay', (r) => {
    const t = new Tile();
    const h = fringe(r, 3);
    h.forEach((n, x) => {
      for (let y = 0; y < n; y++) t.dot(x, y, '9b9b9b', y === 0 ? 1 : y === n - 1 ? -1.2 : r.pick([-0.5, 0, 0.6]));
    });
    return t;
  });
  add('block/grass_block_snow', (r) => over(dirt(r), r, 'eef6f8', 5, 0.4));
  add('block/podzol_top', (r) => leaves(r, '5c4019', { gaps: 0, size: 4, dark: -1.6, light: 1.6 }));
  add('block/podzol_side', (r) => over(dirt(r), r, '5c4019', 4));
  add('block/mycelium_top', (r) => {
    const t = mottle(powder(r, '6f6365', { by: 0.9 }), r, { by: 0.5 });
    for (let k = 0; k < 9; k++) t.lift(r.int(0, 15), r.int(0, 15), 1.8, r.int(1, 2), 1);
    return t;
  });
  add('block/mycelium_side', (r) => over(dirt(r), r, '6f6365', 4));
  add('block/dirt_path_top', (r) => {
    const t = mottle(powder(r, '947a43', { by: 0.8 }), r, { by: 0.6 });
    return strokes(t, r, { n: 6, len: [2, 3], by: -1.2, lit: 0.8 });
  });
  add('block/dirt_path_side', (r) => {
    const t = over(dirt(r), r, '947a43', 3).clear(0, 0, 16, 1);
    return t;
  });
  const furrows = (r, c) => {
    const t = dirt(r, c);
    for (let x = 0; x < 16; x += 4) t.lift(x, 0, 1.6, 1, 16).lift(x + 2, 0, -2, 2, 16);
    return t;
  };
  add('block/farmland', (r) => furrows(r, '8d6547'));
  add('block/farmland_moist', (r) => furrows(r, '522c11'));
  add('block/mud', (r) => {
    const t = mottle(new Tile().fill('3c393d'), r, { by: 1 });
    for (const [x, y] of [
      [3, 4],
      [10, 2],
      [6, 11],
      [13, 9],
    ])
      t.lift(x, y, 1.8, 2, 1);
    return t;
  });
  add('block/clay', (r) => mottle(powder(r, 'a1a6b3', { by: 0.4 }), r, { by: 0.5, fx: 3, fy: 6 }));
  const dunes = (c) => (r) => {
    const t = powder(r, c, { by: 0.55 });
    const a = noise(r, 16, 16, 3, 3);
    return t.each((x, y, i) => {
      const v = Math.sin(((x + y * 2) / 16) * Math.PI * 2 + a[i] * 2);
      t.lift(x, y, v > 0.7 ? 0.8 : v < -0.75 ? -0.8 : 0);
    });
  };
  add('block/sand', dunes('dbcfa3'));
  add('block/red_sand', dunes('bf6723'));
  const gravel = (r) => {
    const t = cobbles(r, '847f7f', { n: 22, gap: -2, dome: 1, stretch: 1.2, width: 0.7 });
    const tint = noise(r, 16, 16, 5, 5);
    return t.each((x, y, i) => tint[i] > 0.35 && t.dot(x, y, '8f8478', t.tone[i]));
  };
  add('block/gravel', gravel);
  for (let k = 0; k < 4; k++) {
    const dug = (t) => {
      const e = 5 - k;
      t.bevel(e, e, 16 - 2 * e, 16 - 2 * e, -2.2, 1.6);
      if (k) t.bevel(e + 2, e + 2, 12 - 2 * e, 12 - 2 * e, -1.4, 1);
      return t;
    };
    add(`block/suspicious_sand_${k}`, (r) => dug(dunes('dacca0')(r)));
    add(`block/suspicious_gravel_${k}`, (r) => dug(gravel(r)));
  }
  add('block/snow', () => drifts(new Tile().fill('f5fafb')));
  add('block/powder_snow', (r) => powder(r, 'f4f9fa', { by: 0.6 }));
  add('block/ice', (r) => ice(r, '92b8fb', 160));
  add('block/packed_ice', (r) => ice(r, '8eb4fa'));
  add('block/blue_ice', (r) => ice(r, '74a8fb'));
  for (let k = 0; k < 4; k++)
    add(`block/frosted_ice_${k}`, (r) => {
      const t = ice(r, ['8cb5fb', '8cb5fb', '8ab4fb', '87b2fa'][k], 170);
      for (let n = 0; n < k * 3; n++)
        t.lift(r.int(1, 14), r.int(1, 14), -2, r.int(1, 3), 1).lift(r.int(1, 14), r.int(1, 14), 1.6, 1, r.int(1, 3));
      return t;
    });
  add('block/moss_block', (r) => leaves(r, '596e2e', { gaps: 0, size: 1, n: 90, dark: -2, light: 1.5 }));
  for (const n of ['pale_moss_block', 'pale_moss_carpet'])
    add(`block/${n}`, (r) => leaves(r, '6b706a', { gaps: 0, size: 1, n: 90, dark: -2, light: 1.5 }));
  const hang = (rows, c) => (r) => {
    const t = new Tile();
    for (let x = 0; x < 16; x++) {
      const h = Math.max(1, rows + r.int(-3, 2));
      for (let y = 0; y < h; y++) if (r() < 0.82) t.dot(x, y, c, (x % 3) - 1 - y * 0.1);
    }
    return t;
  };
  add('block/pale_moss_carpet_side_small', hang(4, '70766f'));
  add('block/pale_moss_carpet_side_tall', hang(11, '676c66'));
  add('block/pale_hanging_moss', (r) => strands(r, '636862', 16));
  add('block/pale_hanging_moss_tip', (r) => strands(r, '676c66', 11));
  function strands(r, c, len) {
    const t = new Tile();
    for (const x0 of [1, 3, 5, 8, 10, 12, 14]) {
      let x = x0;
      const end = len === 16 ? 16 : len + r.int(-4, 4);
      for (let y = 0; y < end; y++) {
        t.dot(x, y, c, 1 - (y % 4) * 0.6);
        if (y % 5 !== 0 && y < end - 1) t.dot(x + 1, y, c, -1.4);
        if (len < 16 && r() < 0.2) x += r.pick([-1, 1]);
      }
    }
    return t;
  }

  add('block/soul_sand', (r) => {
    const t = mottle(powder(r, '513e33', { by: 0.9 }), r, { by: 0.6 });
    for (const [x, y] of [
      [2, 3],
      [10, 8],
      [5, 12],
    ])
      t.lift(x, y, -2.6, 2, 2)
        .lift(x + 3, y, -2.6, 2, 2)
        .lift(x + 1, y + 3, -2.6, 3, 1)
        .lift(x, y - 1, 1, 5, 1);
    return t;
  });
  add('block/soul_soil', (r) => mottle(grains(r, '4c3a2f', { n: 40 }), r, { by: 0.4 }));
  const nylium = { crimson: ['831f1f', '6b1b1b'], warped: ['2b7265', '4a3e3c'] };
  for (const [n, [top]] of Object.entries(nylium)) {
    add(`block/${n}_nylium`, (r) => turf(r, top, { by: 1.2 }));
    add(`block/${n}_nylium_side`, (r) =>
      over(cobbles(r, '622727', { n: 22, gap: -1.8, dome: 0.9, stretch: 1.5 }), r, top, 4, 1.2),
    );
  }
  add('block/magma', (r) => {
    const { cell, inside } = cells(r, 16, 16, 9, 1.2);
    const t = new Tile().fill('5c2418');
    return t.each((x, y, i) => {
      if (inside[i] < 1.1) t.dot(x, y, 'd8671c', inside[i] < 0.5 ? 1.8 : -1);
      else t.lift(x, y, (cell[i] % 3) - 1 + (inside[i] < 2.4 ? 1 : -0.6));
    });
  });

  const sculk = (r) => {
    const t = mottle(new Tile().fill('0d1c22'), r, { by: 1 });
    for (let k = 0; k < 11; k++) t.dot(r.int(0, 15), r.int(0, 15), '0f5a66', r.pick([-1, 0, 2]));
    for (const [x, y] of [
      [4, 5],
      [11, 11],
    ])
      t.dot(x, y, '2fd0d8', 1)
        .dot(x + 1, y, '12808c')
        .dot(x, y + 1, '12808c');
    return t;
  };
  add('block/sculk', sculk);
  add('block/sculk_vein', (r) => {
    const t = new Tile();
    const a = noise(r, 16, 16, 5, 5);
    return t.each(
      (x, y, i) => Math.abs(a[i]) < 0.36 && t.dot(x, y, '08313b', Math.abs(a[i]) < 0.1 ? 2.4 : r.pick([-1, 0])),
    );
  });

  add('block/water_still', (r) => waves(new Tile().fill('b1b1b1', 0, 180), r));
  add('block/water_overlay', (r) => waves(new Tile().fill('b1b1b1', 0, 180), r));
  add('block/water_flow', (r) => {
    const t = new Tile(32).fill('aaaaaa', 0, 180);
    return strokes(t, r, { n: 40, len: [3, 9], by: 1.2, down: true });
  });
  const lava = (t, r) => {
    const a = noise(r, t.w, t.h, (t.w / 16) * 3, (t.w / 16) * 3);
    const b = noise(r, t.w, t.h, (t.w / 16) * 5, (t.w / 16) * 5);
    return t.each((x, y, i) => {
      const v = Math.abs(a[i] + b[i] * 0.45 - 0.1);
      t.dot(x, y, v < 0.13 ? 'f8bd45' : v > 0.6 ? 'b8400f' : 'd9651a', v < 0.05 ? 1 : v < 0.26 ? 1.4 : b[i] * 1.2);
    });
  };
  add('block/lava_still', (r) => lava(new Tile(), r));
  add('block/lava_flow', (r) => lava(new Tile(32), r));
  add('block/nether_portal', (r) => {
    const t = new Tile().fill('5c12c0', 0, 190);
    t.each((x, y, i) => {
      const [dx, dy] = [x - 7.5, y - 7.5];
      t.tone[i] += Math.sin(Math.hypot(dx, dy) * 1.1 - Math.atan2(dy, dx) * 2) * 2;
    });
    return mottle(t, r, { by: 0.5 });
  });
  add('block/nether_wart_block', (r) => leaves(r, '730405', { gaps: 0, size: 2, n: 60, dark: -2, light: 2 }));
  add('block/warped_wart_block', (r) => leaves(r, '177879', { gaps: 0, size: 2, n: 60, dark: -2, light: 2 }));
  add('block/bone_block_side', (r) => {
    const t = strokes(new Tile().fill('e5e2d0'), r, { n: 12, len: [3, 7], by: -1, down: true });
    return t.lift(0, 0, -1.4, 16, 2).lift(0, 14, -1.4, 16, 2).lift(0, 2, 0.8, 16, 1);
  });
  add('block/bone_block_top', (r) => {
    const t = slab(r, 'd2ceb3', { face: 0.4 });
    for (const [x, y] of [
      [5, 4],
      [9, 5],
      [4, 8],
      [8, 9],
      [11, 10],
      [6, 12],
    ])
      t.lift(x, y, -3, 2, 1).lift(x, y + 1, -2);
    return t;
  });
  const dots = (c, hole) => (r) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.5 });
    for (const [x, y, s] of [
      [1, 1, 2],
      [6, 0, 1],
      [10, 2, 3],
      [4, 5, 2],
      [13, 7, 2],
      [8, 8, 2],
      [1, 9, 3],
      [6, 12, 2],
      [11, 12, 2],
      [15, 14, 1],
    ])
      for (let j = 0; j < s; j++)
        for (let k = 0; k < s; k++) t.dot((x + k) % 16, (y + j) % 16, hole, j === 0 ? -1.4 : j === s - 1 ? 1 : 0);
    return t;
  };
  add('block/sponge', dots('cbc852', 'a89f35'));
  add('block/wet_sponge', dots('b2bc4b', '8f9b35'));
  add('block/dried_kelp_side', (r) => {
    const t = strokes(new Tile().fill('283320'), r, { n: 14, len: [4, 9], by: 1.2 });
    for (const x of [3, 12]) t.rect(x, 0, 1, 16, '20260f', -0.5);
    for (let y = 0; y < 16; y += 4) t.lift(0, y, -2, 16, 1);
    return t;
  });
  for (const s of ['top', 'bottom'])
    add(`block/dried_kelp_${s}`, (r) => {
      const t = strokes(new Tile().fill('323b28'), r, { n: 12, len: [3, 8], by: 1.4 });
      return strokes(t, r, { n: 8, len: [3, 6], by: -1.4, down: true }).bevel(0, 0, 16, 16, 1, -1.4);
    });
  add('block/honeycomb_block', (r) => comb(r, 'e5951f'));
  function comb(r, c) {
    const t = new Tile().fill(c);
    const centers = [
      [0, 0],
      [8, 0],
      [4, 8],
      [12, 8],
    ];
    t.each((x, y) => {
      const wrap = (v) => ((v + 24) % 16) - 8;
      const near = centers.map(([cx, cy]) => [Math.hypot(wrap(x + 0.5 - cx), wrap(y + 0.5 - cy)), wrap(y + 0.5 - cy)]);
      near.sort((p, q) => p[0] - q[0]);
      const wall = near[1][0] - near[0][0] < 1.7;
      t.lift(x, y, wall ? 1.4 : near[0][1] < -1 ? -2.6 : near[0][1] > 1 ? -0.6 : -1.6);
    });
    return mottle(t, r, { by: 0.3 });
  }
  const honey = (c) => (r) => {
    const t = new Tile().fill(c, 0, 200);
    t.each((x, y) => Math.min(x, y, 15 - x, 15 - y) < 2 && t.dot(x, y, mix(c, 'ffe9a0', 0.15), 0, 230));
    for (const [x, y] of [
      [4, 4],
      [10, 7],
      [6, 11],
    ])
      t.lift(x, y, 2, 2, 1).lift(x, y + 1, 1);
    return mottle(t, r, { by: 0.4 });
  };
  add('block/honey_block_top', honey('fbb936'));
  add('block/honey_block_side', honey('fbbc3b'));
  add('block/honey_block_bottom', honey('f19314'));
  add('block/slime_block', (r) => {
    const t = new Tile().fill('70c05c', 0, 190);
    t.rect(3, 3, 10, 10, '66b554', 0, 235).bevel(3, 3, 10, 10, 1.4, -1.6);
    return mottle(t.bevel(0, 0, 16, 16, 1.4, -1), r, { by: 0.3 });
  });
}
