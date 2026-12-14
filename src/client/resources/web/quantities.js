import { blockXYZ } from './sections.js';

const TALL =
  /^(sunflower|lilac|rose_bush|peony|tall_grass|large_fern|tall_seagrass|pitcher_crop|pitcher_plant|small_dripleaf)$/;
const FOOT = { north: [0, 0, 1], south: [0, 0, -1], east: [-1, 0, 0], west: [1, 0, 0] };
const VINE_FACES = ['north', 'south', 'east', 'west', 'up'];
const FACES = [...VINE_FACES, 'down'];

function cost(entry) {
  if (!entry || entry.air || entry.t) return 0;
  if (typeof entry.p !== 'string' || !entry.p || !entry.n.startsWith('minecraft:')) return 1;
  const id = entry.n.slice(10);
  const props = Object.fromEntries(entry.p.split(',').map((pair) => pair.split('=')));
  const four = (value) => (/^[1-4]$/.test(value) ? Number(value) : 1);
  if (id.endsWith('_slab')) return props.type === 'double' ? 2 : 1;
  if (id === 'candle' || id.endsWith('_candle')) return four(props.candles);
  if (id === 'sea_pickle') return four(props.pickles);
  if (id === 'turtle_egg') return four(props.eggs);
  if (id === 'pink_petals' || id === 'wildflowers') return four(props.flower_amount);
  if (id === 'leaf_litter') return four(props.segment_amount);
  if (id === 'snow') return /^[1-8]$/.test(props.layers) ? Number(props.layers) : 1;
  if (id === 'vine' || id === 'glow_lichen' || id === 'resin_clump' || id === 'sculk_vein') {
    const faces = id === 'vine' ? VINE_FACES : FACES;
    return faces.filter((face) => props[face] === 'true').length || 1;
  }
  if (id.endsWith('_door') || TALL.test(id)) {
    if (props.half === 'upper') return { offset: [0, -1, 0] };
    if (props.half === 'lower') return { anchor: true };
  }
  if (id.endsWith('_bed') && Object.hasOwn(FOOT, props.facing)) {
    if (props.part === 'head') return { offset: FOOT[props.facing], facing: props.facing };
    if (props.part === 'foot') return { anchor: true, facing: props.facing };
  }
  return 1;
}

export function itemAmounts({ palette, sec }) {
  const costs = palette.map(cost);
  const [width, height, depth] = sec.size;
  return (index, col, row, layer) => {
    const value = costs[index];
    if (typeof value === 'number') return value;
    if (value.anchor) return 1;
    const [dx, dy, dz] = value.offset;
    col += dx;
    row += dy;
    layer += dz;
    if (col < 0 || col >= width || row < 0 || row >= height || layer < 0 || layer >= depth) return 1;
    const other = blockXYZ(sec, col, row, layer);
    return costs[other]?.anchor && costs[other].facing === value.facing && palette[other].n === palette[index].n
      ? 0
      : 1;
  };
}

function stackSize(id, limit) {
  if (Number.isInteger(limit) && limit >= 1 && limit <= 99) return limit;
  if (!id?.startsWith('minecraft:')) return 64;
  const name = id.slice(10);
  if (/(_sign|_banner)$/.test(name)) return 16;
  if (/^(sign|bucket|snowball|egg|blue_egg|brown_egg|ender_pearl|honey_bottle|armor_stand)$/.test(name)) return 16;
  if (/(_bed|_bucket|_boat|_raft|minecart|potion)$/.test(name)) return 1;
  if (/^(cake|saddle|elytra|shield|bow|crossbow|trident)$/.test(name)) return 1;
  return 64;
}

export function bundles(count, id, limit) {
  const size = stackSize(id, limit);
  if (count < size || /^minecraft:(\w+_)?shulker_box$/.test(id)) return [];
  const boxes = Math.floor(count / (27 * size));
  if (size === 1) return boxes ? [boxes, 0, count % 27] : [];
  return [boxes, Math.floor(count / size) % 27, count % size];
}
