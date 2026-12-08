// Item icons: what chests, item frames and the materials list show.

import { COVERS, DYES } from './dyed.mjs';
import { COPPER } from './metal.mjs';
import { mix } from './paint.mjs';
import { blank, icon, relief, round, rows, shape } from './sprites.mjs';
import { WOODS } from './wood.mjs';

const STICK = '74552c';

/** Outlines several icons share: m is the material, h the handle. */
const OUT = {
  sword: rows(`
    .............mm.
    ............mmm.
    ...........mmmm.
    ..........mmmm..
    .........mmmm...
    ........mmmm....
    .......mmmm.....
    ..g...mmmm......
    ..gg.mmmm.......
    ...gmmmm........
    ....ggm.........
    ...hhggg........
    ..hhh.gg........
    .hhh............
    .hh.............
    ................`),
  pickaxe: rows(`
    ................
    ....mmmmmm......
    ...mmmmmmmmm....
    ....mm..mmmmh...
    .........mhhmm..
    .........hhmmm..
    ........hh.mmm..
    .......hh...mmm.
    ......hh....mmm.
    .....hh.....mm..
    ....hh......mm..
    ...hh.......m...
    ..hh............
    .hh.............
    ................`),
  axe: rows(`
    .......mm.......
    ......mmmm......
    ....mmmmmmmhh...
    ..mmmmmmmmhh....
    ..mmmmmmmhhm....
    ..mmmmmmhhmmm...
    ...mmmmhhmmmm...
    ......hh.mmm....
    .....hh...m.....
    ....hh..........
    ...hh...........
    ..hh............
    .hh.............
    ................`),
  shovel: rows(`
    ................
    ...........mmm..
    ..........mmmmm.
    .........mmmmmm.
    .........mmmmmm.
    .........mmmmm..
    .........hmm....
    ........hh......
    .......hh.......
    ......hh........
    .....hh.........
    ....hh..........
    .hhhh...........
    ..hhh...........
    ..hh............
    ................`),
  hoe: rows(`
    ................
    .....mmmmm......
    ....mmmmmmmh....
    ....mmm.mmhh....
    .....m...hh.....
    ........hh......
    .......hh.......
    ......hh........
    .....hh.........
    ....hh..........
    ...hh...........
    ..hh............
    .hh.............
    ................`),
  spear: rows(`
    .............mmm
    ...........mmmmm
    ..........mmmmm.
    ..........mmmmm.
    ...........mmm..
    .........hhmm...
    ........hh......
    .......hh.......
    ......hh........
    .....hh.........
    ....hh..........
    ...hh...........
    ..hh............
    .hh.............
    hh..............
    h...............`),
  helmet: rows(`
    ....mmmmmm....
    ..mmmmmmmmmm..
    .mmmmmmmmmmmm.
    .mmmmmmmmmmmm.
    mmmmmmmmmmmmmm
    mmmmddddddmmmm
    mmmd......dmmm
    mmm........mmm
    mmm........mmm
    .m..........m.`),
  chestplate: rows(`
    ..mmm....mmm..
    .mmmmm..mmmmm.
    mmmmmmmmmmmmmm
    mmmmmmmmmmmmmm
    mmmmmmddmmmmmm
    mm.mmmddmmm.mm
    mm.mmmddmmm.mm
    ...mmmddmmm...
    ...mmmddmmm...
    ...mmmmmmmm...
    ...mmmmmmmm...
    ....mmmmmm....`),
  leggings: rows(`
    .mmmmmmmmmm.
    .mddddddddm.
    mmmmmmmmmmmm
    mmmmmddmmmmm
    mmmmd..dmmmm
    mmmm....mmmm
    mmmm....mmmm
    mmmm....mmmm
    mmmm....mmmm
    mmmm....mmmm
    mmmm....mmmm
    .mmm....mmm.`),
  boots: rows(`
    .mmmm....mmmm.
    .mmmm....mmmm.
    .mmmm....mmmm.
    .mmmm....mmmm.
    .mmmm....mmmm.
    mmmmm....mmmmm
    mmmmm....mmmmm
    ddddd....ddddd`),
  horse: rows(`
    .............m..
    ............mmm.
    ...........mmmmm
    .mmmmmmmmmmmmmmm
    mmmmmmmmmmmmm.mm
    mmmddmmmddmmm...
    mmmddmmmddmmm...
    mmmmmmmmmmmm....
    .mmm.mmmm.mm....
    .mm...mm..mm....`),
  nautilus: rows(`
    .....mmmmmm...
    ...mmmmmmmmm..
    ..mmddddddmmm.
    .mmdmmmmmmdmm.
    .mmdmddddmdmm.
    .mmdmdmmdmdmm.
    .mmdmdmddmdm..
    .mmdmdmmmmd...
    ..mmdmddddd...
    ...mmdmmmmmm..
    ....mmmmmmmm..`),
  ingot: rows(`
    ....tttttttttt
    ...ttttttttttm
    ..ttttttttttmm
    .ttttttttttmmm
    eeeeeeeeeeemmm
    eeeeeeeeeeemm.
    eeeeeeeeeeem..
    eeeeeeeeeee...`),
  nugget: rows(`
    ..mmmm.
    .mmmmmm
    mmmmmmm
    mmmmmm.
    .mmmm..`),
  lump: rows(`
    ....mmmmm....
    ..mmmmmmmmm..
    .mmmmmmmmmmm.
    mmmmmmmmmmmm.
    mmmmmmmmmmmmm
    mmmmmmmmmmmmm
    .mmmmmmmmmmmm
    .mmmmmmmmmmm.
    ...mmmmmmmm..
    .....mmmm....`),
  gem: rows(`
    ...mmmmmmm...
    ..mmmmmmmmm..
    .mmmmmmmmmmm.
    mmmmmmmmmmmmm
    .mmmmmmmmmmm.
    ..mmmmmmmmm..
    ...mmmmmmm...
    ....mmmmm....
    .....mmm.....
    ......m......`),
  shard: rows(`
    .........mm.
    .......mmmm.
    ......mmmmm.
    .....mmmmmm.
    ....mmmmmm..
    ...mmmmmmm..
    ..mmmmmmm...
    .mmmmmmm....
    .mmmmmm.....
    mmmmmm......
    mmmm........`),
  dish: rows(`
    .....mmmm.....
    ...mmlmmmmm...
    ..mlmmmmmmmm..
    .mmmmmmlmmmmm.
    .mmlmmmmmmmmm.
    bmmmmmmmmmmmmb
    bbbmmmmmmmmbbb
    .bbbbbbbbbbbb.
    ...bbbbbbbb...`),
  pile: rows(`
    ......mm.....
    ....mmmmm....
    ...mmmmmmm...
    ..mmmmmmmmm..
    .mmmmmmmmmmm.
    mmmmmmmmmmmmm
    .mmmmmmmmmmm.`),
  rod: rows(`
    ...........mm.
    ..........mmm.
    .........mmm..
    ........mmm...
    .......mmm....
    ......mmm.....
    .....mmm......
    ....mmm.......
    ...mmm........
    ..mmm.........
    .mmm..........
    .mm...........`),
  bottle: rows(`
    .....kkkk.....
    .....gccg.....
    .....g..g.....
    .....g..g.....
    ....gg..gg....
    ...gg....gg...
    ..gg......gg..
    ..g........g..
    ..g........g..
    ..gg......gg..
    ...gg....gg...
    ....gggggg....`),
  linger: rows(`
    ......kk......
    .....gccg.....
    ....gg..gg....
    ..gggg..gggg..
    .gg.gg..gg.gg.
    .g.gg....gg.g.
    .ggg......ggg.
    ..gg......gg..
    ...gg....gg...
    ....gg..gg....
    ...gggggggg...`),
  splash: rows(`
    ......kk......
    .....gccg.....
    ....gg..gg....
    ...gg....gg...
    ..gg......gg..
    ..g........g..
    ..g........g..
    ..g........g..
    ..gg......gg..
    ...gggggggg...`),
  juice: rows(`
    ..............
    ..............
    ..............
    ..............
    ..............
    ......ww......
    .....wwww.....
    ...wwwwwwww...
    ...wwwwwwww...
    ....wwwwww....
    .....wwww.....
    ..............`),
  bucket: rows(`
    ...mmmmmmmm...
    .mmllllllllmm.
    mmllllllllllmm
    mmmllllllllmmm
    mmmmmmmmmmmmmm
    .mmmmmmmmmmmm.
    .mmmmmmmmmmmm.
    .mmmmmmmmmmmm.
    ..mmmmmmmmmm..
    ..mmmmmmmmmm..
    ..mmmmmmmmmm..
    ...mmmmmmmm...`),
  book: rows(`
    ....ccccccccc.
    ...cccccccccc.
    ..ccccccccccc.
    .ccccccccccccc
    .ccccccccccccc
    .ccccccccccccc
    cccccccccccccc
    ccccccccccccc.
    cpppppppppppc.
    cppppppppppcc.
    .cccccccccccc.`),
  paper: rows(`
    ..ppppppppp.
    ..pppppppppp
    .ppppppppppp
    .pppppppppp.
    .pppppppppp.
    .pppppppppp.
    pppppppppp..
    pppppppppp..
    pppppppppp..
    ppppppppppp.
    .pppppppppp.
    ..ppppppppp.`),
  map: rows(`
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp
    pppppppppppppp`),
  sherd: rows(`
    ...mmmmmmmm...
    .mmmmmmmmmmm..
    .mmmmmmmmmmmm.
    mmmmmmmmmmmmmm
    mmmmmmmmmmmmmm
    mmmmmmmmmmmmm.
    .mmmmmmmmmmmm.
    .mmmmmmmmmmm..
    ..mmmmmmmmmmm.
    ..mmmmmmmmmm..
    ....mmmmmmm...
    .....mmm......`),
  template: rows(`
    ..mmmmmmmm..
    .mmmmmmmmmm.
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    mmmmmmmmmmmm
    .mmmmmmmmmm.
    .mmmmmmmmmm.
    ..mmm..mmm..`),
  boat: rows(`
    .w............w.
    .ww..........ww.
    .wwooo......www.
    .wwwoooooooowww.
    .wwwwwwwwwwwwww.
    .wwwwwwwwwwwwww.
    ..wwwwwwwwwwww..
    ...wwwwwwwwww...
    ....wwwwwwww....`),
  raft: rows(`
    .wwwwwwwwwwwwww.
    wwwwwwwwwwwwwwww
    ................
    .wwwwwwwwwwwwww.
    wwwwwwwwwwwwwwww
    ................
    .wwwwwwwwwwwwww.
    wwwwwwwwwwwwwwww`),
  cart: rows(`
    mm............mm
    mmm..........mmm
    mmmmmmmmmmmmmmmm
    mmmmmmmmmmmmmmmm
    mmmmmmmmmmmmmmm.
    .mmmmmmmmmmmmmm.
    .mmmmmmmmmmmmm..
    ..kk......kk....
    ..kk......kk....`),
  bowl: rows(`
    ..ssssssssss..
    .ssssssssssss.
    wssssssssssssw
    wwwsssssssswww
    wwwwwwwwwwwwww
    .wwwwwwwwwwww.
    ..wwwwwwwwww..
    ....wwwwww....`),
  meat: rows(`
    ......mmmmm...
    ....mmmmmmmmm.
    ..mmmmmmmmmmm.
    .mmmmmmmmmmmmm
    mmmmmmmmmmmmmm
    mmmmmmmmmmmmm.
    ffmmmmmmmmmm..
    .fffmmmmmm....
    ...fffff......`),
  bird: rows(`
    .....mmmmm....
    ...mmmmmmmmm..
    ..mmmmmmmmmmm.
    ..mmmmmmmmmmm.
    .mmmmmmmmmmmm.
    .mmmmmmmmmmm..
    .mmmmmmmmmm...
    ..bmmmmmmm....
    .bb.mmmm......
    bb............
    .b............`),
  chop: rows(`
    ........mmmm..
    ......mmmmmmm.
    .....mmmmmmmm.
    ....mmmmmmmmm.
    ....mmmmmmmm..
    ...mmmmmmmm...
    ..bbmmmmm.....
    .bb...........
    bbb...........
    .bb...........`),
  fish: rows(`
    ........mmm.....
    ......mmmmmmm...
    m...mmmmmmmmmmm.
    mm.mmmmmmmmmoemm
    mmmmmmmmmmmmmmmm
    mm.mmfffffffmmm.
    m...mfffffffm...
    ......mmmm......`),
  root: rows(`
    ..........gg.g
    .........gg.gg
    ........ggggg.
    ......mmmggg..
    .....mmmmmg...
    ....mmmmmmm...
    ...mmmmmmmm...
    ..mmmmmmmm....
    .mmmmmmm......
    .mmmmm........
    mmm...........`),
  spud: rows(`
    .....mmmmm...
    ...mmmmmmmmm.
    ..mmmmmmmmmm.
    .mmmmmmmmmmmm
    mmmmmmmmmmmmm
    mmmmmmmmmmmm.
    mmmmmmmmmmm..
    .mmmmmmmmm...
    ..mmmmm......`),
  slice: rows(`
    rrrrrrrrrrrrrr
    grrrrrrrrrrrrg
    grrrrrrrrrrrrg
    .grrrrrrrrrrg.
    .ggrrrrrrrrgg.
    ..ggrrrrrrgg..
    ...gggggggg...
    .....gggg.....`),
  fruit: rows(`
    ......k......
    .......kgg...
    ..mmmm.kgg...
    .mmmmmmmmmmm.
    mmmmmmmmmmmmm
    mmmmmmmmmmmmm
    mmmmmmmmmmmmm
    mmmmmmmmmmmmm
    mmmmmmmmmmmmm
    .mmmmmmmmmmm.
    ..mmmmmmmmm..
    ...mmm.mmm...`),
  bread: rows(`
    .........mmmm.
    .......mmmmmmm
    .....mmmmmmmmm
    ....mmmmmmmmmm
    ..mmmmmmmmmmm.
    .mmmmmmmmmmm..
    mmmmmmmmmm....
    mmmmmmmm......
    .mmmmm........`),
  bag: rows(`
    .....ss.ss....
    ......sss.....
    ....bbbbbb....
    ...bbbbbbbb...
    ..bbbbbbbbbb..
    .bbbbbbbbbbbb.
    .bbbbbbbbbbbb.
    bbbbbbbbbbbbbb
    bbbbbbbbbbbbbb
    bbbbbbbbbbbbbb
    .bbbbbbbbbbbb.
    ..bbbbbbbbbb..`),
  hide: rows(`
    mm........mmm
    mmmm....mmmmm
    .mmmmmmmmmmm.
    ..mmmmmmmmm..
    ..mmmmmmmmm..
    .mmmmmmmmmm..
    .mmmmmmmmmmm.
    mmmmmmmmmmmmm
    mmm..mmm.mmmm
    mm....m....mm`),
  door: rows(`
    wwwwwwww
    wpp..ppw
    wpp..ppw
    wwwwwwww
    wpp..ppw
    wpp..ppw
    wwwwwwww
    wddddddw
    wddddddw
    wwwwwwkw
    wddddddw
    wddddddw
    wddddddw
    wwwwwwww`),
  sign: rows(`
    wwwwwwwwwwwwww
    wllllllllllllw
    wwwwwwwwwwwwww
    wlllllllllwwww
    wwwwwwwwwwwwww
    wllllllllllwww
    wwwwwwwwwwwwww
    ......ss......
    ......ss......
    ......ss......
    ......ss......
    ......ss......`),
  hanging: rows(`
    ssssssssssssss
    ..k........k..
    ..kk......kk..
    ..k........k..
    wwwwwwwwwwwwww
    wwwwwwwwwwwwww
    wllllllllllllw
    wwwwwwwwwwwwww
    wllllllllwwwww
    wwwwwwwwwwwwww
    wwwwwwwwwwwwww`),
  cushion: rows(`
    ..mmmmmmmmmm..
    .mmmmmmmmmmmm.
    mmmmmmmmmmmmmm
    mmmmmmddmmmmmm
    mmmmmmddmmmmmm
    mmmmmmmmmmmmmm
    .mmmmmmmmmmmm.
    ..mmmmmmmmmm..`),
  harness: rows(`
    ....llllllll....
    ..lllmmmmmmlll..
    .llmmmmmmmmmmll.
    .lmmmmmmmmmmmml.
    llmmmmmmmmmmmmll
    lkkmmmmmmmmmmkkl
    lkkllllllllllkkl
    l..ll......ll..l
    l...l......l...l
    ll..l......l..ll
    .llll......llll.`),
  saddle: rows(`
    ......llll....
    ...lllllllll..
    .llllllllllll.
    llllllllllllll
    lll.dllld.llll
    .l...dll...ll.
    .....ll.......
    .....ll.......
    ....kkkk......
    ....k..k......
    ....kkkk......`),
  candle: rows(`
    ...f...
    ...f...
    ...k...
    .cccc..
    .cccc..
    .ccccc.
    .cccc..
    .cccc..
    .cccc..
    .cccc..
    .cccc..`),
  lantern: rows(`
    ...kk...
    ..k..k..
    ...kk...
    ..mmmm..
    .mmmmmm.
    mgggggggm
    mgghhggm.
    mgghhggm.
    mggggggm.
    mggggggm.
    .mmmmmm..`),
  chain: rows(`
    .kk.
    k..k
    k..k
    .kk.
    .kk.
    .kk.
    k..k
    k..k
    .kk.
    .kk.
    .kk.
    k..k
    k..k
    .kk.`),
};

