// Redstone: dust, torches, repeaters, rails, pistons, switches and the machines.

import {
  clear,
  dust,
  FACING,
  FACING_UP,
  FACING6,
  flat,
  full,
  material,
  OPPOSITE,
  on,
  plain,
  SIDES,
  sided,
  through,
  woods,
} from './palette.js';
import { aim, box, cube, lay, mat, point, sheet, spin, turn } from './quads.js';

const WALL_DUST = 'redstone_dust_line1';
function wire(p) {
  const look = { tint: dust(+p.power) };
  const joined = SIDES.filter((s) => p[s] !== 'none');
  const bend = SIDES.some((s, k) => p[s] !== 'none' && p[SIDES[(k + 1) % 4]] !== 'none');
  const line = (s) => {
    const t = `redstone_dust_line${s === 'north' || s === 'south' ? 0 : 1}`;
    const arm = turn(box([0, 0.25, 0, 16, 0.25, 8], { u: [t, [0, 0, 16, 8]], d: [t, [0, 8, 16, 0]] }, look), s);
    const wall = p[s] === 'up' ? turn(box([0, 0, 0.25, 16, 16, 0.25], { s: WALL_DUST, n: WALL_DUST }, look), s) : [];
    return [...arm, ...wall];
  };
  return [...(bend || !joined.length ? mat(0.25, 'redstone_dust_dot', look) : []), ...joined.flatMap(line)];
}

/** A torch's stick, 2 by 2 and 10 tall, in the middle of its picture. */
const stick = (t, [x, y, z] = [7, 0, 7], h = 10) =>
  box(
    [x, y, z, x + 2, y + h, z + 2],
    { side: [t, [7, 6, 9, 6 + h]], u: [t, [7, 6, 9, 8]], d: [t, [7, 14, 9, 16]] },
    flat,
  );

/** Leaning out from the wall behind it. */
const wallTorch = (t, p) => turn(spin(stick(t, [7, 3.5, 15]), 'x', -22.5, [8, 3.5, 16]), p.facing);

const DIODE = [0, 0, 0, 16, 2, 16];

/** A repeater whose output is north; its facing is the way its input lies. */
function repeater(p) {
  const lit = on(p.powered);
  const t = lit ? 'redstone_torch' : 'redstone_torch_off';
  const z = 4 + p.delay * 2;
  const slide = on(p.locked)
    ? box([2, 2, z, 14, 4, z + 2], { n: 'bedrock', s: 'bedrock', u: 'bedrock', side: ['bedrock', [6, 7, 8, 9]] })
    : stick(t, [7, 2, z], 5);
  return turn(
    [
      ...box(DIODE, { side: 'smooth_stone', d: 'smooth_stone', u: `repeater${lit ? '_on' : ''}` }),
      ...stick(t, [7, 2, 2], 5),
      ...slide,
    ],
    OPPOSITE[p.facing],
  );
}

function comparator(p) {
  const lit = on(p.powered);
  const subtract = p.mode === 'subtract';
  const t = (yes) => (yes ? 'redstone_torch' : 'redstone_torch_off');
  return turn(
    [
      ...box(DIODE, { side: 'smooth_stone', d: 'smooth_stone', u: `comparator${lit ? '_on' : ''}` }),
      ...stick(t(lit), [4, 2, 11], 5),
      ...stick(t(lit), [10, 2, 11], 5),
      ...stick(t(subtract), [7, 2, 2], subtract ? 3 : 2),
    ],
    OPPOSITE[p.facing],
  );
}

/** Something made to stand on the floor with its front north, put on the floor, a wall or the ceiling. */
const attach = (quads, p) =>
  turn(p.face === 'floor' ? quads : p.face === 'wall' ? lay(quads) : turn(lay(lay(quads)), 'south'), p.facing);

function lever(p) {
  const handle = spin(
    box([7, 1, 7, 9, 11, 9], { side: ['lever', [7, 6, 9, 16]], u: ['lever', [7, 6, 9, 8]] }),
    'x',
    on(p.powered) ? -45 : 45,
    [8, 1, 8],
  );
  return attach([...box([5, 0, 4, 11, 3, 12], 'cobblestone'), ...handle], p);
}

