// node --test desktop/blockentities.test.mjs — sign text, banner patterns and pot sherds from schematic files, in the
// shapes the mod sends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockEntityOf, segments } from './blockentities.js';

test('a line in each format the game has saved: JSON before 1.21.5, a string or a component after', () => {
  assert.deepEqual(segments('"Hi"'), [['Hi', -1, 0]]);
  assert.deepEqual(segments('{"text":"Shop","color":"gold","bold":true,"extra":[{"text":" open","italic":true}]}'), [
    ['Shop', 0xffaa00, 1],
    [' open', 0xffaa00, 3],
  ]);
  assert.deepEqual(segments('plain words'), [['plain words', -1, 0]]);
  assert.deepEqual(segments({ text: 'Back', color: '#3366ff', underlined: 1 }), [['Back', 0x3366ff, 4]]);
  assert.deepEqual(segments({ '': 'wrapped' }), [['wrapped', -1, 0]]); // a mixed list's plain line
  assert.deepEqual(segments(''), []);
});

test('obfuscated text never shows its letters, set by a style or an old § code', () => {
  assert.deepEqual(segments({ text: 'two words', obfuscated: true }), [['??? ?????', -1, 16]]);
  assert.deepEqual(segments('§kAB§r ok'), [
    ['??', -1, 16],
    [' ok', -1, 0],
  ]);
  assert.deepEqual(segments('§c§lRed bold§9blue'), [
    ['Red bold', 0xff5555, 1],
    ['blue', 0x5555ff, 0],
  ]);
});

test('a sign: both sides, colored as the game colors them', () => {
  const e = blockEntityOf({
    x: 1,
    y: 2,
    z: 3,
    id: 'minecraft:sign',
    front_text: { messages: ['Litescape', '', '', ''], color: 'black', has_glowing_text: 0 },
    back_text: { messages: ['', { text: 'Glow' }, '', ''], color: 'lime', has_glowing_text: 1 },
  });
  assert.deepEqual(e.pos, [1, 2, 3]);
  assert.deepEqual(e.sign, [
    [0, -1, [['Litescape', -1, 0]], [], [], []],
    [0xbfff00, 0x4c6600, [], [['Glow', -1, 0]], [], []],
  ]);
});

test('a sign from before 1.20 has one side, and a blank sign is none', () => {
  const old = blockEntityOf({
    x: 0,
    y: 0,
    z: 0,
    Text1: '{"text":"Old"}',
    Text2: '""',
    Text3: '""',
    Text4: '""',
    Color: 'red',
  });
  assert.deepEqual(old.sign, [[0x660000, -1, [['Old', -1, 0]], [], [], []], null]);
  assert.equal(blockEntityOf({ x: 0, y: 0, z: 0, front_text: { messages: ['', ' ', '', ''] } }), null);
});

test('banner patterns and pot sherds as layers, in both sherd formats, from Sponge and Litematica', () => {
  const banner = blockEntityOf({
    Pos: [4, 5, 6],
    Id: 'minecraft:banner',
    Data: { patterns: [{ pattern: 'minecraft:cross', color: 'red' }, { pattern: 'stripe_top' }] },
  });
  assert.deepEqual(banner, {
    pos: [4, 5, 6],
    layers: [
      [0, 'minecraft:entity/banner/cross', 0xb02e26],
      [0, 'minecraft:entity/banner/stripe_top', 0xf9fffe],
    ],
  });
  const want = [
    [1, 'minecraft:entity/decorated_pot/angler_pottery_pattern', -1],
    [3, 'minecraft:entity/decorated_pot/heart_pottery_pattern', -1],
  ];
  const list = [
    'minecraft:brick',
    'minecraft:angler_pottery_sherd',
    'minecraft:brick',
    'minecraft:heart_pottery_sherd',
  ];
  assert.deepEqual(blockEntityOf({ x: 0, y: 0, z: 0, sherds: list }).layers, want);
  const map = { left: 'minecraft:angler_pottery_sherd', front: { id: 'minecraft:heart_pottery_sherd' } };
  assert.deepEqual(blockEntityOf({ x: 0, y: 0, z: 0, sherds: map }).layers, want);
});

test('a chest or a damaged entry gives nothing', () => {
  assert.equal(blockEntityOf({ x: 0, y: 0, z: 0, id: 'minecraft:chest', Items: [] }), null);
  assert.equal(blockEntityOf({ x: 'a', y: 0, z: 0, front_text: { messages: ['x', '', '', ''] } }), null);
  assert.equal(blockEntityOf(null), null);
});
