// Redstone: what moves, carries or answers to it, and the rails.
import { mix, Tile } from './paint.mjs';
import { blank, shape } from './sprites.mjs';
import { fibres, grains, mottle, planks, slab } from './surfaces.mjs';
import { frame } from './workshop.mjs';

const WOOD = 'a3834f';
const STONE = '767575';
const TIE = '73542f';
const STEEL = 'a2a0a0';

/** A track running up the tile: broad ties across, two rails along it. A middle rail is added when a color is given. */
function track(mid, { rail = STEEL, lit = false, plate } = {}) {
  const t = blank();
  for (const y of [1, 6, 11])
    for (let x = 0; x < 16; x++)
      t.dot(x, y, TIE, 1.2)
        .dot(x, y + 1, TIE, (x * 5) % 7 < 2 ? -0.8 : 0)
        .dot(x, y + 2, TIE, -1.6);
  if (plate) t.rect(6, 4, 4, 7, plate).bevel(6, 4, 4, 7, 1.4, -1.6);
  if (mid)
    for (let y = 0; y < 16; y++)
      t.dot(7, y, mid, (lit ? 1.6 : 0) + (y % 5 === 4 ? -1 : 0)).dot(
        8,
        y,
        mid,
        (lit ? 0.6 : -1.2) + (y % 5 === 4 ? -1 : 0),
      );
  for (const x of [3, 11]) for (let y = 0; y < 16; y++) t.dot(x, y, rail, 1.2).dot(x + 1, y, rail, -1.8);
  return t;
}
function bend() {
  const t = blank();
  // Around the bottom right corner: the same rails, ties along the spokes.
  for (const a of [0.26, 0.79, 1.31])
    t.each((x, y) => {
      const [dx, dy] = [15.5 - x, 15.5 - y];
      const off = dy * Math.cos(a) - dx * Math.sin(a);
      const d = Math.hypot(dx, dy);
      if (d > 2.4 && d < 16 && Math.abs(off) < Math.min(1.6, d / 7)) t.dot(x, y, TIE, off * 1.2);
    });
  t.each((x, y) => {
    const d = Math.hypot(15.5 - x, 15.5 - y);
    for (const r of [3, 11])
      if (d >= r && d < r + 1) t.dot(x, y, STEEL, -1.8);
      else if (d >= r + 1 && d < r + 2) t.dot(x, y, STEEL, 1.2);
  });
  return t;
}
/** The round hole things fly out of. */
const mouth = (t, dropper, cx = 7.5, cy = 7.5) =>
  t.each((x, y) => {
    const [dx, dy] = [Math.abs(x - cx), Math.abs(y - cy)];
    const d = dropper ? Math.max(dx, dy) : Math.hypot(dx, dy);
    if (d < 2.8) t.dot(x, y, '1b1a1a', 0);
    else if (d < 4.3) t.dot(x, y, '5b5a5a', x + y < cx + cy ? -1.2 : 1.4);
  });