const button = (skin, p) => attach(box([5, 0, 6, 11, on(p.powered) ? 1 : 2, 10], skin), p);

const pressed = (p) => on(p.powered) || +p.power > 0;
const pressurePlate = (id, p) =>
  box([1, 0, 1, 15, pressed(p) ? 0.5 : 1, 15], material(id.replace('_pressure_plate', '')));

/** A rail lies flat, climbs to one side, or bends. */
function rail(t, shape) {
  if (shape.startsWith('ascending')) {
    const slope = [
      {
        t,
        v: [
          [0, 17, 0, 0, 0],
          [0, 1, 16, 0, 16],
          [16, 1, 16, 16, 16],
          [16, 17, 0, 16, 0],
        ],
      },
      {
        t,
        v: [
          [16, 17, 0, 16, 0],
          [16, 1, 16, 16, 16],
          [0, 1, 16, 0, 16],
          [0, 17, 0, 0, 0],
        ],
      },
    ];
    return turn(slope, shape.replace('ascending_', ''));
  }
  const bend = { south_east: 0, south_west: 1, north_west: 2, north_east: 3 }[shape];
  return bend === undefined ? turn(mat(1, t), shape === 'east_west' ? 1 : 0) : turn(mat(1, `${t}_corner`), bend);
}

const PISTON = { u: 'piston_top', d: 'piston_bottom', side: 'piston_side' };
function piston(id, p) {
  const top = id === 'sticky_piston' ? 'piston_top_sticky' : 'piston_top';
  const body = on(p.extended)
    ? box([0, 0, 0, 16, 12, 16], { ...PISTON, u: ['piston_inner', undefined, 2] })
    : cube({ ...PISTON, u: [top, undefined, 2] });
  return point(body, p.facing);
}
function pistonHead(p) {
  const arm = ['piston_side', [on(p.short) ? 4 : 0, 0, 16, 4], 1];
  return point(
    [
      ...box([0, 12, 0, 16, 16, 16], {
        u: [p.type === 'sticky' ? 'piston_top_sticky' : 'piston_top', undefined, 2],
        d: 'piston_top',
        side: 'piston_side',
      }),
      ...box([6, on(p.short) ? 0 : -4, 6, 10, 12, 10], { side: arm }),
    ],
    p.facing,
  );
}

const SPOUT = { side: 'hopper_outside', u: 'hopper_outside', d: 'hopper_inside' };
/** A hopper: a bowl with two-pixel walls over a funnel and a spout that points down or to a side. */
function hopper(p) {
  const bowl = [
    ...box([0, 10, 0, 16, 11, 16], { end: 'hopper_inside', side: 'hopper_outside' }),
    ...[0, 1, 2, 3].flatMap((q) =>
      turn(
        [
          ...box([0, 11, 0, 16, 16, 2], { n: 'hopper_outside' }),
          ...box([2, 11, 0, 14, 16, 2], { s: 'hopper_outside' }),
          ...box([0, 11, 0, 14, 16, 2], { u: 'hopper_top' }),
        ],
        q,
      ),
    ),
  ];
  const spout =
    p.facing === 'down' ? box([6, 0, 6, 10, 4, 10], SPOUT) : turn(box([6, 4, 0, 10, 8, 4], SPOUT), p.facing);
  return [...bowl, ...box([4, 4, 4, 12, 10, 12], SPOUT), ...spout];
}

function dispenser(id, p) {
  if (p.facing === 'up' || p.facing === 'down')
    return point(cube({ u: `${id}_front_vertical`, d: 'furnace_top', side: 'furnace_top' }), p.facing);
  return turn(cube({ n: `${id}_front`, side: 'furnace_side', end: 'furnace_top' }), p.facing);
}

/** A picture on the four sides around a block's front, its top toward the front. */
const forward = (t) => ({ u: t, d: [t, undefined, 2], w: [t, undefined, 3], e: [t, undefined, 1] });

const observer = (p) =>
  aim(
    cube({
      n: 'observer_front',
      s: `observer_back${on(p.powered) ? '_on' : ''}`,
      side: 'observer_side',
      u: ['observer_top', [0, 16, 16, 0]],
      d: 'observer_top',
    }),
    p.facing,
  );

