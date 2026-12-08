// One of a kind: eggs, altars, spawners, sculk, portals, hearts.
import { mix, noise, Tile } from './paint.mjs';
import { blank } from './sprites.mjs';
import { bark, cobbles, grains, ingot, mottle, rings, slab } from './surfaces.mjs';
import { cut, WOODS } from './wood.mjs';

const cracked = (t, r, n) => {
  for (let k = 0; k < n; k++) {
    let [x, y] = [r.int(1, 12), r.int(1, 12)];
    for (let j = 0; j < 5; j++) {
      if (t.solid(x, y)) t.lift(x, y, -3);
      x += r.pick([0, 1, 1]);
      y += r.pick([-1, 1, 0]);
    }
  }
  return t;
};

export default function oddities(add) {
  // The End and the Nether.
  add('block/dragon_egg', (r) => {
    const t = cobbles(r, '110c15', { n: 22, gap: -1, dome: 1.4 });
    for (let k = 0; k < 8; k++) t.dot(r.int(0, 15), r.int(0, 15), '3a1f4a', 1);
    return t;
  });
  add('block/end_portal_frame_top', (r) => {
    const t = grains(r, '5f7d63', { n: 50, tones: [-1, 0, 0, 1] }).bevel(0, 0, 16, 16, 1.2, -1.6);
    for (let k = 1; k < 4; k++)
      for (const [x, y] of [
        [k, k],
        [15 - k, k],
        [k, 15 - k],
        [15 - k, 15 - k],
      ])
        t.dot(x, y, 'dede9f');
    return t.rect(4, 4, 8, 8, '2f4a40').bevel(4, 4, 8, 8, -1, 1.2);
  });
  add('block/end_portal_frame_side', (r) => {
    const t = new Tile().paste(cobbles(r, 'dede9f', { n: 12, gap: -1.4 }));
    t.paste(grains(r, '5f7d63', { n: 50, tones: [-1, 0, 0, 1] }), 0, 0, { h: 8 }).lift(0, 3, 1.6, 16, 1);
    for (let x = 0; x < 16; x++) if (x % 4 < 2) t.dot(x, 8, '5f7d63', -1.4);
    return t.clear(0, 0, 16, 3);
  });
  add('block/end_portal_frame_eye', () => {
    const t = blank();
    t.rect(4, 4, 8, 8, '1a4840')
      .bevel(4, 4, 8, 8, 1.6, -1.6)
      .rect(4, 0, 8, 3, '1a4840')
      .lift(4, 0, 1.4, 8, 1)
      .lift(4, 2, -1.2, 8, 1);
    return t.rect(6, 6, 4, 4, '6f9e5c', 0).rect(7, 6, 2, 4, '16241c').dot(6, 6, 'd9f0a8', 1);
  });
  add('block/respawn_anchor_bottom', (r) => crying(r, '210a3c'));
  add('block/respawn_anchor_top', (r) => portal(crying(r, '24103a'), '7a30ff'));
  add('block/respawn_anchor_top_off', (r) => portal(crying(r, '24163a'), '130a20'));
  for (let k = 0; k < 5; k++)
    add(`block/respawn_anchor_side${k}`, (r) => {
      const t = crying(r, '251639');
      t.rect(3, 5, 10, 6, '1a0f2a').bevel(3, 5, 10, 6, -1, 1.6);
      for (let j = 0; j < 4; j++) t.rect(4 + j * 2, 7, 1, 2, j < k ? 'f6d75a' : '3a2a4a', j < k ? 0.5 : 0);
      return t;
    });
  function crying(r, c) {
    const t = cobbles(r, c, { n: 10, gap: -1, dome: 1.2 });
    for (let k = 0; k < 7; k++) t.dot(r.int(0, 15), r.int(0, 15), '7a1fd0', r.pick([-1, 1]));
    return t;
  }
  function portal(t, c) {
    return t.each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 5) t.dot(x, y, c, Math.sin(d * 1.8 + Math.atan2(y - 7.5, x - 7.5) * 2) * 1.4);
      else if (d < 6.2) t.lift(x, y, -1.6);
    });
  }
  add('block/enchanting_table_top', (r) => {
    const t = mottle(new Tile().fill('862838'), r, { by: 0.3 });
    t.each((x, y) => Math.min(x, y, 15 - x, 15 - y) === 1 && t.dot(x, y, 'a8814a', (x + y) % 3 ? 0 : 1));
    for (const [x, y] of [
      [0, 0],
      [13, 0],
      [0, 13],
      [13, 13],
    ])
      t.rect(x, y, 3, 3, '4fc9b8').bevel(x, y, 3, 3, 1.4, -1.4);
    return t.art(
      ['...#...', '..#.#..', '.#...#.', '#..#..#', '.#...#.', '..#.#..', '...#...'],
      { '#': ['6f1a26', 0] },
      4,
      4,
    );
  });
  add('block/enchanting_table_side', (r) => {
    const t = cobbles(r, '15101f', { n: 10, gap: -0.8, dome: 1.2 });
    t.rect(0, 4, 16, 3, '8e2430').lift(0, 4, 1.2, 16, 1);
    for (let x = 0; x < 16; x++) t.dot(x, 7, (x >> 1) % 2 ? 'd9b24a' : '8e2430', -0.6);
    for (const x of [0, 13]) t.rect(x, 4, 3, 5, '4fc9b8').bevel(x, 4, 3, 5, 1.4, -1.4);
    return t.clear(0, 0, 16, 4);
  });
  add('block/enchanting_table_bottom', (r) => cobbles(r, '0f0b19', { n: 10, gap: -0.8, dome: 1.2 }));
  add('block/beacon', (r) =>
    ingot(r, '76ddd7', { plate: false, glint: 0 }).bevel(5, 5, 6, 6, 1.8, -1.4).lift(6, 6, 2, 4, 4),
  );
  add('block/conduit', (_r) => {
    const t = blank();
    t.rect(2, 2, 12, 12, 'a08c71').bevel(2, 2, 12, 12, 1.4, -1.8).rect(5, 5, 6, 6, '6f5c48').bevel(5, 5, 6, 6, -1, 1);
    return t.rect(7, 7, 2, 2, '3fd0d8', 1);
  });

  for (const s of ['top', 'side', 'bottom'])
    add(`block/bell_${s}`, (r) => slab(r, s === 'bottom' ? 'bd942a' : 'f6dc5c', { face: 0.3 }));

  // The creaking heart: pale oak bark around a lit core.
  const H = { '': ['54463f', '3a302c'], _dormant: ['5c4438', '8a4a26'], _awake: ['6f4a36', 'f08a2c'] };
  for (const [s, [c, core]] of Object.entries(H)) {
    const heart = (t) => {
      t.each((x, y) => {
        const d = Math.abs(x - 7.5) * 0.9 + Math.abs(y - 7.5) * 0.7;
        if (d < 4.6) t.dot(x, y, core, s === '_awake' ? 3 - d : 1 - d * 0.5);
        else if (d < 5.8) t.lift(x, y, -2.4);
      });
      return t;
    };
    add(`block/creaking_heart${s}`, (r) => heart(bark(r, c)));
    add(`block/creaking_heart_top${s}`, (r) => heart(rings(r, mix(c, WOODS.pale_oak.plank, 0.05), '4f4540')));
    if (s === '_awake') {
      add('block/creaking_heart_active', (r) => heart(bark(r, c)));
      add('block/creaking_heart_top_active', (r) => heart(rings(r, c, '4f4540')));
    }
  }

  // Sculk.
  const deep = (r, c = '0f2026', n = 6) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.9 });
    for (let k = 0; k < n; k++) t.dot(r.int(0, 15), r.int(0, 15), '14707c', r.pick([-1, 1]));
    return t;
  };
  const bony = (r, c, glow) => {
    const t = cobbles(r, c, { n: 9, gap: -1.6, dome: 0.8 });
    t.paste(deep(r), 0, 0, { h: 6 }).lift(0, 6, -1, 16, 1);
    for (let x = 0; x < 16; x++) if ((x * 7) % 5 < 2) t.dot(x, 6, '0f2026');
    for (const [x, y] of [
      [4, 10],
      [10, 9],
      [7, 13],
    ])
      t.rect(x, y, 2, 1, glow, 0.5);
    return t;
  };
  add('block/sculk_catalyst_side', (r) => bony(r, '7c8b82', '3a6a6c'));
  add('block/sculk_catalyst_side_bloom', (r) => bony(r, '7c8b82', '3fe0e4'));
  add('block/sculk_catalyst_bottom', (r) => cobbles(r, '596d6d', { n: 10, gap: -1.6 }));
  add('block/sculk_catalyst_top', (r) => deep(r));
  add('block/sculk_catalyst_top_bloom', (r) => deep(r, '0f2228', 14));
  for (const n of ['sculk_sensor_bottom', 'sculk_shrieker_bottom']) add(`block/${n}`, (r) => deep(r, '0d1c22'));
  add('block/sculk_sensor_side', (r) => deep(r, '0a272f', 8).clear(0, 0, 16, 8).lift(0, 8, 1.6, 16, 1));
  const face = (r, c, pip) => {
    const t = deep(r, c, 4).bevel(0, 0, 16, 16, 1.4, -1);
    t.bevel(3, 3, 10, 10, -1.4, 1.4);
    return t.rect(6, 6, 4, 4, pip, 0).bevel(6, 6, 4, 4, 1.2, -1.2);
  };
  add('block/sculk_sensor_top', (r) => face(r, '084653', '0f6a78'));
  add('block/calibrated_sculk_sensor_top', (r) => face(r, '16475a', '8a6ab8'));
  add('block/calibrated_sculk_sensor_input_side', (r) =>
    deep(r, '2c4258', 3)
      .clear(0, 0, 16, 8)
      .lift(0, 8, 1.6, 16, 1)
      .rect(5, 10, 6, 4, 'a37ecf')
      .bevel(5, 10, 6, 4, 1.2, -1.4),
  );
  add('block/calibrated_sculk_sensor_amethyst', () => {
    const t = blank();
    for (const [x, h, w] of [
      [4, 7, 2],
      [10, 6, 2],
      [6, 11, 4],
    ])
      for (let k = 0; k < h; k++)
        for (let j = 0; j < (k > h - w ? Math.max(1, h - k) : w); j++)
          t.dot(x + j, 15 - k, 'c7a0e1', (j === 0 ? 1.4 : j === w - 1 ? -1.8 : 0) + k / h);
    return t;
  });
  for (const [n, c] of [
    ['inactive', '0e3f4a'],
    ['active', '09868a'],
  ])
    add(`block/sculk_sensor_tendril_${n}`, () => {
      const t = blank();
      for (const [x, d] of [
        [5, -1],
        [9, 1],
      ])
        for (let y = 8; y < 16; y++)
          t.dot(x + (y < 11 ? d : 0), y, c, 1.4).dot(x + 1 + (y < 11 ? d : 0), y, c, y < 10 ? 2.4 : -0.8);
      return t;
    });
  add('block/sculk_shrieker_side', (r) => {
    const t = deep(r, '0f2026').clear(0, 0, 16, 8);
    t.paste(cobbles(r, 'b4bfa2', { n: 10, gap: -1.6 }), 1, 1, { w: 14, h: 7 });
    for (let x = 0; x < 16; x++) t.dot(x, 8 + (x % 4 > 1 ? 1 : 0), 'b4bfa2', 0);
    return t;
  });
  add('block/sculk_shrieker_top', (_r) => {
    const t = blank();
    return t.each((x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 1 || (e === 2 && (x + y) % 3 === 0)) t.dot(x, y, 'c7cdaa', x < 4 || y < 4 ? 0.8 : -1);
    });
  });
  for (const [n, c] of [
    ['sculk_shrieker_inner_top', '3fb8bc'],
    ['sculk_shrieker_can_summon_inner_top', '6ff0e4'],
  ])
    add(`block/${n}`, (r) => {
      const t = deep(r, '14282a', 3);
      return t.each((x, y, i) => {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d < 6 && Math.floor(d) % 2) t.dot(x, y, mix('14282a', c, d < 4 ? 0.5 : 0.25), x + y < 15 ? 1 : 0);
        else t.tone[i] -= 0.4;
      });
    });

  // Trial chambers.
  const CAGE = '364a5a';
  const cage = (r, glow, dark = CAGE) => {
    const t = slab(r, dark, { face: 0.5, light: 1.6 });
    t.rect(0, 12, 16, 4, '4a5a66')
      .bevel(0, 12, 16, 4, 1.4, -1.6)
      .rect(0, 0, 16, 3, '4a5a66')
      .bevel(0, 0, 16, 3, 1.4, -1.6);
    cut(t, [
      [2, 4, 3, 3],
      [7, 4, 2, 3],
      [11, 4, 3, 3],
      [2, 8, 3, 3],
      [7, 8, 2, 3],
      [11, 8, 3, 3],
    ]);
    if (glow) t.rect(6, 1, 4, 1, glow, 0.5).rect(3, 13, 2, 1, glow, 0.5).rect(11, 13, 2, 1, glow, 0.5);
    return t;
  };
  const lid = (r, glow, open, c = '3f5868') => {
    const t = slab(r, c, { face: 0.4, light: 1.6 }).bevel(2, 2, 12, 12, -1.4, 1.2);
    t.rect(4, 4, 8, 8, open ? '14181c' : mix(c, '000000', 0.2)).bevel(4, 4, 8, 8, -1.2, 1.2);
    if (glow)
      for (const [x, y] of [
        [7, 1],
        [1, 7],
        [13, 7],
        [7, 13],
      ])
        t.rect(x, y, 2, 2, glow, 0.5);
    return t;
  };
  for (const [s, glow] of [
    ['', 'f0923a'],
    ['_ominous', '3fb8d8'],
  ]) {
    const c = s ? '30434f' : CAGE;
    add(`block/trial_spawner_side_active${s}`, (r) => cage(r, glow, c));
    add(`block/trial_spawner_side_inactive${s}`, (r) => cage(r, null, s ? '2b3d4c' : CAGE));
    add(`block/trial_spawner_top_active${s}`, (r) => lid(r, glow, false, s ? '335666' : '405560'));
    add(`block/trial_spawner_top_inactive${s}`, (r) => lid(r, null, false, s ? '35505f' : '3d5767'));
    add(`block/trial_spawner_top_ejecting_reward${s}`, (r) => lid(r, glow, true, s ? '2c4754' : '41474f'));
    add(`block/vault_bottom${s}`, (r) => slab(r, '2c2b38', { face: 0.4 }));
    const vault = (r, body) => {
      const t = slab(r, body, { face: 0.4, light: 1.6 });
      return cut(t, [
        [3, 3, 2, 5],
        [7, 3, 2, 5],
        [11, 3, 2, 5],
      ]);
    };
    const front = (state) => (r) => {
      const t = slab(r, s ? '3a484e' : '39454c', { face: 0.4, light: 1.6 });
      t.rect(3, 8, 10, 6, '262c34').bevel(3, 8, 10, 6, -1.2, 1.4);
      if (!s)
        cut(t, [
          [3, 2, 4, 4],
          [9, 2, 4, 4],
        ]);
      else
        cut(t, [
          [4, 3, 3, 2],
          [9, 3, 3, 2],
        ]);
      const lamp = state === 'off' ? '4a525a' : glow;
      t.rect(7, 9, 2, 2, lamp, 0.5).rect(7, 11, 2, 2, state === 'ejecting' ? lamp : '14181c');
      if (state !== 'off') t.rect(4, 9, 1, 4, lamp, -0.5).rect(11, 9, 1, 4, lamp, -0.5);
      return t;
    };
    for (const st of ['on', 'off', 'ejecting']) add(`block/vault_front_${st}${s}`, front(st));
    add(`block/vault_side_on${s}`, (r) => vault(r, s ? '2f484d' : '3d4346').rect(6, 11, 4, 2, glow, -0.5));
    add(`block/vault_side_off${s}`, (r) => vault(r, '38464c'));
    add(`block/vault_top${s}`, (r) => lid(r, null, false, s ? '485052' : '3a4a54'));
    add(`block/vault_top_ejecting${s}`, (r) => lid(r, glow, true, s ? '3c4045' : '3a4048'));
  }
  add('block/trial_spawner_bottom', (r) =>
    cut(slab(r, '2c3e4f', { face: 0.5 }), [
      [3, 3, 4, 4],
      [9, 3, 4, 4],
      [3, 9, 4, 4],
      [9, 9, 4, 4],
    ]),
  );

  // Eggs and the dried ghast.
  for (const [s, n] of [
    ['', 0],
    ['_slightly_cracked', 2],
    ['_very_cracked', 5],
  ])
    add(`block/turtle_egg${s}`, (r) => {
      const t = mottle(new Tile().fill(['e4e3c0', 'dad7b2', 'd0cca5'][n ? (n > 2 ? 2 : 1) : 0]), r, { by: 0.3 });
      for (let k = 0; k < 16; k++) t.dot(r.int(0, 15), r.int(0, 15), '8fae78', r.pick([-1, 0]));
      t.lift(0, 11, -0.8, 16, 1);
      for (const [x, y, w, h] of [
        [9, 0, 7, 3],
        [12, 3, 4, 7],
        [0, 5, 1, 6],
        [14, 10, 2, 6],
        [0, 15, 16, 1],
        [8, 11, 2, 4],
        [5, 4, 1, 3],
        [12, 0, 4, 10],
      ])
        t.clear(x, y, w, h);
      return cracked(t, r, n);
    });
  for (const [s, n] of [
    ['not_cracked', 0],
    ['slightly_cracked', 3],
    ['very_cracked', 7],
  ]) {
    const dim = 1 - n * 0.015;
    const shell = (r, w, h, low, color = low ? '4c1b19' : '6c4430') => {
      const t = mottle(new Tile().rect(0, 0, w, h, mix('000000', color, dim)), r, { by: 0.4 });
      const a = noise(r, 16, 16, 4, 4);
      t.each(
        (x, y, i) =>
          t.solid(x, y) && a[i] > (low ? 0.9 : 0.3) && t.dot(x, y, mix('000000', '4a6038', dim), a[i] > 0.45 ? 1 : 0),
      );
      return cracked(t, r, n);
    };
    add(`block/sniffer_egg_${s}_top`, (r) => shell(r, 14, 12, false, '9a6a46').lift(0, 0, 1, 14, 1));
    add(`block/sniffer_egg_${s}_bottom`, (r) => shell(r, 14, 12, true));
    for (const [side, w] of [
      ['north', 14],
      ['south', 14],
      ['west', 12],
      ['east', 12],
    ])
      add(`block/sniffer_egg_${s}_${side}`, (r) => {
        const t = shell(r, w, 16, false);
        for (let y = 0; y < 16; y++) t.lift(0, y, 2 - y * 0.25, w, 1);
        return t;
      });
  }
  const GHAST = ['9f9191', 'b3a8a8', 'c7c0c0', 'f1f0f0'];
  GHAST.forEach((c, k) => {
    for (const side of ['top', 'bottom', 'north', 'south', 'east', 'west'])
      add(`block/dried_ghast_hydration_${k}_${side}`, (r) => {
        const t = grains(r, side === 'bottom' ? mix(c, '000000', 0.05) : c, { n: 44, tones: [-1, 0, 0, 1] });
        if (side === 'north') {
          for (const x of [2, 6]) t.rect(x, 3, 2, k === 3 ? 2 : 1, '4a4346', 0);
          t.rect(3, 7, 4, 1, '4a4346', 0);
        }
        if (k < 3) for (let j = 0; j < 3; j++) t.lift(r.int(0, 9), r.int(0, 9), -2.4, 3, 1);
        return t;
      });
    add(`block/dried_ghast_hydration_${k}_tentacles`, (r) =>
      mottle(new Tile(32).fill(['777575', '918e8e', 'aba9a9', 'e0dddd'][k]), r, { by: 0.4, fx: 8, fy: 8 }),
    );
  });
}