export default function redstone(add) {
  add('block/tnt_side', (r) => {
    const t = fibres(r, 'cf3f2c', { by: 0.4 });
    for (const x of [0, 4, 8, 12]) t.lift(x, 0, -2, 1, 16).lift(x + 1, 0, 1, 1, 16);
    for (const y of [1, 14]) t.rect(0, y, 16, 1, 'd8cfc0').lift(0, y, -1, 16, 1);
    t.rect(1, 5, 14, 6, 'e0d8cc').bevel(1, 5, 14, 6, 0.8, -1.4).lift(1, 11, -2.4, 14, 1);
    return t.art(['###.#..#.###', '.#..##.#..#.', '.#..#.##..#.', '.#..#..#..#.'], { '#': ['3a322e', 0] }, 2, 6);
  });
  add('block/tnt_top', (r) => {
    const t = ends(r, '9a3c30');
    return t
      .rect(6, 6, 4, 4, '6f6258')
      .bevel(6, 6, 4, 4, 1.2, -1.4)
      .dot(7, 7, '2a2522')
      .dot(8, 7, '2a2522')
      .dot(8, 8, 'd9c9a8');
  });
  add('block/tnt_bottom', (r) => ends(r, 'a74335'));
  function ends(r, c) {
    const t = mottle(new Tile().fill(c), r, { by: 0.3 });
    for (let y = 0; y < 16; y += 4) for (let x = 0; x < 16; x += 4) t.bevel(x, y, 4, 4, 1.4, -2);
    return t;
  }
  add('block/note_block', (r) => {
    const t = frame(planks(r, '5d3f2c'), r, '53361f', 2);
    return t
      .art(['..###', '..#.#', '..#.#', '###.#', '##.##', '...##'], { '#': ['2a180c', 0] }, 5, 5)
      .lift(5, 11, 1, 2, 1);
  });
  add('block/jukebox_side', (r) => frame(planks(r, '5d3f2c'), r, '53361f', 2));
  add('block/jukebox_top', (r) => {
    const t = frame(mottle(new Tile().fill('65462f'), r, { by: 0.3 }), r, '56381f', 2);
    t.each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 5) t.dot(x, y, '2f2420', d > 4 ? -0.6 : Math.floor(d) % 2 ? 0.8 : 0);
    });
    return t.rect(4, 7, 8, 1, '0f0b0a').rect(7, 6, 2, 1, 'b08a4a', 0.5);
  });

  // Dust. White: it takes its color from the signal.
  const D = 'f0f0f0';
  const line = (r) => {
    const t = blank();
    for (let y = 0; y < 16; y++) {
      const x = 7 + (y % 5 === 2 ? 1 : 0) - (y % 7 === 4 ? 1 : 0);
      t.dot(x, y, D, r.pick([-1, 0, 0])).dot(x + 1, y, D, r.pick([-3, -1.6]));
      if (y % 6 === 0) t.dot(x + r.pick([-1, 2]), y, D, -3);
    }
    return t;
  };
  add('block/redstone_dust_line0', line);
  add('block/redstone_dust_line1', line);
  add('block/redstone_dust_dot', (r) => {
    const t = blank();
    return t.each((x, y) => {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 2 || (d < 4 && r() < 0.6)) t.dot(x, y, D, d < 1.5 ? 0 : r.pick([-3, -1.5, 0]));
    });
  });
  add('block/redstone_dust_overlay', () => blank());
  add('block/redstone_torch', () => rtorch(true));
  add('block/redstone_torch_off', () => rtorch(false));
  function rtorch(on) {
    const t = blank();
    const [a, b] = on ? ['ff6a52', 'e0221a'] : ['5c2a20', '43201a'];
    for (let y = 8; y < 16; y++) t.dot(7, y, '7a5232', 1 - (y - 8) * 0.15).dot(8, y, '7a5c36', -1.2);
    if (on)
      for (const [x, y] of [
        [6, 5],
        [7, 5],
        [8, 5],
        [9, 5],
        [6, 6],
        [9, 6],
        [6, 7],
        [9, 7],
      ])
        t.dot(x, y, b, 0.5);
    return t.dot(7, 6, a, 1.4).dot(8, 6, a, 0).dot(7, 7, b, 0.8).dot(8, 7, b, -0.8);
  }
  // Repeaters and comparators: the signal leaves at the top of the tile.
  const board = (r) => slab(r, 'a9a7a5', { face: 0.35, light: 0.8, dark: -1.2 });
  const wire = (on) => (on ? ['d4261a', 1] : ['5e1812', 0]);
  for (const on of [0, 1]) {
    const s = on ? '_on' : '';
    add(`block/repeater${s}`, (r) => {
      const t = board(r).rect(5, 1, 6, 4, '8e8c8a', -0.5).bevel(5, 1, 6, 4, -1, 0.8);
      for (let y = 5; y < 15; y++) t.dot(7, y, ...wire(on)).dot(8, y, wire(on)[0], -0.6);
      return t.art(['.##.', '####'], { '#': wire(on) }, 6, 5);
    });
    add(`block/comparator${s}`, (r) => {
      const t = board(r);
      for (let k = 0; k < 6; k++)
        for (let x = 7 - Math.floor(k * 0.6); x <= 8 + Math.floor(k * 0.6); x++) t.dot(x, 5 + k, ...wire(on));
      t.rect(7, 8, 2, 2, 'b9b7b5');
      for (const x of [4, 10])
        t.rect(x, 11, 2, 2, '8e8c8a')
          .dot(x, 13, ...wire(on))
          .dot(x + 1, 13, wire(on)[0], -0.6);
      return t.rect(6, 1, 4, 4, '8e8c8a', -0.5).bevel(6, 1, 4, 4, -1, 0.8);
    });
    add(`block/observer_back${s}`, (r) => {
      const t = slab(r, '4c4b4a', { face: 0.5 }).bevel(3, 3, 10, 10, -1.4, 1.2);
      return t.rect(6, 6, 4, 4, on ? 'e23a24' : '3c1612').bevel(6, 6, 4, 4, on ? 1.4 : -0.8, -0.8);
    });
    add(`block/redstone_lamp${s}`, (r) => {
      const t = slab(r, on ? '6b4124' : '55443b', { face: 0.4, light: 2, dark: -2.4 });
      const glass = on ? 'a5733f' : '62321a';
      t.rect(1, 1, 14, 14, glass).bevel(1, 1, 14, 14, -1.6, 1);
      t.each((x, y) => {
        const d = Math.hypot(x - 7.5, y - 7.5);
        if (d > 6.2) return;
        if (on) t.dot(x, y, d < 2.6 ? 'fffbe0' : d < 4.6 ? 'ffdb8e' : 'e9a850');
        else t.lift(x, y, d > 5.2 ? -2.2 : d < 3 ? 1.4 : 0.6);
      });
      if (!on) t.lift(4, 4, 2, 3, 1).lift(4, 5, 2, 1, 2);
      return t;
    });
    add(`block/powered_rail${s}`, () => track(on ? 'c83a26' : '7c2e22', { rail: 'bb9d55', lit: on }));
    add(`block/activator_rail${s}`, () => {
      const t = track(null, {});
      for (const y of [4, 9, 14]) t.rect(6, y, 4, 2, on ? 'e23a24' : '6a1c14', 0).lift(6, y, on ? 1.4 : 0.6, 4, 1);
      return t;
    });
    add(`block/detector_rail${s}`, () => track(null, { plate: on ? 'b8443a' : '8a8584' }));
  }
  add('block/observer_front', (r) => {
    const t = slab(r, '6b6a6a', { face: 0.5 });
    t.rect(2, 3, 12, 6, '8a8887').bevel(2, 3, 12, 6, 1.2, -1.6);
    for (const x of [4, 10]) t.rect(x, 5, 2, 2, '1c1b1b').dot(x, 5, 'a23426', 0);
    return t.rect(5, 11, 6, 2, '2a2929').lift(5, 13, 1.4, 6, 1);
  });
  add('block/observer_side', (r) => slab(r, '484747', { face: 0.6 }).lift(0, 7, -1.4, 16, 1).lift(0, 8, 1, 16, 1));
  add('block/observer_top', (r) => {
    const t = slab(r, '666565', { face: 0.5 });
    for (let k = 0; k < 6; k++) t.rect(7 - k, 4 + k, 2 + 2 * k, 1, '3a3939', k === 5 ? -0.5 : 0.4);
    return t.rect(6, 10, 4, 3, '3a3939');
  });

  // Pistons and the boxes that shoot and sort.
  const block = (r) => grains(r, STONE, { n: 60, tones: [-1, 0, 0, 1] });
  add('block/piston_side', (r) => {
    const t = block(r).bevel(0, 4, 16, 12, 1.2, -1.8);
    t.paste(planks(r, WOOD), 0, 0, { h: 4 }).lift(0, 0, 3, 16, 1).lift(0, 3, -1.6, 16, 1).lift(0, 4, -1.6, 16, 1);
    return t.lift(3, 8, -1.4, 10, 1).lift(3, 9, 1, 10, 1);
  });
  add('block/piston_bottom', (r) => {
    const t = block(r).bevel(0, 0, 16, 16, 1.2, -1.8).rect(3, 3, 10, 10, '5a5959').bevel(3, 3, 10, 10, -1.4, 1.4);
    return t.rect(6, 6, 4, 4, '3f3e3e').bevel(6, 6, 4, 4, 1.4, -1.4);
  });
  add('block/piston_inner', (r) =>
    block(r).bevel(0, 0, 16, 16, 1.2, -1.8).rect(5, 5, 6, 6, '2c2b2b').bevel(5, 5, 6, 6, -1, 1.4),
  );
  const head = (r) => frame(planks(r, WOOD), r, '8f7a55', 2);
  add('block/piston_top', (r) => bolts(head(r)));
  add('block/piston_top_sticky', (r) => {
    const t = bolts(head(r));
    t.rect(3, 2, 10, 12, '6fae55').rect(2, 3, 12, 10, '6fae55').bevel(3, 3, 10, 10, 1.4, -1.4);
    return t.lift(5, 5, 1.6, 2, 2).lift(10, 8, 1.4).lift(6, 10, -1.2, 3, 1);
  });
  function bolts(t) {
    for (const [x, y] of [
      [1, 1],
      [13, 1],
      [1, 13],
      [13, 13],
    ])
      t.rect(x, y, 2, 2, '6c6b6b')
        .dot(x, y, '6c6b6b', 2)
        .dot(x + 1, y + 1, '6c6b6b', -2);
    return t;
  }
  for (const [n, d] of [
    ['dispenser', false],
    ['dropper', true],
  ]) {
    add(`block/${n}_front`, (r) => mouth(slab(r, '7e7d7d', { face: 0.5 }).bevel(1, 1, 14, 14, -0.8, 0.6), d));
    add(`block/${n}_front_vertical`, (r) => mouth(slab(r, '6a6969', { face: 0.5 }), d));
  }
  // The crafter: its front faces north.
  const CR = '83745f';
  const crafter = (r, c = CR) => {
    const t = slab(r, c, { face: 0.3 }).rect(0, 12, 16, 4, '6b6a69').bevel(0, 12, 16, 4, 1.2, -1.6);
    for (const x of [1, 13]) t.rect(x, 2, 2, 9, '6f5738').bevel(x, 2, 2, 9, 1, -1.4);
    return t;
  };
  const grid = (t, lit, x0 = 4, y0 = 3) => {
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        t.rect(x0 + k * 3, y0 + j * 3, 2, 2, lit ? 'd9432c' : '4a3f33').lift(
          x0 + k * 3,
          y0 + j * 3,
          lit ? 1.2 : -1,
          2,
          1,
        );
    return t;
  };
  for (const side of ['east', 'west'])
    for (const [s, c] of [
      ['', '5a1a14'],
      ['_triggered', 'e23a24'],
      ['_crafting', 'f0704a'],
    ])
      add(`block/crafter_${side}${s}`, (r) =>
        crafter(r).rect(5, 4, 6, 5, '6f6250').bevel(5, 4, 6, 5, -1.2, 1).rect(7, 6, 2, 1, c, 0.5),
      );
  add('block/crafter_north', (r) => mouth(crafter(r, '776f64'), true, 7.5, 6.5));
  add('block/crafter_north_crafting', (r) => mouth(crafter(r, '6f665a'), true, 7.5, 6.5).rect(6, 5, 4, 3, 'b0703c'));
  add('block/crafter_south', (r) => grid(crafter(r), false));
  add('block/crafter_south_triggered', (r) => grid(crafter(r), true));
  add('block/crafter_top', (r) => ctop(r, '6f1f1a'));
  add('block/crafter_top_triggered', (r) => ctop(r, 'd9432c'));
  add('block/crafter_top_crafting', (r) => ctop(r, 'ff7a50', '8c6464'));
  function ctop(r, lamp, c = '706364') {
    const t = slab(r, c, { face: 0.3 });
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++)
        t.rect(3 + k * 4 - (k > 1 ? 1 : 0), 2 + j * 4 - (j > 1 ? 1 : 0), 3, 3, '5c5253').bevel(
          3 + k * 4 - (k > 1 ? 1 : 0),
          2 + j * 4 - (j > 1 ? 1 : 0),
          3,
          3,
          -1.2,
          1,
        );
    return t.rect(6, 13, 4, 2, lamp, 0.5);
  }
  add('block/crafter_bottom', (r) => slab(r, '4f4f4f', { face: 0.5 }));

  // Rails, levers, strings.
  add('block/rail', () => track(null));
  add('block/rail_corner', () => bend());
  add('block/lever', () => {
    const t = blank();
    for (let y = 6; y < 16; y++)
      t.dot(7, y, y < 8 ? '8a867f' : '7a5c36', y < 8 ? 1.5 : 0.8).dot(8, y, y < 8 ? '8a867f' : '7a5c36', -1.2);
    return t;
  });
  add('block/tripwire', () => {
    const t = blank();
    // Versions before 26.1 take the string from the top four rows.
    for (const y of [0, 4])
      for (let x = 0; x < 16; x++)
        t.dot(x, y, '9a9a9a', 0.6)
          .dot(x, y + 1, '7a7a7a', x % 3 === 0 ? 0.6 : -0.6)
          .dot(x, y + 2, '8a8a8a', 0.4)
          .dot(x, y + 3, '747474', x % 4 === 0 ? 0.6 : -0.6);
    return t;
  });
  add('block/tripwire_hook', () => {
    const t = blank();
    t.rect(5, 3, 6, 6, '9a9a9a').bevel(5, 3, 6, 6, 1.4, -1.6).clear(7, 5, 2, 2);
    for (let y = 9; y < 13; y++) t.dot(7, y, '8f7046', 0.8).dot(8, y, '8f7046', -1.2);
    return t.rect(4, 12, 8, 3, '8f7046').bevel(4, 12, 8, 3, 1.2, -1.4);
  });
  const solar = (c, line2) => (r) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.25 });
    for (const x of [2, 9]) {
      t.rect(x, 2, 5, 12, line2).bevel(x, 2, 5, 12, 0.8, -1.4);
      for (const y of [5, 8, 11]) t.lift(x, y, -1.6, 5, 1);
      t.lift(x + 2, 2, -0.9, 1, 12);
    }
    return frame(t, r, '5a4630', 1);
  };
  add('block/daylight_detector_top', solar('5f4d36', 'a89b84'));
  add('block/daylight_detector_inverted_top', solar('5a4c3c', '83888c'));
  add('block/daylight_detector_side', (r) => planks(r, '433724'));

  // For builders of maps and games.
  const machine = (r, c, rim) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.3 });
    t.each((x, y) => Math.min(x, y, 15 - x, 15 - y) === 0 && t.dot(x, y, rim, (x * 3 + y * 5) % 4 ? 0 : 1));
    return t.bevel(1, 1, 14, 14, 1, -1.4);
  };
  for (const [n, c, rim] of [
    ['command_block', 'b88a6b', '8a6248'],
    ['chain_command_block', '84a597', '5c7a6c'],
    ['repeating_command_block', '806eb0', '5c4c88'],
  ]) {
    const dark = mix(rim, '000000', 0.3);
    add(`block/${n}_front`, (r) =>
      machine(r, c, rim)
        .rect(5, 5, 6, 6, dark)
        .bevel(5, 5, 6, 6, -1, 1.2)
        .rect(6, 6, 4, 4, 'e8e2d4', 0)
        .rect(7, 7, 2, 2, dark, -1),
    );
    add(`block/${n}_back`, (r) =>
      machine(r, c, rim).rect(5, 5, 6, 6, dark).bevel(5, 5, 6, 6, -1, 1.2).rect(6, 7, 4, 2, rim, 0.5),
    );
    add(`block/${n}_side`, (r) =>
      shape(
        machine(r, c, rim),
        ['...##...', '..####..', '.######.', '...##...', '...##...', '...##...', '...##...'],
        { '#': dark },
        4,
        4,
      ),
    );
    add(`block/${n}_conditional`, (r) =>
      shape(
        machine(r, c, rim),
        ['...##...', '..####..', '.######.', '...##...', '........', '.######.', '..####..', '...##...'],
        { '#': dark },
        4,
        4,
      ),
    );
  }
  const plan = (r, c, sign) => {
    const t = machine(r, c, '2a222c');
    return sign ? shape(t, sign, { '#': 'd9c8dd' }, 4, 4) : t;
  };
  add('block/structure_block', (r) =>
    plan(r, '5c4c5d', ['##.##.##', '#......#', '........', '#..##..#', '#..##..#', '........', '#......#', '##.##.##']),
  );
  add('block/structure_block_corner', (r) =>
    plan(r, '403642', ['#####...', '#.......', '#.......', '#.......', '#.......', '........']),
  );
  add('block/structure_block_data', (r) =>
    plan(r, '4c3f4e', ['########', '........', '######..', '........', '########', '........', '####....']),
  );
  add('block/structure_block_load', (r) =>
    plan(r, '403642', ['...##...', '...##...', '.######.', '..####..', '...##...', '........', '########']),
  );
  add('block/structure_block_save', (r) =>
    plan(r, '524454', ['...##...', '..####..', '.######.', '...##...', '...##...', '........', '########']),
  );
  add('block/jigsaw_top', (r) =>
    shape(
      machine(r, '4e444f', '2a222c'),
      ['...##...', '..####..', '..####..', '########', '########', '..####..', '..####..', '...##...'],
      { '#': '6f6271' },
      4,
      4,
    ),
  );
  add('block/jigsaw_bottom', (r) => machine(r, '241d27', '181219'));
  add('block/jigsaw_side', (r) =>
    shape(machine(r, '3c343d', '2a222c'), ['..##..', '.####.', '######'], { '#': '6f6271' }, 5, 3),
  );
  add('block/jigsaw_lock', (r) =>
    shape(machine(r, '2c252e', '1f1920'), ['.####.', '.#..#.', '######', '######', '######'], { '#': '5a4f5c' }, 5, 5),
  );
  for (const [n, c, art] of [
    ['accept', '82bf72', ['......##', '.....##.', '#...##..', '##.##...', '.###....', '..#.....']],
    ['fail', '7c70ab', ['##..##', '.####.', '..##..', '.####.', '##..##']],
    ['log', '8cb0d8', ['######', '......', '####..', '......', '######']],
    ['start', 'c19f77', ['##....', '####..', '######', '####..', '##....']],
  ])
    add(`block/test_block_${n}`, (r) => shape(machine(r, c, mix(c, '000000', 0.3)), art, { '#': 'f4f4ee' }, 5, 5));
  add('block/test_instance_block', (r) =>
    shape(machine(r, '7f7977', '55504e'), ['##.##', '#...#', '.....', '#...#', '##.##'], { '#': 'd8d2d0' }, 5, 5),
  );
}
