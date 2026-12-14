import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockReport, reportText } from '../src/client/resources/web/block-report.js';
import { viewOf } from '../src/client/resources/web/fileview.js';
import fr from '../src/client/resources/web/locales/fr.js';
import { applySwaps } from '../src/client/resources/web/swap.js';

const labels = {
  namespaces: fr['Other namespaces'],
  note: fr['Namespaces alone can’t tell you which mods or versions you need.'],
  unknown: fr['Unknown block'],
};

test('ordinary vanilla builds have no report, even with unused palette entries and modded surroundings', () => {
  const report = blockReport({
    mats: [
      { n: 'minecraft:stone', total: 12 },
      { n: 'unused:rail', total: 0 },
    ],
    tmats: [{ n: 'woods:leaf', total: 5 }],
    unknown: ['unused:rail', 'woods:leaf'],
  });
  assert.deepEqual(report, { namespaces: [], rows: [], unknownCount: 0 });
  assert.equal(reportText(report, labels), '');
});

test('rendered blocks, unknown blocks and their counts survive a localized copy without changing the materials', () => {
  const mats = [
    { n: 'woods:planks', total: 73, ok: 49, have: 24 },
    { n: 'minecraft:stone', total: 5 },
    { n: 'woods:log', total: 16 },
    { n: 'minecraft:future_lamp', total: 3 },
    { n: 'create:gearbox', total: 4 },
  ];
  const original = structuredClone(mats);
  const report = blockReport({ mats, unknown: ['minecraft:future_lamp', 'create:gearbox'] });
  assert.deepEqual(report.namespaces, ['create', 'woods']);
  assert.equal(report.unknownCount, 7);
  assert.equal(
    reportText(report, labels),
    [
      'Autres espaces de noms: create, woods',
      labels.note,
      '',
      'create:gearbox\t4\tBloc inconnu',
      'minecraft:future_lamp\t3\tBloc inconnu',
      'woods:log\t16',
      'woods:planks\t73',
    ].join('\n'),
  );
  assert.deepEqual(mats, original);
});

test('a malformed ID cannot add namespaces, columns or rows to the preview or copied report', () => {
  const id = 'woods,\nother:log\t7\r\nfake:block\u2028end';
  const report = blockReport({ mats: [{ n: id, total: 1 }], unknown: [id] });
  assert.deepEqual(report.namespaces, ['woods\\u002c\\u000aother']);
  assert.equal(report.rows[0].id, 'woods\\u002c\\u000aother:log\\u00097\\u000d\\u000afake:block\\u2028end');
  assert.deepEqual(reportText(report, labels).split('\n'), [
    'Autres espaces de noms: woods\\u002c\\u000aother',
    labels.note,
    '',
    'woods\\u002c\\u000aother:log\\u00097\\u000d\\u000afake:block\\u2028end\t1\tBloc inconnu',
  ]);
});

test('the block report counts occupied cells even when placing them takes a different number of items', () => {
  const mats = [
    { n: 'minecraft:candle', cells: 1, total: 4 },
    { n: 'minecraft:oak_door', cells: 2, total: 1 },
  ];
  const report = blockReport({ mats, unknown: mats.map((mat) => mat.n) });
  assert.equal(report.unknownCount, 3);
  assert.equal(reportText(report, labels), 'minecraft:candle\t1\tBloc inconnu\nminecraft:oak_door\t2\tBloc inconnu');
});

test('a vanilla unknown alone is reported without suggesting a mod', () => {
  const report = blockReport({ mats: [{ n: 'minecraft:future', total: 1 }], unknown: ['minecraft:future'] });
  assert.equal(reportText(report, labels), 'minecraft:future\t1\tBloc inconnu');
});

test('a file keeps its original unknown list but the report follows swaps to rendered blocks and back to vanilla', () => {
  const view = viewOf(
    { size: [1, 1, 1], palette: [{ Name: 'create:gearbox' }], blocks: new Uint16Array(1), entities: [] },
    { states: {}, tex: [] },
    'mixed',
  );
  const report = () => blockReport({ unknown: view.unknown, mats: [{ n: view.palette[0].n, total: 1 }] });
  assert.equal(report().unknownCount, 1);
  for (const target of ['woods:log', 'minecraft:stone']) {
    const replies = new Map([[target, { states: [{ n: target, p: '' }], def: '', tex: [] }]]);
    applySwaps(view, [{ from: view.palette[0].n, to: target }], replies);
    assert.equal(report().unknownCount, 0);
    assert.deepEqual(report().namespaces, target === 'woods:log' ? ['woods'] : []);
  }
});

test('copy includes all 32,768 IDs beyond the preview and does not scan the volume', () => {
  const mats = Array.from({ length: 32768 }, (_, index) => ({ n: `mod:block_${index}`, total: 32768 }));
  const report = blockReport({ mats });
  assert.deepEqual(report.namespaces, ['mod']);
  const lines = reportText(report, labels).split('\n');
  assert.equal(lines.length, mats.length + 3);
  assert.ok(lines.includes('mod:block_32767\t32768'));
});