/** Marks on sherds, banner patterns and maps, seven by seven. */
const MARKS = {
  angler: ['.....#.', '....#.#', '...#..#', '..#...#', '.#...##', '#......', '.......'],
  archer: ['..##...', '.#.#..#', '#..####', '#..#..#', '.#.#...', '..##...', '.......'],
  arms_up: ['#.....#', '##.#.##', '.#####.', '...#...', '..###..', '..#.#..', '..#.#..'],
  blade: ['......#', '.....##', '....##.', '#..##..', '.###...', '.##....', '#..#...'],
  brewer: ['..###..', '...#...', '..#.#..', '.#...#.', '#######', '#######', '.#####.'],
  burn: ['...#...', '..##...', '..###..', '.#####.', '##.#.##', '##...##', '.#####.'],
  danger: ['.#...#.', '#######', '#.#.#.#', '#######', '.##.##.', '.#...#.', '..###..'],
  explorer: ['#######', '#..#..#', '#.###.#', '#..#..#', '#....##', '#..#..#', '#######'],
  flow: ['.####..', '#....#.', '#.##..#', '#.#.#.#', '#..##.#', '.#...#.', '..###..'],
  friend: ['.##.##.', '#..#..#', '#..#..#', '.#####.', '#.....#', '#.###.#', '.#####.'],
  guster: ['.###.##', '....##.', '####...', '...####', '.##....', '##.###.', '.......'],
  heart: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],
  heartbreak: ['.##.##.', '###.###', '##.####', '###.###', '.#.###.', '..#.#..', '...#...'],
  howl: ['#...#..', '##.##..', '#####..', '#.#.##.', '#####.#', '..####.', '..#..#.'],
  miner: ['.####..', '#...##.', '....##.', '...#..#', '..#...#', '.#....#', '#......'],
  mourner: ['..###..', '.#####.', '.#.#.#.', '.#####.', '..#.#..', '.#####.', '#######'],
  plenty: ['#.#.#.#', '.#####.', '..###..', '.#####.', '#######', '#######', '.#####.'],
  prize: ['..#.#..', '.#####.', '#######', '#.###.#', '#######', '.#####.', '..###..'],
  scrape: ['#..#..#', '#..#..#', '.#.#.#.', '.#.#.#.', '..###..', '...#...', '...#...'],
  sheaf: ['#..#..#', '.#.#.#.', '##.#.##', '.#.#.#.', '..###..', '...#...', '..###..'],
  shelter: ['...#...', '..###..', '.#####.', '#######', '.#...#.', '.#.#.#.', '.#.#.#.'],
  skull: ['.#####.', '#######', '#..#..#', '#..#..#', '###.###', '.#####.', '.#.#.#.'],
  snort: ['.#####.', '#.....#', '#.#.#.#', '#.....#', '.#...#.', '.##.##.', '..###..'],
};
export const BADGES = {
  creeper: ['.......', '##...##', '##...##', '.......', '#..#..#', '##.#.##', '.##.##.'],
  skull: MARKS.skull,
  flower: ['..#.#..', '.##.##.', '##.#.##', '..###..', '##.#.##', '.##.##.', '..#.#..'],
  mojang: ['.##.##.', '#..#..#', '#.###.#', '.#####.', '#.###.#', '#..#..#', '.##.##.'],
  globe: ['..###..', '.#.#.#.', '#..#..#', '#######', '#..#..#', '.#.#.#.', '..###..'],
  piglin: ['#.....#', '.#####.', '##.#.##', '#######', '#.###.#', '.#.#.#.', '#.###.#'],
  flow: MARKS.flow,
  guster: MARKS.guster,
  bordure_indented: ['#.#.#.#', '.......', '#.....#', '.......', '#.....#', '.......', '#.#.#.#'],
  field_masoned: ['#######', '...#...', '#######', '.#...#.', '#######', '...#...', '#######'],
};

const METALS = {
  wooden: '8a6a3a',
  stone: '8d8d8d',
  copper: 'c97456',
  iron: 'cfd0d2',
  golden: 'f0cf45',
  diamond: '4fdccb',
  netherite: '52474d',
};