/** A block's twelve ways to stand, front and top: "north_up", "down_east". */
function oriented(quads, orientation) {
  const [front, top] = orientation.split('_');
  if (top === 'up') return turn(quads, front);
  // Looking up, its top side turns away from the way named; looking down, toward it.
  return front === 'up' ? turn(aim(quads, 'up'), OPPOSITE[top]) : turn(aim(quads, 'down'), top);
}

function crafter(p) {
  const [busy, set] = [on(p.crafting), on(p.triggered)];
  const side = busy ? '_crafting' : set ? '_triggered' : '';
  return oriented(
    cube({
      n: busy ? 'crafter_north_crafting' : 'crafter_north',
      s: set ? 'crafter_south_triggered' : 'crafter_south',
      e: `crafter_east${side}`,
      w: `crafter_west${side}`,
      u: [`crafter_top${side}`, undefined, 2],
      d: 'crafter_bottom',
    }),
    p.orientation,
  );
}

const jigsaw = (p) =>
  oriented(cube({ n: 'jigsaw_top', s: 'jigsaw_bottom', ...forward('jigsaw_side'), u: 'jigsaw_lock' }), p.orientation);

const commandBlock = (id, p) =>
  aim(
    cube({ n: `${id}_front`, s: `${id}_back`, ...forward(`${id}_${on(p.conditional) ? 'conditional' : 'side'}`) }),
    p.facing,
  );

function tripwire(p) {
  const y = 1.5;
  const some = SIDES.filter((s) => on(p[s]));
  return (some.length ? some : ['north', 'south']).flatMap((s) =>
    turn(
      box([7.75, y, 0, 8.25, y, 8], { u: ['tripwire', [0, 2, 16, 0], 1], d: ['tripwire', [0, 0, 16, 2], 1] }, flat),
      s,
    ),
  );
}
function tripwireHook(p) {
  const tilt = on(p.powered) ? -45 : on(p.attached) ? 0 : 45;
  const t = 'tripwire_hook';
  return turn(
    [
      ...box([6, 1, 14, 10, 9, 16], 'oak_planks'),
      ...spin(box([7.4, 5.2, 10, 8.8, 6.8, 14], 'oak_planks'), 'x', 45, [8, 6, 14]),
      ...spin(
        box([6.2, 4.2, 6.7, 9.8, 5, 10.3], { u: [t, [5, 3, 11, 9]], d: [t, [5, 3, 11, 9]], side: [t, [5, 3, 11, 4]] }),
        'x',
        tilt,
        [8, 6, 10],
      ),
      ...(on(p.attached) ? sheet([8, 0, 8, 6.7], [1.5, 2], 'tripwire', [0, 0, 16, 2], flat) : []),
    ],
    p.facing,
  );
}

const daylight = (p) =>
  box([0, 0, 0, 16, 6, 16], {
    side: 'daylight_detector_side',
    d: 'daylight_detector_side',
    u: `daylight_detector${on(p.inverted) ? '_inverted' : ''}_top`,
  });

const rod = (t, lit) =>
  [
    ...box([6, 12, 6, 10, 16, 10], { side: [t, [0, 0, 4, 4]], end: [t, [4, 0, 8, 4]] }),
    ...box([7, 0, 7, 9, 12, 9], { side: [t, [0, 4, 2, 16]], d: [t, [0, 4, 2, 6]] }),
  ].map((q) => (lit ? { ...q, flat: true } : q));