export default function items(add, tile) {
  const put = (n, fn) => add(`item/${n}`, fn);
  const simple = (n, text, key, after) => put(n, () => icon(OUT[text] ?? text, key, { after }));

  // Tools and armor.
  for (const [n, m] of Object.entries(METALS)) {
    for (const tool of ['sword', 'pickaxe', 'axe', 'shovel', 'hoe', 'spear'])
      put(`${n}_${tool}`, () => icon(OUT[tool], { m, h: STICK, g: [mix(m, '3a2c1c', 0.45), 0] }, { by: 0.8 }));
    const a = n === 'wooden' || n === 'stone' ? null : n;
    if (!a) continue;
    const d = [mix(m, '000000', 0.25), 0];
    for (const part of ['helmet', 'chestplate', 'leggings', 'boots'])
      simple(`${a}_${part}`, part, { m: mix(m, '000000', 0.06), d });
    simple(`${a}_horse_armor`, 'horse', { m, d: ['7a4a2c', 0] });
    simple(`${a}_nautilus_armor`, 'nautilus', { m, d });
  }
  for (const part of ['helmet', 'chestplate', 'leggings', 'boots'])
    put(`chainmail_${part}`, () => {
      const t = icon(OUT[part], { m: '8f8f8f', d: ['555555', 0] });
      return t.each((x, y) => t.solid(x, y) && (x + y) % 2 && (y % 2 ? t.lift(x, y, -2.6) : t.lift(x, y, 0.8)));
    });
  // Leather is grey and takes its dye; the overlay is the part that doesn't.
  for (const part of ['helmet', 'chestplate', 'leggings', 'boots']) {
    const body = { m: '9c9c9c', d: ['7a7a7a', 0] };
    simple(`leather_${part}`, part, body);
    put(`leather_${part}_overlay`, () => icon(OUT[part], { d: ['4a2e1e', 0] }));
  }
  simple('leather_horse_armor', 'horse', { m: 'c2c2c2', d: ['a0a0a0', 0] });
  put('leather_horse_armor_overlay', () => icon(OUT.horse, { d: ['5a3218', 0] }));
  simple('turtle_helmet', 'helmet', { m: '3f9a48', d: ['2c6a38', 0] });
  simple('wolf_armor', 'horse', { m: 'a0686a', d: ['7a4a4c', 0] });
  simple('saddle', 'saddle', { l: '9c4c26', d: ['6a3018', 0], k: ['a9acb0', 0] });
  simple(
    'elytra',
    [
      '...ww....ww...',
      '..wwww..wwww..',
      '.wwwwww.wwwww.',
      '.wwwwwwwwwwww.',
      'wwwwww..wwwwww',
      'wwwwww..wwwwww',
      'wwwww....wwwww',
      'wwwww....wwwww',
      'wwww......wwww',
      'wwww......wwww',
      '.ww........ww.',
      '.w..........w.',
    ],
    { w: '74747e' },
  );
  for (const n of ['broken_elytra', 'elytra_broken'])
    simple(
      n,
      [
        '...ww....ww...',
        '..wwww..wwww..',
        '.wwwwww.ww.ww.',
        '.wwwwwwwwwwww.',
        'wwww.w..w.wwww',
        'www.ww..wwwww.',
        'wwwww....w.www',
        'ww.ww....wwww.',
        'wwww......w.ww',
        'w.ww......ww..',
        '.w.........w..',
      ],
      { w: '6a6a74' },
    );

  // Weapons and gadgets.
  simple(
    'bow',
    [
      '.......hhhs.',
      '.....hhh.s..',
      '....hh..s...',
      '...hh...s...',
      '..hh...s....',
      '..hh..s.....',
      '.hh..s......',
      '.hh.s.......',
      'hh.s........',
      'h.s.........',
      'hs..........',
      's...........',
    ],
    { h: '7a5a30', s: ['b9b9b9', 0] },
  );
  /** A crossbow with its string drawn back by some pixels, and a bolt of a color once it's loaded. */
  function crossbow(back, bolt) {
    const t = blank();
    for (let k = 0; k < 12; k++)
      t.dot(12 - k, 3 + k, '7a5230')
        .dot(13 - k, 3 + k, '7a5230')
        .dot(12 - k, 4 + k, '7a5230');
    t.rect(5, 12, 2, 2, '54381f');
    const bow = [
      [3, 2],
      [4, 1],
      [5, 1],
      [6, 1],
      [7, 1],
      [8, 1],
      [9, 2],
      [10, 2],
      [11, 3],
      [12, 4],
      [13, 5],
      [13, 6],
      [14, 7],
      [14, 8],
      [14, 9],
      [14, 10],
      [14, 11],
      [13, 12],
    ];
    for (const [x, y] of bow) t.dot(x, y, '8a8f96').dot(x - (x - y > 4 ? 0 : 1), y + (x - y > 4 ? 1 : 0), '8a8f96');
    relief(t, 0.6);
    const nock = [12 - back, 3 + back];
    for (const [x, y] of [bow[0], bow.at(-1)])
      for (let k = 0; k <= 12; k++)
        t.dot(Math.round(x + ((nock[0] - x) * k) / 12), Math.round(y + ((nock[1] - y) * k) / 12), 'd9d9d9', 0);
    if (bolt)
      for (let k = 0; k < 8; k++)
        t.dot(nock[0] + k, nock[1] - k, k > 5 ? bolt : 'a5793f', 0.5).dot(
          nock[0] + k + 1,
          nock[1] - k,
          k > 5 ? bolt : 'a5793f',
          -1,
        );
    return t;
  }
  put('crossbow_standby', () => crossbow(3.5));
  const ARROW = [
    '.........hhhh',
    '..........hhh',
    '.........shhh',
    '........s...h',
    '.......s.....',
    '......s......',
    '.....s.......',
    '....s........',
    'f..s.........',
    'ffs..........',
    'fff..........',
    '.fff.........',
  ];
  const arrow = (h, s, f) => icon(ARROW, { h: h && [h, 2], s: s && [s, 2], f: f && [f, 2] });
  put('arrow', () => arrow('a9a9a9', '8a6a3c', 'd5d5d5'));
  put('spectral_arrow', () => arrow('f3d34a', 'b9862c', 'e9d48a'));
  put('tipped_arrow_head', () => arrow('c9c9c9'));
  put('tipped_arrow_base', () => arrow(undefined, '8a6a3c', 'd5d5d5'));
  simple(
    'trident',
    [
      '......t..t.t',
      '.......t.ttt',
      '......t.ttt.',
      '.......ttt..',
      '......tttttt',
      '.....tt.tt..',
      '....tt..t...',
      '...tt.......',
      '..tt........',
      '.tt.........',
      'tt..........',
      't...........',
    ],
    { t: '7fa99c' },
  );
  simple(
    'mace',
    [
      '.......mmmmm.',
      '......mmmmmmm',
      '......mmmmmmm',
      '......mmwwmmm',
      '......mmmmmmm',
      '.......mmmmm.',
      '......hhmm...',
      '.....hh......',
      '....hh.......',
      '...hh........',
      '..hh.........',
      'hhh..........',
      'hh...........',
    ],
    { m: '666d7c', w: ['c9d4ee', 1], h: '74808e' },
  );
  const rod = (bait) =>
    [
      '...........hh',
      '..........hhs',
      '.........hh.s',
      '........hh..s',
      '.......hh...s',
      '......hh....s',
      '.....hh.....s',
      '....hh......s',
      '...hh......bb',
      '..hh......bbb',
      '.hh.......bb.',
      'hh...........',
    ].map((r) => (bait ? r : r.replaceAll('b', '.')));
  simple('fishing_rod', rod(false), { h: '7a5a30', s: ['cfcfcf', 1] });
  simple('carrot_on_a_stick', rod(true), { h: '7a5a30', s: ['cfcfcf', 1], b: ['ef8a24', 2] });
  simple('warped_fungus_on_a_stick', rod(true), { h: '7a5a30', s: ['cfcfcf', 1], b: ['2b9c90', 2] });
  simple(
    'shears',
    [
      '.........mm',
      '........mm.',
      '........mm.',
      '.mmm...mm..',
      'mmmmm.mm...',
      '....mmmm...',
      '.....kk....',
      '....rr.m...',
      '..rrrr.rr..',
      '..r..r.rrr.',
      '..rrr..r.r.',
      '.......rrr.',
    ],
    { m: 'cfd0d2', k: ['6a6a6e', 0], r: '8f4a3c' },
  );
  simple(
    'flint_and_steel',
    [
      '.mmmmm......',
      'mmm.mmm.....',
      'mm...mm.....',
      'mm..........',
      'mmm.........',
      '.mmm..fffff.',
      '......ffffff',
      '.....fffffff',
      '.....ffffff.',
      '......ffff..',
    ],
    { m: '8f9398', f: '4a4a4c' },
  );
  simple(
    'brush',
    [
      '..........ww.',
      '.........www.',
      '........www..',
      '.......www...',
      '......www....',
      '....cccw.....',
      '...ccccc.....',
      '..bbbcc......',
      '.bbbbb.......',
      'bbbbb........',
      'bbb..........',
    ],
    { w: '8a6238', c: 'c97456', b: 'd9c9b0' },
  );
  simple(
    'spyglass',
    [
      '.........ggg',
      '........ccgg',
      '.......cccc.',
      '......cccc..',
      '.....kccc...',
      '....ckkc....',
      '...cccc.....',
      '..cccc......',
      '.cccc.......',
      '.ccc........',
      'bbc.........',
      'bb..........',
    ],
    { c: 'c08a5a', g: ['b7d4dc', 1], k: ['7a5434', 0], b: '8f6238' },
  );
  simple(
    'lead',
    [
      '......rrrr.',
      '.....rr..rr',
      '.....r....r',
      '.....rr..rr',
      '...rrrrrrr.',
      '..rr.......',
      '.rr........',
      '.r.rr......',
      '.rrr.r.....',
      '.....rr....',
      '......rr...',
    ],
    { r: '9c6038' },
  );
  simple(
    'name_tag',
    [
      '.........ss.',
      '........s..s',
      '...ttttt.s..',
      '..tttttttss.',
      '.tttttttkt..',
      'ttllltttttt.',
      'tttttttttt..',
      '.tlllltttt..',
      '.tttttttt...',
      '..tttttt....',
    ],
    { t: 'd2c6a4', l: ['8a7a5a', 0], k: ['5a4a30', 0], s: ['8f8f8f', 1] },
  );
  // Their hands go around in 64 and 32 steps: a clock starts at noon, a compass points up at its 16th.
  const two = (n) => String(n).padStart(2, '0');
  for (let k = 0; k < 64; k++) put(`clock_${two(k)}`, () => dial('e3bd4c', ['f0e2b0', '4f6fae'], '2c2420', k / 64));
  for (let k = 0; k < 32; k++) {
    put(`compass_${two(k)}`, () => dial('8d8d8d', ['3a3a3e', '3a3a3e'], 'd8382c', (k - 16) / 32));
    put(`recovery_compass_${two(k)}`, () => dial('2c5a62', ['0f2a34', '0f2a34'], '5ff0e4', (k - 16) / 32));
  }
  function dial(rim, face, hand, turn) {
    const t = relief(round(rim, { rx: 7 }), 0.8);
    t.each(
      (x, y) =>
        Math.hypot(x - 7.5, y - 7.5) < 5 &&
        t.dot(x, y, face[y < 8 ? 0 : 1], Math.hypot(x - 7.5, y - 7.5) > 4.2 ? -1.6 : 0),
    );
    const [dx, dy] = [Math.sin(turn * 2 * Math.PI), -Math.cos(turn * 2 * Math.PI)];
    const at = (d) => [Math.round(7.5 + dx * d), Math.round(7.5 + dy * d)];
    for (let d = 0; d < 4; d += 0.5) t.dot(...at(-d * 0.6), mix(hand, 'ffffff', 0.4), 0);
    for (let d = 0; d < 4; d += 0.5) t.dot(...at(d), hand, 0.6);
    return t;
  }
  simple(
    'goat_horn',
    [
      '.....hhhhh..',
      '...hhhhhhhh.',
      '..hhhh..hhhh',
      '.hhhh....hhh',
      '.hhh......hh',
      'hhhh.....hhh',
      'hhhh....hhh.',
      '.kkk........',
      '..kk........',
    ],
    { h: '5c5a57', k: ['2c2a28', 0] },
  );
  for (const [n, k] of [
    ['trial_key', { m: 'a06a52', g: ['e8923a', 1] }],
    ['ominous_trial_key', { m: '566a62', g: ['3fb8d8', 1] }],
  ])
    simple(
      n,
      [
        '..mmmmm....',
        '.mmmmmmm...',
        'mmm...mmm..',
        'mm.ggg.mm..',
        'mmm.g.mmm..',
        '.mmmmmmm...',
        '..mmmmm....',
        '....mmm....',
        '....mmm....',
        '....mmmmm..',
        '....mmmmm..',
        '....mmm....',
        '....mmmm...',
      ],
      k,
    );
  simple(
    'totem_of_undying',
    [
      '...yyyyyy...',
      '..yyyyyyyy..',
      '..ygyyyygy..',
      '..yyyyyyyy..',
      '...yyggyy...',
      'yyyyyyyyyyyy',
      'yyyyyyyyyyyy',
      '.y.yyyyyy.y.',
      '...yygyyy...',
      '...yyyyyy...',
      '....yyyy....',
      '....y..y....',
    ],
    { y: 'd9b45e', g: ['3f8a5a', 0.5] },
  );
  // Held: longer, or drawn back. A crossbow keeps its looks and shows what's loaded.
  for (const n of Object.keys(METALS))
    put(`${n}_spear_in_hand`, () => {
      const small = tile(`item/${n}_spear`);
      const t = blank(32);
      return t.each(
        (x, y) =>
          small.solid(x >> 1, y >> 1) &&
          t.dot(x, y, small.inks[small.ink[small.i(x >> 1, y >> 1)]], small.tone[small.i(x >> 1, y >> 1)]),
      );
    });
  put('spyglass_model', () =>
    blank()
      .rect(0, 0, 2, 16, 'c08a5a')
      .lift(1, 2, -1.4, 1, 14)
      .rect(0, 0, 2, 2, 'b7d4dc')
      .rect(0, 7, 2, 1, '7a5434')
      .rect(0, 12, 2, 1, '7a5434'),
  );
  put('fishing_rod_cast', () =>
    icon(
      rod(false).map((r) => r.replaceAll('s', '.')),
      { h: '7a5a30' },
    ),
  );
  put('wolf_armor_overlay', () => icon(OUT.horse, { d: ['b9b9b9', 0] }));
  for (let k = 0; k < 3; k++) {
    put(`bow_pulling_${k}`, () => tile('item/bow').paste(tile('item/arrow'), k - 2, 2 - k));
    put(`crossbow_pulling_${k}`, () => crossbow(5 + k * 1.5));
  }
  put('crossbow_arrow', () => crossbow(8, 'd8d8d8'));
  put('crossbow_firework', () => crossbow(8, 'c83a30'));
  // An open bundle is drawn in two layers, with what's chosen from it between them.
  for (const n of ['bundle', ...Object.keys(DYES).map((d) => `${d}_bundle`)]) {
    put(`${n}_open_back`, () => tile(`item/${n}`).clear(0, 9, 16, 7));
    put(`${n}_open_front`, () => tile(`item/${n}`).clear(0, 0, 16, 9));
  }
  simple('bundle', 'bag', { b: '92552f', s: ['d9c9a8', 1] });
  simple('bundle_filled', 'bag', { b: '92552f', s: ['f0e2c0', 1] });

  // Metals, stones, dusts.
  for (const [n, c] of Object.entries({
    iron_ingot: 'cfcfd1',
    gold_ingot: 'f0c648',
    copper_ingot: 'cc7050',
    netherite_ingot: '51484b',
    brick: 'a0543e',
    nether_brick: '4e2a30',
    resin_brick: 'e06c1e',
  }))
    simple(n, 'ingot', { t: [c, 1.4], m: [c, -1.6], e: [c, -0.2] });
  for (const [n, c] of Object.entries({ iron_nugget: 'b5bac0', gold_nugget: 'e8c150', copper_nugget: 'cc7050' }))
    simple(n, 'nugget', { m: c });
  const lumps = {
    raw_iron: ['b89c84', 'd9c0a8'],
    raw_gold: ['e6b03c', 'fce07a'],
    raw_copper: ['a06a48', '4f9a80'],
    coal: ['2e2c30', '4c4a50'],
    charcoal: ['332c22', '54483a'],
    clay_ball: ['8a90a2', 'a6acbc'],
    netherite_scrap: ['62402f', '8f6a50'],
    resin_clump: ['d86a1c', 'f6a04a'],
    flint: ['454446', '6a696c'],
    honeycomb: ['f0a42c', 'b8701c'],
    sugar: ['e6e6ee', 'ffffff'],
  };
  for (const [n, [c, d]] of Object.entries(lumps))
    if (n !== 'sugar')
      put(n, (r) =>
        icon(
          OUT.lump,
          { m: c },
          {
            after: (t) => {
              for (let k = 0; k < 6; k++) {
                const [x, y] = [r.int(4, 11), r.int(5, 10)];
                t.dot(x, y, d, 0.6).dot(x + 1, y, d, -0.8);
              }
            },
          },
        ),
      );
  simple('diamond', 'gem', { m: '5fdccf' }, (t) => facet(t));
  simple(
    'emerald',
    [
      '....mmmm....',
      '..mmmmmmmm..',
      '.mmmmmmmmmm.',
      '.mmmmmmmmmm.',
      'mmmmmmmmmmmm',
      'mmmmmmmmmmmm',
      'mmmmmmmmmmmm',
      '.mmmmmmmmmm.',
      '.mmmmmmmmmm.',
      '..mmmmmmmm..',
      '....mmmm....',
    ],
    { m: '34c65e' },
    (t) => facet(t),
  );
  function facet(t) {
    for (let k = 0; k < 5; k++) if (t.solid(5 + k, 9 - k)) t.lift(5 + k, 9 - k, 2).lift(6 + k, 10 - k, -1);
    return t;
  }
  simple('lapis_lazuli', 'lump', { m: '3361c0' }, (t) =>
    t.dot(6, 6, 'd9b04a', 0.5).dot(9, 9, 'd9b04a', 0.5).dot(8, 5, '6a94e8', 0.5),
  );
  simple(
    'quartz',
    [
      '......mm...',
      '.....mmmm..',
      '..mm.mmmm..',
      '.mmm.mmmmm.',
      '.mmmmmmmmm.',
      'mmmmmmmmmm.',
      'mmmmmmmmmmm',
      '.mmmmmmmmm.',
      '.mmmmmmmm..',
      '..mmmmmm...',
      '...mmm.....',
    ],
    { m: 'd9ccc0' },
  );
  for (const [n, c] of Object.entries({ amethyst_shard: 'a984dc', echo_shard: '0f4450', prismarine_shard: '78b6a2' }))
    simple(n, 'shard', { m: c });
  simple(
    'prismarine_crystals',
    [
      '....m.......',
      '...mmm..mm..',
      '...mmm.mmmm.',
      '.mm.m..mmmm.',
      'mmmm...mmm..',
      'mmmm.m..m...',
      '.mm.mmm.....',
      '....mmmm.mm.',
      '.mm..mm.mmmm',
      'mmmm....mmmm',
      '.mm......mm.',
    ],
    { m: 'a6cfc2' },
  );
  const dust =
    (c, d = mix(c, 'ffffff', 0.4)) =>
    (r) =>
      icon(
        OUT.pile,
        { m: c },
        {
          by: 0.7,
          after: (t) => {
            for (let k = 0; k < 9; k++) {
              const [x, y] = [r.int(3, 12), r.int(6, 10)];
              if (t.solid(x, y)) t.dot(x, y, d, 0);
            }
            for (const [x, y] of [
              [2, 9],
              [13, 8],
              [4, 4],
              [12, 5],
            ])
              t.dot(x, y, c, -0.6);
          },
        },
      );
  for (const [n, c] of Object.entries({
    redstone: '8f0c04',
    glowstone_dust: 'd9a050',
    gunpowder: '6a6a6a',
    sugar: 'e2e2ea',
    bone_meal: 'c8c8d4',
    blaze_powder: 'e08c1c',
  }))
    put(n, dust(c));
  for (const [dye, [cloth]] of Object.entries(DYES)) {
    const wool = COVERS[dye] ?? cloth;
    simple(`${dye}_dye`, 'dish', { m: wool, l: [mix(wool, 'ffffff', 0.3), 0], b: '9a7a5c' });
    put(`${dye}_bundle`, () => icon(OUT.bag, { b: wool, s: ['d9c9a8', 1] }));
    put(`${dye}_candle`, () => icon(OUT.candle, { c: wool, k: ['3a322c', 0], f: ['3a322c', 1] }));
    put(`${dye}_cushion`, () => icon(OUT.cushion, { m: wool, d: [mix(wool, '000000', 0.2), 0] }));
    put(`${dye}_harness`, () => icon(OUT.harness, { m: [wool, 0], l: '7a5038', k: ['8fb8c8', 1] }));
  }
  simple('candle', 'candle', { c: 'e8cc96', k: ['3a322c', 0], f: ['3a322c', 1] });
  for (const [n, c] of Object.entries({ stick: '7a5a2c', blaze_rod: 'e8a42c', breeze_rod: '8f9cd6' }))
    simple(n, 'rod', { m: [c, 0.6] });
  simple(
    'bone',
    [
      '..........mm.',
      '..........mmm',
      '.........mmmm',
      '........mmmm.',
      '.......mmm...',
      '......mmm....',
      '.....mmm.....',
      '....mmm......',
      '.mmmmm.......',
      'mmmmm........',
      '.mmm.........',
      '..mm.........',
    ],
    { m: 'ebe8d4' },
  );

  // Round things, eggs, buckets, bottles.
  const ball = (c, after) => () => {
    const t = relief(round(c));
    return after ? (after(t) ?? t) : t;
  };
  const spots = (c, list) => (t) => {
    for (const [x, y] of list) t.dot(x, y, c, 0.6).dot(x + 1, y, c, -0.4);
  };
  put('slime_ball', ball('7ac46e'));
  put('snowball', ball('eaf6f6'));
  put(
    'ender_pearl',
    ball(
      '1c7a6a',
      spots('8fe0cc', [
        [5, 5],
        [9, 8],
      ]),
    ),
  );
  put(
    'ender_eye',
    ball('2f8a70', (t) => t.art(['.yyyy.', 'yykkyy', 'yykkyy', '.yyyy.'], { y: ['b8d878', 0], k: '14241c' }, 5, 6)),
  );
  put(
    'magma_cream',
    ball(
      'c88c2c',
      spots('6ea848', [
        [4, 5],
        [9, 4],
        [6, 9],
        [10, 9],
      ]),
    ),
  );
  put(
    'fire_charge',
    ball(
      '4a3a30',
      spots('f0902c', [
        [4, 6],
        [8, 4],
        [7, 9],
        [10, 7],
        [5, 10],
      ]),
    ),
  );
  put(
    'wind_charge',
    ball('d4daee', (t) =>
      t.each(
        (x, y) =>
          Math.abs(Math.hypot(x - 7.5, y - 7.5) - 3 - Math.atan2(y - 7.5, x - 7.5) * 0.5) < 0.5 && t.lift(x, y, -2.4),
      ),
    ),
  );
  put(
    'heart_of_the_sea',
    ball(
      '1f80a0',
      spots('a8ecf4', [
        [6, 6],
        [8, 8],
        [6, 9],
      ]),
    ),
  );
  put('firework_star', ball('6a6a6a'));
  put('firework_star_overlay', () => {
    const t = blank();
    for (const [x, y] of [
      [5, 5],
      [9, 4],
      [7, 7],
      [4, 9],
      [10, 8],
      [7, 11],
    ])
      t.dot(x, y, 'dcdcdc', 1)
        .dot(x + 1, y, 'dcdcdc', -1)
        .dot(x, y + 1, 'dcdcdc', -1);
    return t;
  });
  const egg = (c, o = {}) => relief(round(c, { rx: 5, ry: 6.4, cy: 8, egg: 0.16, ...o }));
  for (const [n, c] of Object.entries({ egg: 'd6c898', brown_egg: 'c07458', blue_egg: 'a8ccb6' })) put(n, () => egg(c));
  put('turtle_egg', () => spotted(egg('d6dab0'), '7fa868'));
  put('sniffer_egg', () => spotted(egg('7a4436', { rx: 6 }), '4f7a4c'));
  function spotted(t, c) {
    for (const [x, y] of [
      [5, 5],
      [9, 6],
      [6, 9],
      [10, 10],
      [7, 12],
      [4, 10],
    ])
      if (t.solid(x, y))
        t.dot(x, y, c, 0.5)
          .dot(x + 1, y, c, -0.5)
          .dot(x, y + 1, c, -1);
    return t;
  }
  // Spawn eggs: the animal's color, with its second color as a band, a belly, freckles or a pair of eyes.
  const MOBS = {
    allay: '58cdf4 c8f4ff eyes',
    armadillo: 'a0686a 6a4444 bands',
    axolotl: 'f48ac4 b83a78 eyes',
    bat: '3a2c2c 14100f ears',
    bee: 'f0c24a 43301c bands',
    blaze: 'f0a42c fff08a spots',
    bogged: '8f8462 3f5a30 spots',
    breeze: 'a8b0e0 5a5c9a bands',
    camel_husk: '544838 2c241c spots',
    camel: 'e8b458 b87a30 belly',
    cat: '8f8d90 55504f ears',
    cave_spider: '153a36 b02020 eyes',
    chicken: 'e4d8d0 d43a2c beak',
    cod: 'a09080 e0cfa8 belly',
    copper_golem: 'c46a4c 5a9a80 eyes',
    cow: '5f5248 d4d0cc spots',
    creaking: '7f766f f08a2c eyes',
    creeper: '4cb84a 163a18 face',
    dolphin: '8fa4cc e4ecf4 belly',
    donkey: '7a6a5c 4a3c32 ears',
    drowned: '5f9a5c 3ad0c8 eyes',
    elder_guardian: 'b0b4b0 8a7aa0 spots',
    ender_dragon: '241f26 c040e8 eyes',
    enderman: '2a1c2c d060f0 eyes',
    endermite: '6a2a86 2c1038 bands',
    evoker: '7f7f78 3a3c40 bands',
    fox: 'e08a4c f4ece4 belly',
    frog: 'c87a48 e8c088 belly',
    ghast: 'ece6e6 b03a34 eyes',
    glow_squid: '2fa4a8 b8f4e0 spots',
    goat: 'd8ccbc 8f8272 ears',
    guardian: '6f8a7c e8824a spots',
    happy_ghast: 'f2eded 6aa0c8 eyes',
    hoglin: 'c88a68 5a6a60 bands',
    horse: 'a4703a 4a2c14 bands',
    husk: '9a8660 4f4430 eyes',
    iron_golem: 'd8ccb0 7a9a5c spots',
    llama: 'ecd4a8 a8825a spots',
    magma_cube: '5a1e0a f8b83a eyes',
    mooshroom: 'a03030 d0ccc8 spots',
    mule: '5a3826 2c1a12 ears',
    nautilus: 'b88078 f0d4b8 bands',
    ocelot: 'ecc078 5a4020 spots',
    panda: 'e4e4e4 26262a bands',
    parched: 'a89a78 5a4c34 eyes',
    parrot: 'b8343a e0a83a beak',
    phantom: '5c6a94 8ae060 eyes',
    pig: 'f09a98 c45c60 snout',
    piglin_brute: 'd8925c 2c2a2c bands',
    piglin: 'e0985c f0d048 eyes',
    pillager: '7f8484 4a2c2c bands',
    polar_bear: 'f0eeea b8b4ae belly',
    pufferfish: 'd8b45a 4a7a9a spots',
    rabbit: 'b08460 7a5438 ears',
    ravager: '6f7874 3a3a3c bands',
    salmon: 'a85048 5a6a50 belly',
    sheep: 'e8e0d8 d09a90 belly',
    shulker: '9a6f98 e8e0a0 eyes',
    silverfish: '7f8484 40484c bands',
    skeleton_horse: 'd0d0cc 6a6a68 bands',
    skeleton: 'cacaca 4a4a4a eyes',
    slime: '74c45c 3f7a38 eyes',
    sniffer: '8a3a2c 4f7a4c bands',
    snow_golem: 'e0e0d4 d87c1c belly',
    spider: '3f352c c0241c eyes',
    squid: '4f6a8a 8aa0b4 belly',
    stray: '7f9a9c c8d8d8 eyes',
    strider: 'a0484a d8c4c0 spots',
    sulfur_cube: 'e4d89c b09a3c eyes',
    tadpole: '5a4a40 241c18 belly',
    trader_llama: 'e4c48c 3a6a94 bands',
    tropical_fish: 'd0745a f0e4dc bands',
    turtle: '58a85c e0dcb0 spots',
    vex: '8ca8c0 5a6c80 eyes',
    villager: 'a0685c 5a3a2c bands',
    vindicator: '6f7878 3a5054 bands',
    wandering_trader: '4a5a86 a8783a bands',
    warden: '123a44 3ad8dc spots',
    witch: '4a2c5c 5aa04c bands',
    wither_skeleton: '2c2c2c 6a6a68 eyes',
    wither: '2a2a2a c8d4dc eyes',
    wolf: 'd4ccc6 b0843c belly',
    zoglin: 'd48c84 e8e0dc spots',
    zombie_horse: '3f5a34 8a2c2c spots',
    zombie_nautilus: '7a9474 4a5a44 bands',
    zombie: '4f9a6c 1c3a5c eyes',
    zombie_villager: '5f7a3c 6a4a38 bands',
    zombified_piglin: 'd89088 6f9a5c spots',
  };
  const FACES = {
    eyes: ['.......', '##...##', '##...##'],
    ears: ['##...##', '##...##', '.......', '.#...#.'],
    beak: ['#.....#', '#.....#', '..###..', '...#...'],
    snout: ['#.....#', '.......', '..###..', '..#.#..', '..###..'],
    face: ['##...##', '##...##', '.......', '#..#..#', '.##.##.'],
    belly: ['.......', '.......', '..###..', '.#####.', '.#####.', '.#####.', '..###..'],
    bands: ['#######', '.......', '.......', '#######', '#######', '.......', '#######'],
    spots: ['##...#.', '##.....', '....##.', '.#..##.', '.#.....', '....#..', '.##...#'],
  };
  for (const [n, spec] of Object.entries(MOBS)) {
    const [c, d, look] = spec.split(' ');
    put(`${n}_spawn_egg`, () => {
      const t = egg(c, { rx: 5.6, ry: 6.8 });
      for (const [y, row] of FACES[look].entries())
        for (const [x, ch] of [...row].entries())
          if (ch === '#' && t.solid(4 + x, 5 + y)) t.dot(4 + x, 5 + y, d, t.tone[t.i(4 + x, 5 + y)] * 0.6);
      return t;
    });
  }
  put('spawn_egg', () => egg('c4c4c4', { rx: 5.6, ry: 6.8 }));
  put('spawn_egg_overlay', () => {
    const t = egg('dcdcdc', { rx: 5.6, ry: 6.8 });
    return t.each((x, y) => !((x * 3 + y * 5) % 11 < 2 && x > 3 && x < 12 && y > 3 && y < 13) && t.clear(x, y));
  });
  const buckets = {
    bucket: '3f4248',
    water_bucket: '3f74e0',
    lava_bucket: 'e8781c',
    milk_bucket: 'f4f6f6',
    powder_snow_bucket: 'eef8fa',
    cod_bucket: '3f74e0',
    salmon_bucket: '3f74e0',
    pufferfish_bucket: '3f74e0',
    tropical_fish_bucket: '3f74e0',
    axolotl_bucket: '3f74e0',
    tadpole_bucket: '3f74e0',
    sulfur_cube_bucket: '3f74e0',
  };
  const swimmer = {
    cod: 'b89a70',
    salmon: 'b0524a',
    pufferfish: 'e8b83a',
    tropical_fish: 'f07a2c',
    axolotl: 'f48ac4',
    tadpole: '5a4a40',
    sulfur_cube: 'e4d89c',
  };
  for (const [n, c] of Object.entries(buckets))
    simple(n, 'bucket', { m: 'a8a9ac', l: [c, n === 'bucket' ? -0.5 : 0.6] }, (t) => {
      const s = swimmer[n.replace('_bucket', '')];
      return s
        ? shape(t, ['..####..', '.######.', '########'], { '#': s }, 4, 1).dot(6, 2, '241c18').dot(9, 2, '241c18')
        : t;
    });
  const bottle =
    (form, juice, cork = '8a6a44') =>
    () => {
      const t = blank();
      const [x0, y0] = [1, form === 'bottle' ? 2 : 3];
      if (juice) t.art(OUT.juice, { w: [juice, 0] }, x0, form === 'bottle' ? y0 : 1);
      t.art(OUT[form], { g: ['aebfd6', 0], k: [cork, 0], c: [cork, -1.6] }, x0, y0);
      t.each((x, y) => x > 1 && t.solid(x, y) && !t.solid(x - 1, y) && t.lift(x, y, 1.2));
      return t.each((x, y) => t.solid(x, y) && !t.solid(x + 1, y) && t.lift(x, y, -2));
    };
  put('glass_bottle', bottle('bottle'));
  put('potion', bottle('bottle'));
  put('splash_potion', bottle('splash', null, '6a6470'));
  put('lingering_potion', bottle('linger', null, 'd0b4d8'));
  put('potion_overlay', () => {
    const t = blank().art(OUT.juice, { w: ['a8a8a8', 0] }, 1, 2);
    return t.each((x, y, i) => {
      if (t.solid(x, y) && !t.solid(x, y - 1)) t.tone[i] = 2.4;
    });
  });
  put('honey_bottle', bottle('bottle', 'e89c24'));
  put('experience_bottle', bottle('splash', 'b8e04a'));
  put('dragon_breath', bottle('bottle', 'd890e0'));
  put('ominous_bottle', bottle('bottle', '3a4a54'));

  // Paper goods.
  simple('paper', 'paper', { p: 'ecece8' });
  const lines = (t, c = '8a7a5a') => {
    for (const y of [5, 7, 9]) for (let x = 5; x < 11 - (y % 3); x++) t.dot(x, y, c, 0);
    return t;
  };
  for (const [n, mark] of Object.entries(BADGES))
    simple(`${n}_banner_pattern`, 'paper', { p: 'd6ccb8' }, (t) => t.art(mark, { '#': ['6a5c48', 0] }, 4, 4));
  simple('map', 'map', { p: 'e6d6b2' });
  simple('filled_map', 'map', { p: 'e6d6b2' }, (t) => land(t, '7a9a5c', '5a86b0', 7));
  put('filled_map_markings', () => blank());
  function land(t, a, b, seed) {
    for (let y = 3; y < 13; y++)
      for (let x = 3; x < 13; x++) {
        const v = Math.sin(x * 0.7 + seed) + Math.cos(y * 0.8 + seed * 2) + Math.sin((x + y) * 0.5 + seed);
        if (b || v > 0.2) t.dot(x, y, v > 0.2 ? a : b, v > 1 ? 1 : 0);
      }
    return t;
  }
  const places = {
    abandoned_camp: ['a08a5c', 'tent'],
    buried_ancient_city: ['2c5a60', 'arch'],
    buried_mineshaft: ['7a5c38', 'arch'],
    buried_treasure: ['c8382c', 'cross'],
    buried_trial_chambers: ['a0603c', 'door'],
    desert_pyramid: ['c8a868', 'tri'],
    desert_village: ['c8a868', 'house'],
    jungle_pyramid: ['5c7a3c', 'tri'],
    ocean_monument: ['4f8f88', 'tower'],
    plains_village: ['7a9a4c', 'house'],
    savanna_village: ['b0803c', 'house'],
    snowy_village: ['8fb0c8', 'house'],
    swamp_hut: ['5a6a3c', 'house'],
    taiga_village: ['3f6a4c', 'house'],
    warm_ocean_ruins: ['4fa0b0', 'door'],
    woodland_mansion: ['5a4434', 'tower'],
  };
  const SITES = {
    tent: ['...#...', '..###..', '.##.##.', '##...##'],
    arch: ['.#####.', '#.....#', '#..#..#', '#..#..#'],
    cross: ['#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
    door: ['.###.', '#####', '##.##', '##.##', '##.##'],
    tri: ['...#...', '..###..', '.#####.', '#######'],
    house: ['...#...', '..###..', '.#####.', '.#.###.', '.#.###.'],
    tower: ['#.#.#', '#####', '.###.', '.#.#.', '.###.', '#####'],
  };
  for (const [n, [c, site]] of Object.entries(places))
    simple(`${n}_map`, 'map', { p: 'c9b792' }, (t) =>
      land(t, 'b3a27c', null, n.length).art(SITES[site], { '#': [mix(c, '000000', 0.1), 0] }, 5, 5),
    );
  const books = {
    book: ['7a4a2a', null],
    enchanted_book: ['7c4434', 'd8b0f0'],
    written_book: ['8a3a30', null],
    writable_book: ['8a5a3c', null],
    knowledge_book: ['4f9a50', null],
  };
  for (const [n, [c, gleam]] of Object.entries(books))
    simple(n, 'book', { c, p: ['e8e0c8', 0.6] }, (t) => {
      if (gleam)
        for (const [x, y] of [
          [6, 5],
          [9, 4],
          [8, 7],
          [11, 6],
        ])
          t.dot(x, y, gleam, 1);
      if (n === 'writable_book') for (let k = 0; k < 6; k++) t.dot(8 + k, 7 - k, 'f0f0ec', k % 2 ? -1 : 0.6);
      if (n === 'written_book' || n === 'knowledge_book') lines(t, mix(c, 'ffffff', 0.5));
    });
  for (const [n, mark] of Object.entries(MARKS))
    simple(`${n}_pottery_sherd`, 'sherd', { m: '8a4e3e' }, (t) => t.art(mark, { '#': ['4a241c', 0] }, 4, 4));
  const trims = {
    bolt: 'bd7c60',
    coast: '74808a',
    dune: 'd4d6a6',
    eye: 'd8e0a8',
    flow: '8aa0d4',
    host: '6a5a4e',
    raiser: '6c5e52',
    rib: '403844',
    sentry: '647270',
    shaper: '6a5c4e',
    silence: '3f5a60',
    snout: '4a505a',
    spire: 'b08cc0',
    tide: '6cc6b8',
    vex: '627878',
    ward: '526c72',
    wayfinder: '6c6258',
    wild: '788e80',
    netherite_upgrade: '74494a',
  };
  for (const [k, [n, c]] of Object.entries(trims).entries())
    simple(
      n === 'netherite_upgrade' ? `${n}_smithing_template` : `${n}_armor_trim_smithing_template`,
      'template',
      { m: c },
      (t) => {
        const mark = Object.values(MARKS)[(k * 5 + 3) % 23].map(
          (row) => row.slice(0, 4) + [...row.slice(0, 3)].reverse().join(''),
        );
        return t.art(mark, { '#': [mix(c, '000000', 0.3), 0] }, 4, 4);
      },
    );
  const discs = {
    11: '5a5a5a',
    13: 'd8c84a',
    5: '3f9aa8',
    blocks: 'c85040',
    bounce: 'e0b868',
    cat: '5ac83a',
    chirp: 'a82c24',
    creator: '8ff0b0',
    creator_music_box: 'f0a060',
    far: '8ce04a',
    lava_chicken: 'e07a74',
    mall: '8a6ad8',
    mellohi: 'c070d8',
    otherside: '3f7ad0',
    pigstep: 'e06040',
    precipice: 'b8d090',
    relic: 'e0a48a',
    stal: '4a4a4a',
    strad: 'e8e8e8',
    tears: 'f4f8fa',
    wait: '6aa8d8',
    ward: '3f9a70',
  };
  for (const [n, c] of Object.entries(discs))
    put(`music_disc_${n}`, () => {
      const t = relief(
        round(
          ['creator_music_box', 'tears', 'bounce', 'precipice', 'creator'].includes(n)
            ? mix('2c2c2e', c, 0.5)
            : '3c3c3e',
          { rx: 6.6, ry: 5.6 },
        ),
        0.7,
      );
      t.each((x, y) => {
        const d = Math.hypot((x - 7.5) / 1.15, y - 7.5);
        if (d < 2.6) t.dot(x, y, c, d < 0.9 ? -4 : x + y < 15 ? 0.8 : -0.8);
        else if (d < 4.6 && Math.floor(d) % 2 && t.solid(x, y)) t.lift(x, y, 0.9);
      });
      return t;
    });
  simple('disc_fragment_5', ['..mmmm.', '.mmmmmm', 'mmmmmm.', 'mmccm..', '.mccmm.', '..mmm..'], {
    m: '2c3a40',
    c: ['3f9aa8', 0],
  });

  // Food.
  simple('apple', 'fruit', { m: 'd62c2c', k: ['5a3a1c', 1], g: ['5a9a34', 0] });
  simple('golden_apple', 'fruit', { m: 'f0c23a', k: ['5a3a1c', 1], g: ['9ab03c', 0] });
  simple('bread', 'bread', { m: 'b98a38' }, (t) => {
    for (const [x, y] of [
      [5, 9],
      [8, 7],
      [11, 5],
    ])
      t.lift(x, y, -1.6, 2, 1).lift(x, y - 1, 1);
  });
  const cookie = ball(
    'c98248',
    spots('5a3018', [
      [5, 5],
      [9, 6],
      [6, 9],
      [10, 10],
    ]),
  );
  put('cookie', cookie);
  for (const [n, c, f] of [
    ['beef', 'cc4a42', 'f0c8b8'],
    ['cooked_beef', '74472f', '94633f'],
    ['porkchop', 'ee8f8c', 'f8d4cc'],
    ['cooked_porkchop', 'c9a06a', 'e8cfa0'],
  ])
    simple(n, 'meat', { m: c, f: [f, 0.6] });
  for (const [n, c] of [
    ['chicken', 'ecc0b0'],
    ['cooked_chicken', 'cc8650'],
    ['rabbit', 'ecbcac'],
    ['cooked_rabbit', 'c4885c'],
  ])
    simple(n, 'bird', { m: c, b: ['f0e8d8', 1] });
  for (const [n, c] of [
    ['mutton', 'cc5048'],
    ['cooked_mutton', '8f5840'],
  ])
    simple(n, 'chop', { m: c, b: ['ece4d4', 1] });
  for (const [n, c, f] of [
    ['cod', 'b8945e', 'dcc898'],
    ['cooked_cod', 'cdb48c', 'e8d8b4'],
    ['salmon', 'a04c44', '7a8a6c'],
    ['cooked_salmon', '9a6444', 'c08a5c'],
    ['tropical_fish', 'ef7a34', 'f6f2ea'],
  ])
    simple(n, 'fish', { m: c, f: [f, 0], o: ['f4f4f0', 1], e: ['1c1a18', 0] });
  put('pufferfish', () => {
    const t = relief(round('e0b440'));
    t.art(['##...##', '##...##', '.......', '..###..'], { '#': ['2c3a50', 0] }, 4, 5);
    for (const [x, y] of [
      [2, 2],
      [7, 0],
      [13, 2],
      [0, 8],
      [15, 7],
      [2, 13],
      [8, 15],
      [13, 13],
    ])
      t.dot(x, y, 'b8862c', 0);
    return t;
  });
  simple('carrot', 'root', { m: 'e88a24', g: ['4c9a34', 1] });
  simple('golden_carrot', 'root', { m: 'd8a634', g: ['c9a03a', 1] });
  simple('beetroot', 'root', { m: 'a8383a', g: ['5a9a34', 1] });
  simple(
    'potato',
    'spud',
    { m: 'cf9c44' },
    spots('8f6a28', [
      [6, 6],
      [9, 9],
      [5, 9],
    ]),
  );
  simple('baked_potato', 'spud', { m: 'cc9a3c' }, (t) => t.rect(6, 6, 5, 2, 'f4dc8a', 0).lift(6, 7, -1, 5, 1));
  simple(
    'poisonous_potato',
    'spud',
    { m: 'a8a03f' },
    spots('6a8a2c', [
      [6, 6],
      [9, 9],
      [5, 9],
      [9, 5],
    ]),
  );
  simple(
    'melon_slice',
    'slice',
    { r: ['cc3a34', 0], g: ['7a9a30', 0] },
    spots('3a241c', [
      [5, 6],
      [9, 7],
      [7, 9],
      [11, 5],
    ]),
  );
  simple(
    'glistering_melon_slice',
    'slice',
    { r: ['d8603a', 0], g: ['d8b03a', 0] },
    spots('f8e07a', [
      [5, 6],
      [9, 7],
      [7, 9],
      [11, 5],
    ]),
  );
  for (const [n, s, k] of [
    ['bowl', '3f2c10', '6a4c20'],
    ['mushroom_stew', 'b07a50', '6a4c20'],
    ['beetroot_soup', 'a02c28', '6a4c20'],
    ['rabbit_stew', 'cc7c34', '6a4c20'],
    ['suspicious_stew', '9aa05c', '6a4c20'],
  ])
    simple(n, 'bowl', { s: [s, 0], w: k }, (t) =>
      n === 'bowl'
        ? t
        : spots(mix(s, 'ffffff', 0.35), [
            [5, 5],
            [9, 5],
            [7, 6],
          ])(t),
    );
  simple(
    'cake',
    [
      '..wwwwwwwwww..',
      '.wwrwwwwwrwww.',
      'wwwwwwrwwwwwww',
      'wwwwwwwwwwwwww',
      'cwcwwccwcwwcwc',
      'cccccccccccccc',
      'cccccccccccccc',
      'cccccccccccccc',
      '.cccccccccccc.',
    ],
    { w: ['f6ece6', 0.5], r: ['d8382c', 0], c: ['b87844', 0] },
  );
  simple(
    'pumpkin_pie',
    [
      '....cccccc....',
      '..ccoooooocc..',
      '.coooooooooooc',
      'cooooowwoooooc',
      'coooowwwwooooc',
      '.coooowwoooooc',
      '.cccoooooocccc',
      '..cccccccccc..',
      '....ccccc.....',
    ],
    { c: 'c98c48', o: ['e8a04a', 0], w: ['f6ece0', 0.5] },
  );
  simple(
    'dried_kelp',
    [
      '.mmmmmmmmm..',
      '.mmmmmmmmmm.',
      'mmmmmmmmmmm.',
      'mmmmmmmmmmmm',
      '.mmmmmmmmmmm',
      '.mmmmmmmmmm.',
      'mmmmmmmmmmm.',
      'mmmmmmmmmm..',
      '.mmmmmmmmm..',
    ],
    { m: '3f3a2c' },
    spots('5a6a3c', [
      [5, 5],
      [9, 7],
      [6, 10],
    ]),
  );
  const CLUSTER = [
    '...ggg..g...',
    '..gggggggg..',
    '...gggggg...',
    '..mm.gg.mm..',
    '.mmmm..mmmm.',
    '.mmmm..mmmm.',
    '..mm.mm.mm..',
    '....mmmm....',
    '....mmmm....',
    '.....mm.....',
  ];
  const cluster = (c, leafy) => icon(CLUSTER, { m: [c, 1], g: leafy });
  put('sweet_berries', () => cluster('b82434', '3f6a34'));
  put('glow_berries', () => cluster('f0a83a', '6a7a2c'));
  put(
    'chorus_fruit',
    ball(
      '94709a',
      spots('c8a8cc', [
        [5, 5],
        [9, 8],
        [6, 10],
      ]),
    ),
  );
  put(
    'popped_chorus_fruit',
    ball(
      '94609a',
      spots('e0c0e0', [
        [4, 5],
        [9, 4],
        [7, 8],
        [10, 10],
        [5, 10],
      ]),
    ),
  );
  simple(
    'rotten_flesh',
    'hide',
    { m: '94502c' },
    spots('5a6a34', [
      [6, 6],
      [9, 8],
      [5, 9],
    ]),
  );
  put('spider_eye', () => {
    const t = relief(round('8a1c34', { rx: 5, ry: 4.4 }));
    return t.art(['.##.', '####', '####', '.##.'], { '#': ['2c0814', 0] }, 6, 6).dot(6, 6, 'e08a9a', 1);
  });
  put('fermented_spider_eye', () => {
    const t = relief(round('8f1c3c', { rx: 5, ry: 4.4 }));
    return t
      .art(['.##.', '####', '####', '.##.'], { '#': ['c9a03a', 0] }, 6, 6)
      .dot(6, 6, 'f4e0a0', 1)
      .dot(3, 4, '7a4a2c')
      .dot(12, 4, '7a4a2c');
  });

  // Seeds and plants.
  const seeds = (c) => () => {
    const t = blank();
    for (const [x, y] of [
      [4, 4],
      [9, 3],
      [6, 8],
      [11, 8],
      [3, 11],
      [9, 12],
    ])
      t.dot(x, y, c, 1.4)
        .dot(x + 1, y, c, 0)
        .dot(x, y + 1, c, 0)
        .dot(x + 1, y + 1, c, -2);
    return t;
  };
  for (const [n, c] of Object.entries({
    wheat_seeds: '4c9a24',
    pumpkin_seeds: 'dcdaa4',
    melon_seeds: '4a3c20',
    beetroot_seeds: 'a08458',
    torchflower_seeds: '6c8f54',
    cocoa_beans: '7a4c2a',
  }))
    put(n, seeds(c));
  simple(
    'wheat',
    [
      '......y.y.y.',
      '.....yyyyyy.',
      '....yyyyyyyy',
      '...yyyyyyyy.',
      '..yyyyyyyy..',
      '.....yyyy...',
      '....rryy....',
      '....yrr.....',
      '...yy.y.....',
      '..yy..y.....',
      '.yy..y......',
      '.y...y......',
    ],
    { y: 'b89e58', r: ['8a4a34', 0] },
  );
  simple(
    'nether_wart',
    ['...mm.mm..', '..mmmmmmm.', '..mmmmmmm.', '...mm.mm..', '....mmm...', '....mm....', '...mmm....', '....m.....'],
    { m: '941e28' },
  );
  simple(
    'pitcher_pod',
    'spud',
    { m: '7f5440' },
    spots('a8b85c', [
      [8, 5],
      [10, 6],
    ]),
  );
  for (const n of ['sugar_cane', 'bamboo'])
    simple(
      n,
      [
        '........g.g.',
        '......ggggg.',
        '.....mmgg...',
        '....mmmg....',
        '....kmm.....',
        '...mmm......',
        '...mmm.gg...',
        '..mkmggg....',
        '..mmm.......',
        '.mmm........',
        '.kmm........',
        '.mm.........',
      ],
      { m: n === 'bamboo' ? '6a9430' : '74ac38', g: ['5a9028', 1], k: ['4c6a24', 0] },
    );
  simple(
    'kelp',
    [
      '.....mm....',
      '....mmm..mm',
      'mm..mm..mmm',
      'mmm.mm.mmm.',
      '.mmmmmmm...',
      '...mmm...m.',
      '.mm.mm.mmm.',
      'mmmmmmmmm..',
      '.mm.mmm....',
      '....mm.....',
    ],
    { m: '62923a' },
  );
  simple(
    'seagrass',
    ['.m....m...', '.mm...mm.m', '..m.m..m.m', 'm.mmm..mmm', 'mm.mm.mmm.', '.mmmmmmm..', '..mmmmmm..', '...mmmm...'],
    { m: '429414' },
  );
  put('nether_sprouts', () => tile('block/nether_sprouts'));
  put('firefly_bush', () => tile('block/firefly_bush'));
  put('pitcher_plant', () => tile('block/pitcher_crop_top_stage_4'));
  put('pointed_dripstone', () => tile('block/pointed_dripstone_up_tip'));
  put('sulfur_spike', () => tile('block/sulfur_spike_up_tip'));
  put('mangrove_propagule', () => tile('block/mangrove_propagule'));
  put('pink_petals', () => petals('f0b0d0', 'e07ab0'));
  put('wildflowers', () => petals('f0dc7a', 'f4f0e4'));
  put('leaf_litter', () =>
    icon(
      [
        '..mmm...mm..',
        '.mmmmm.mmmm.',
        '.mmmm..mmmm.',
        '..mm.mm.mm..',
        '....mmmm....',
        '.mm.mmmm.mm.',
        'mmmm.mm.mmmm',
        'mmmm....mmm.',
        '.mm......m..',
      ],
      { m: '946a48' },
    ),
  );
  function petals(a, b) {
    const t = blank();
    for (const [x, y, c] of [
      [2, 3, a],
      [9, 2, b],
      [5, 8, b],
      [10, 9, a],
    ])
      t.art(['.#.#.', '#####', '.#o#.', '#####', '.#.#.'], { '#': [c, 0], o: 'f4d84a' }, x, y);
    return relief(t, 0.6);
  }
  simple(
    'sea_pickle',
    ['.....gg..', '....mggm.', '....mmmm.', '.gg.mmmm.', 'mggmmmmm.', 'mmmmmmmm.', 'mmmmmmmm.', 'mmmm.mm..'],
    { m: '788444', g: ['d8e4a8', 1] },
  );

  // Bits of creatures.
  simple(
    'feather',
    [
      '.........mm',
      '.......mmmm',
      '......mmmmm',
      '.....mmmmm.',
      '....mmmmm..',
      '...mmmmm...',
      '..mmmmm....',
      '..mmmm.....',
      '.smm.......',
      's..........',
    ],
    { m: 'e8e8e8', s: ['a0a0a0', 1] },
  );
  simple('leather', 'hide', { m: 'a8532f' });
  simple(
    'rabbit_hide',
    [
      '..mmm...mmm..',
      '..mmmmmmmmm..',
      '...mmmmmmm...',
      '..mmmmmmmmm..',
      '..mmmmmmmmm..',
      '...mmmmmmm...',
      '..mmmm.mmmm..',
      '..mm.....mm..',
    ],
    { m: 'aa845c' },
  );
  simple(
    'rabbit_foot',
    [
      '.......mmm.',
      '......mmmm.',
      '.....mmmm..',
      '....mmmm...',
      '...mmmm....',
      '.mmmmmm....',
      'mmmmmmm....',
      'mmmmmm.....',
      '.mmm.......',
    ],
    { m: 'bd9a70' },
  );
  simple('phantom_membrane', 'hide', { m: 'bcaca4' });
  simple(
    'string',
    [
      '...ss......',
      '..s..ss....',
      '..s....s...',
      '...ss...s..',
      '.....ss..s.',
      '...ss..s.s.',
      '..s....s.s.',
      '..s...s..s.',
      '...sss..s..',
      '.......s...',
    ],
    { s: ['b8c4c6', 2.6] },
  );
  simple(
    'ink_sac',
    [
      '....mm....',
      '...mmmm...',
      '....mm....',
      '..mmmmmm..',
      '.mmmmmmmm.',
      'mmmmmmmmmm',
      'mmmmmmmmmm',
      '.mmmmmmmm.',
      '..mmmmmm..',
    ],
    { m: '4f4a5c' },
  );
  simple(
    'glow_ink_sac',
    [
      '....mm....',
      '...mmmm...',
      '....mm....',
      '..mmmmmm..',
      '.mmmgmmmm.',
      'mmmgggmmmm',
      'mmmmgmmmmm',
      '.mmmmmmmm.',
      '..mmmmmm..',
    ],
    { m: '2f7a78', g: ['a8f4e4', 1] },
  );
  simple(
    'ghast_tear',
    ['...mm...', '...mm...', '..mmmm..', '..mmmm..', '.mmmmmm.', '.mmmmmm.', '.mmmmmm.', '..mmmm..'],
    { m: 'b8d4d4' },
  );
  simple('nautilus_shell', 'nautilus', { m: 'bd9a80', d: ['7a5040', 0] });
  simple(
    'shulker_shell',
    [
      '...mmmmmmmm...',
      '..mmmmmmmmmm..',
      '.mmmmmmmmmmmm.',
      'mmmmmmmmmmmmmm',
      'mmmddddddddmmm',
      'mmdddddddddd.m',
      'mm..........mm',
      'mm..........mm',
    ],
    { m: '8f6694', d: ['5a3a5c', 0] },
  );
  simple('turtle_scute', ['..mmmm..', '.mmmmmm.', 'mmmmmmmm', 'mmmmmmmm', '.mmmmmm.', '..mmmm..'], { m: '44a854' });
  simple('armadillo_scute', ['..mmmm..', '.mmmmmm.', 'mmmmmmmm', 'mmmmmmmm', '.mmmmmm.', '..mmmm..'], { m: 'b8767a' });
  simple(
    'nether_star',
    [
      '......m......',
      '......m......',
      '.....mmm.....',
      '.....mmm.....',
      '..mmmwwwmmm..',
      'mmmmmwwwmmmmm',
      '..mmmwwwmmm..',
      '.....mmm.....',
      '.....mmm.....',
      '......m......',
      '......m......',
    ],
    { m: 'b8ccb8', w: ['fbfbe0', 1] },
  );

  // Things placed or ridden.
  for (const [w, o] of Object.entries({ ...WOODS, bamboo: { plank: 'c1ad52' } })) {
    const p = o.plank;
    const dark = mix(p, '000000', 0.15);
    simple(`${w}_door`, 'door', { w: p, p: [mix(p, 'cfe0e4', 0.55), 0], d: [dark, 0], k: ['3a3028', 0] });
    simple(`${w}_sign`, 'sign', { w: p, l: [mix(p, '000000', 0.3), 0], s: [o.bark ?? '7f903c', 1.6] });
    simple(`${w}_hanging_sign`, 'hanging', {
      w: p,
      l: [mix(p, '000000', 0.3), 0],
      s: [o.bark ?? '7f903c', 1.6],
      k: ['5a5c64', 2],
    });
    if (w === 'crimson' || w === 'warped') continue;
    const raft = w === 'bamboo';
    for (const chest of [false, true])
      put(`${w}_${chest ? 'chest_' : ''}${raft ? 'raft' : 'boat'}`, () =>
        icon(
          OUT[raft ? 'raft' : 'boat'],
          { w: p, o: [dark, -1] },
          {
            after: (t) =>
              chest
                ? t
                    .rect(5, raft ? 2 : 3, 6, 5, '9a6a2c', 0)
                    .bevel(5, raft ? 2 : 3, 6, 5, 1, -2)
                    .rect(7, raft ? 4 : 5, 2, 1, 'c9c9c9')
                : t,
          },
        ),
      );
  }
  simple('iron_door', 'door', { w: 'cfcfcf', p: ['8fa0a8', 0], d: ['b8b8b8', 0], k: ['6a6a6a', 0] });
  for (const [p, c] of Object.entries(COPPER)) {
    simple(`${p}copper_door`, 'door', {
      w: c,
      p: [mix(c, '000000', 0.35), 0],
      d: [mix(c, '000000', 0.1), 0],
      k: ['3a3028', 0],
    });
    simple(`${p}copper_chain`, 'chain', { k: [c, 1.6] });
    simple(`${p}copper_lantern`, 'lantern', {
      k: [mix(c, '000000', 0.2), 1],
      m: mix(c, '000000', 0.1),
      g: ['8fd074', 0],
      h: ['e0f8b8', 0],
    });
  }
  for (const n of ['iron_chain', 'chain']) simple(n, 'chain', { k: ['4a5264', 1.6] });
  simple('lantern', 'lantern', { k: ['5a6070', 1], m: '4f5566', g: ['f0a544', 0], h: ['fff0b0', 0] });
  simple('soul_lantern', 'lantern', { k: ['5a6070', 1], m: '4f5566', g: ['52c7d0', 0], h: ['d8f8f4', 0] });
  const load = {
    minecart: null,
    chest_minecart: '9a6a2c',
    furnace_minecart: '767676',
    hopper_minecart: '4a4a4c',
    tnt_minecart: 'cf3f2c',
    command_block_minecart: 'b88a6b',
  };
  for (const [n, c] of Object.entries(load))
    put(n, () => {
      const t = blank();
      if (c) t.rect(3, 1, 10, 6, c).bevel(3, 1, 10, 6, 1.4, -2);
      const cart = icon(OUT.cart, { m: '74797e', k: ['3a3a3c', 1] });
      t.paste(cart, 0, 1);
      return n === 'tnt_minecart'
        ? t.rect(3, 3, 10, 2, 'e6e0d6')
        : n === 'chest_minecart'
          ? t.rect(7, 3, 2, 2, 'c9c9c9')
          : t;
    });
  simple(
    'armor_stand',
    [
      '......ww......',
      '......ww......',
      '.....wwww.....',
      '.wwwwwwwwwwww.',
      '......ww......',
      '......ww......',
      '.....wwww.....',
      '....ww..ww....',
      '....ww..ww....',
      '....ww..ww....',
      '...ssssssss...',
      '..ssssssssss..',
    ],
    { w: ['8f7046', 1], s: ['a3a3a3', 0] },
  );
  simple(
    'bell',
    [
      '.....kk.....',
      '....yyyy....',
      '...yyyyyy...',
      '...yyyyyy...',
      '..yyyyyyyy..',
      '..yyyyyyyy..',
      '..yyyyyyyy..',
      '.yyyyyyyyyy.',
      'yyyyyyyyyyyy',
      '.....kk.....',
    ],
    { y: 'e0b648', k: ['8a6a2c', 1] },
  );
  simple(
    'brewing_stand',
    [
      '.....yy.....',
      '.....yy.....',
      '..b..yy..b..',
      '.bbb.yy.bbb.',
      '.bbb.yy.bbb.',
      '..b..yy..b..',
      '.....yy.....',
      '....yyyy....',
      '.ssssssssss.',
      'ssss.ss.ssss',
      '.ss......ss.',
    ],
    { y: ['e0a03a', 1.6], b: ['b8c8d4', 1], s: '7f7474' },
  );
  simple(
    'campfire',
    [
      '......f.....',
      '....fff.....',
      '....fyff....',
      '...fyyyff...',
      '...fyyyf....',
      'ww..fyf..www',
      '.wwwwwwwww..',
      '...wwwwww...',
      '.wwww..wwww.',
      'ww........ww',
    ],
    { f: ['ef8f2c', 1.6], y: ['fbe27a', 1], w: '74532f' },
  );
  simple(
    'soul_campfire',
    [
      '......f.....',
      '....fff.....',
      '....fyff....',
      '...fyyyff...',
      '...fyyyf....',
      'ww..fyf..www',
      '.wwwwwwwww..',
      '...wwwwww...',
      '.wwww..wwww.',
      'ww........ww',
    ],
    { f: ['3acfd4', 1.6], y: ['c8f8f4', 1], w: '74532f' },
  );
  simple(
    'cauldron',
    [
      'mmmmmmmmmmmm',
      'mddddddddddm',
      'mmmmmmmmmmmm',
      '.mmmmmmmmmm.',
      '.mmmmmmmmmm.',
      '.mmmmmmmmmm.',
      '.mmmmmmmmmm.',
      'mmmmmmmmmmmm',
      'mm........mm',
      'mm........mm',
    ],
    { m: '55555a', d: ['2a2a2e', 0] },
  );
  simple(
    'hopper',
    [
      'mmmmmmmmmmmm',
      'mddddddddddm',
      'mmmmmmmmmmmm',
      '.mmmmmmmmmm.',
      '..mmmmmmmm..',
      '...mmmmmm...',
      '....mmmm....',
      '....mmmm....',
      '.....mm.....',
    ],
    { m: '5a5a5c', d: ['2a2a2e', 0] },
  );
  simple(
    'flower_pot',
    ['mmmmmmmmmm', 'mddddddddm', 'mmmmmmmmmm', '.mmmmmmmm.', '.mmmmmmmm.', '..mmmmmm..', '..mmmmmm..'],
    { m: '94503e', d: ['4a3020', 0] },
  );
  for (const [n, c, back] of [
    ['item_frame', 'b08654', '8a5238'],
    ['glow_item_frame', 'c99a58', 'c89a4c'],
  ])
    simple(
      n,
      [
        'wwwwwwwwwwwwww',
        'wwwwwwwwwwwwww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwllllllllllww',
        'wwwwwwwwwwwwww',
        'wwwwwwwwwwwwww',
      ],
      { w: c, l: [back, -0.5] },
    );
  simple(
    'painting',
    [
      'wwwwwwwwwwwwww',
      'wssssssssssssw',
      'wssssssyysssww',
      'wsssssyyyysssw',
      'wssssssyyssssw',
      'wssggsssssssgw',
      'wggggggssggggw',
      'wggggggggggggw',
      'wddddggggddddw',
      'wwwwwwwwwwwwww',
    ],
    { w: '9a744a', s: ['9cc0d8', 0], y: ['f0dc7a', 1], g: ['7a9a5c', 0], d: ['4f6a3c', 0] },
  );
  for (const [n, art] of [
    ['repeater', ['...r....r...', '...w....w...', '...w....w...', 'ssssssssssss', 'srrrrrrrrrrs', 'ssssssssssss']],
    ['comparator', ['......r.....', '..r...w...r.', '..w...w...w.', 'ssssssssssss', 'sssrrrrrrsss', 'ssssssssssss']],
  ])
    simple(n, art, { s: 'a9a7a5', r: ['d4261a', 2], w: ['8a6a3c', 2] });
  simple(
    'end_crystal',
    [
      '....pppp....',
      '..pp....pp..',
      '.p..pppp..p.',
      '.p.pwwwwp.p.',
      'p..pwwwwp..p',
      'p..pwwwwp..p',
      '.p.pwwwwp.p.',
      '.p..pppp..p.',
      '..pp....pp..',
      '....pppp....',
      '..ssssssss..',
      '..ssssssss..',
    ],
    { p: ['d4b4e4', 1.6], w: ['c060d8', 0.5], s: '74747c' },
  );
  simple(
    'firework_rocket',
    [
      '......r...',
      '.....rrr..',
      '....rrrr..',
      '....wwww..',
      '....rrrr..',
      '....wwww..',
      '....rrrr..',
      '....wwww..',
      '....sk....',
      '...s......',
      '..s.......',
      '.s........',
    ],
    { r: ['c8463c', 1], w: ['e8e0d8', 1], s: ['8a6a3c', 2], k: ['4a4a4a', 1] },
  );
  simple(
    'barrier',
    [
      '...rrrrrr...',
      '..rrrrrrrr..',
      '.rrr....rrr.',
      'rrrrr....rrr',
      'rr.rrr....rr',
      'rr..rrr...rr',
      'rr...rrr..rr',
      'rr....rrr.rr',
      'rrr....rrrrr',
      '.rrr....rrr.',
      '..rrrrrrrr..',
      '...rrrrrr...',
    ],
    { r: ['e0201a', 1.4] },
  );
  simple(
    'structure_void',
    [
      'mm..mm..mm',
      'm........m',
      '..........',
      'm........m',
      'm...mm...m',
      'm...mm...m',
      'm........m',
      '..........',
      'm........m',
      'mm..mm..mm',
    ],
    { m: ['3f9aa0', 1.6] },
  );
  const levels = Array.from({ length: 16 }, (_, k) => [`light_${two(k)}`, k / 15]);
  for (const [n, lit] of [...levels, ['light', 1]])
    simple(
      n,
      [
        '...yyyyyy...',
        '..yywwwwyy..',
        '.yywwwwwwyy.',
        '.ywwwwwwwwy.',
        '.ywwwwwwwwy.',
        '.yywwwwwwyy.',
        '..yywwwwyy..',
        '...yyyyyy...',
        '....kkkk....',
        '....kkkk....',
      ],
      {
        y: [mix('5a5548', n === 'light' ? 'f7e52a' : 'f6e88a', lit), 1],
        w: [mix('6a665a', n === 'light' ? 'fffb9a' : 'fffde0', lit), 0],
        k: ['a8a050', 1],
      },
    );
}