export const REDSTONE = [
  [
    'redstone_wire',
    'east=none|side|up north=none|side|up power=0-15 south=none|side|up west=none|side|up',
    (_, p) => wire(p),
    through,
  ],
  ['torch soul_torch copper_torch', '', (id) => stick(id), through],
  ['wall_torch soul_wall_torch copper_wall_torch', FACING, (id, p) => wallTorch(id.replace('wall_', ''), p), through],
  ['redstone_torch', 'lit=true|false', (id, p) => stick(on(p.lit) ? id : `${id}_off`), through],
  [
    'redstone_wall_torch',
    `${FACING} lit=true|false`,
    (_, p) => wallTorch(on(p.lit) ? 'redstone_torch' : 'redstone_torch_off', p),
    through,
  ],
  ['repeater', `delay=1-4 ${FACING} locked powered`, (_, p) => repeater(p)],
  ['comparator', `${FACING} mode=compare|subtract powered`, (_, p) => comparator(p)],
  ['lever', `face=wall|floor|ceiling ${FACING} powered`, (_, p) => lever(p), through],
  [
    [...woods('%_button'), 'stone_button', 'polished_blackstone_button'],
    `face=wall|floor|ceiling ${FACING} powered`,
    (id, p) => button(material(id.replace('_button', '')), p),
    through,
  ],
  [
    [...woods('%_pressure_plate'), 'stone_pressure_plate', 'polished_blackstone_pressure_plate'],
    'powered',
    pressurePlate,
    through,
  ],
  ['light_weighted_pressure_plate heavy_weighted_pressure_plate', 'power=0-15', pressurePlate, through],
  [
    'rail',
    'shape=north_south|east_west|ascending_east|ascending_west|ascending_north|ascending_south|south_east|south_west|north_west|north_east waterlogged',
    (_, p) => rail('rail', p.shape),
    through,
  ],
  [
    'powered_rail detector_rail activator_rail',
    'powered shape=north_south|east_west|ascending_east|ascending_west|ascending_north|ascending_south waterlogged',
    (id, p) => rail(on(p.powered) ? `${id}_on` : id, p.shape),
    through,
  ],
  ['piston sticky_piston', `extended ${FACING6}`, piston, { opaque: (p) => !on(p.extended) }],
  ['piston_head', `${FACING6} short type=normal|sticky`, (_, p) => pistonHead(p)],
  // A block on the move isn't drawn.
  ['moving_piston', `${FACING6} type=normal|sticky`, () => [], through],
  ['hopper', 'enabled=true|false facing=down|north|south|west|east', (_, p) => hopper(p)],
  ['dispenser dropper', `${FACING6} triggered`, dispenser, full],
  ['observer', 'facing=south|north|east|west|up|down powered', (_, p) => observer(p), full],
  [
    'crafter',
    'crafting orientation=north_up|down_east|down_north|down_south|down_west|up_east|up_north|up_south|up_west|west_up|east_up|south_up triggered',
    (_, p) => crafter(p),
    full,
  ],
  [
    'jigsaw',
    'orientation=north_up|down_east|down_north|down_south|down_west|up_east|up_north|up_south|up_west|west_up|east_up|south_up',
    (_, p) => jigsaw(p),
    full,
  ],
  ['command_block repeating_command_block chain_command_block', `conditional ${FACING6}`, commandBlock, full],
  ['tripwire', 'attached disarmed east north powered south west', (_, p) => tripwire(p), through],
  ['tripwire_hook', `attached ${FACING} powered`, (_, p) => tripwireHook(p), through],
  ['daylight_detector', 'inverted power=0-15', (_, p) => daylight(p)],
  ['target', 'power=0-15', (id) => cube(sided(id)), full],
  ['redstone_lamp', 'lit', (id, p) => cube(on(p.lit) ? `${id}_on` : id), full],
  ['tnt', 'unstable', (id) => cube(sided(id, 'tnt_bottom')), full],
  [
    'note_block',
    'instrument=harp|basedrum|snare|hat|bass|flute|bell|guitar|chime|xylophone|iron_xylophone|cow_bell|didgeridoo|bit|banjo|pling|trumpet|trumpet_exposed|trumpet_oxidized|trumpet_weathered|zombie|skeleton|creeper|dragon|wither_skeleton|piglin|custom_head note=0-24 powered',
    cube,
    full,
  ],
  ['slime_block', '', (id) => [...cube(id), ...box([3, 3, 3, 13, 13, 13], id)], clear],
  [
    'honey_block',
    '',
    () => [
      ...cube('honey_block_bottom'),
      ...box([1, 1, 1, 15, 15, 15], { side: 'honey_block_side', u: 'honey_block_top', d: 'honey_block_bottom' }),
    ],
    clear,
  ],
  [
    ['', 'exposed_', 'weathered_', 'oxidized_'].flatMap((a) => [`${a}lightning_rod`, `waxed_${a}lightning_rod`]),
    `${FACING_UP} powered waterlogged`,
    (id, p) => point(rod(on(p.powered) ? 'lightning_rod_on' : plain(id), on(p.powered)), p.facing),
  ],
];
