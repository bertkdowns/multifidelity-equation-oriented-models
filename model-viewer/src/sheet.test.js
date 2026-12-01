import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { makeSheet, parentLinks, placeCards, cardRows, equationText, loadSheetLayout, saveSheetLayout } from './sheet.js';
import { resolveReference } from './graph.js';

const directory = new URL('../../src/multifidelity/model_language/blocks/', import.meta.url);
const registry = Object.fromEntries(readdirSync(directory).filter(name => name.endsWith('.json')).map(name => {
  const model = JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
  return [model.id, model];
}));
const rows = sheet => [...sheet.inputs, ...sheet.outputs, ...sheet.cards.flatMap(card => card.structs)].flatMap(struct => struct.vars);

test('every equation lands on exactly one visible variable', () => {
  for (const definition of Object.values(registry)) {
    for (const [name, formulation] of Object.entries(definition.formulations)) {
      const sheet = makeSheet({ definition, bindings: {} }, name, registry);
      const placed = rows(sheet).filter(row => row.equation && !row.equation.from).map(row => row.equation.name);
      const expected = [...Object.keys(formulation.constraints ?? {}), ...Object.keys(formulation.derivatives ?? {})];
      assert.deepEqual(placed.sort(), expected.sort(), `${definition.id}/${name}`);
      assert.equal(sheet.cards.length, Object.keys(formulation.blocks ?? {}).length);
    }
  }
});

test('heat exchanger: inputs, outputs, child outputs and connected structs', () => {
  const sheet = makeSheet({ definition: registry.heat_exchanger, bindings: {} }, 'lumped', registry);
  assert.deepEqual(sheet.inputs.map(s => s.name), ['hot_inlet', 'cold_inlet', 'parameters']);
  assert.deepEqual(sheet.outputs.map(s => s.name), ['hot_outlet', 'cold_outlet', 'performance']);
  const outlet = sheet.outputs[0].vars.find(v => v.name === 'flow');
  assert.equal(outlet.equation.text, '= hot_inlet.flow');
  const card = sheet.cards.find(card => card.alias === 'hot_outlet_state');
  assert.equal(card.structs.find(s => s.name === 'state').alias, '≡ hot_outlet');
  const temperature = card.structs.find(s => s.name === 'properties').vars.find(v => v.name === 'temperature');
  assert.equal(temperature.by, 'hot_outlet_state');
  assert.ok(temperature.used);
  assert.ok(!card.structs.find(s => s.name === 'properties').vars.find(v => v.name === 'entropy').used);
  const ends = sheet.cards.find(card => card.alias === 'driving_force').structs.find(s => s.name === 'ends');
  assert.equal(ends.vars[0].equation.name, 'hot_end_difference');
});

test('outputs copied from a child show the connection', () => {
  const sheet = makeSheet({ definition: registry.pipe, bindings: {} }, 'lumped', registry);
  const output = sheet.outputs.flatMap(s => s.vars).find(v => v.alias);
  assert.match(output.alias, /^≡ \w+\.\w+\.\w+$/);
});

test('outputs of an external formulation say so', () => {
  const sheet = makeSheet({ definition: registry.helmholtz_water_ph, bindings: {} }, 'helmholtz', registry);
  const temperature = sheet.outputs[0].vars.find(v => v.name === 'temperature');
  assert.deepEqual(temperature.external, { provider: 'standard.helmholtz_ph', dependencies: ['state.pressure', 'state.enthalpy'] });
  assert.ok(sheet.inputs.flatMap(s => s.vars).every(v => !v.external));
});

test('inside a child, the parent supplies inputs', () => {
  const parent = { definition: registry.heat_exchanger, bindings: {}, alias: 'heat_exchanger' };
  const links = parentLinks(parent, 'lumped', 'cold_outlet_state');
  const child = resolveReference(registry.heat_exchanger.formulations.lumped.blocks.cold_outlet_state, {}, registry);
  const sheet = makeSheet(child, 'evaluate', registry, { links });
  assert.equal(sheet.inputs[0].vars.find(v => v.name === 'flow').alias, '≡ heat_exchanger.cold_outlet.flow');
  const lmtd = parentLinks(parent, 'lumped', 'driving_force');
  assert.equal(lmtd.get('ends.hot').name, 'hot_end_difference');
});

test('equation text drops indices and the determined side', () => {
  assert.equal(equationText({ lhs: 'outlet.flow[t]', rhs: 'inlet.flow[t]', determines: 'outlet.flow[t]' }), '= inlet.flow');
  assert.equal(equationText({ lhs: 'rates.mass[t]', rhs: 'inlet.flow[t] - outlet.flow[t]', determines: 'outlet.flow[t]' }), 'rates.mass = inlet.flow - outlet.flow');
});

test('cards stack by default and never overlap after a move', () => {
  const sheet = makeSheet({ definition: registry.heat_exchanger, bindings: {} }, 'lumped', registry);
  const initial = placeCards(sheet.cards);
  let row = 0;
  for (const card of sheet.cards) { assert.deepEqual(initial.positions[card.alias], { col: 0, row }); row += cardRows(card, false); }
  const moved = placeCards(sheet.cards, { ...initial.positions, driving_force: { col: 0, row: 0 } }, {}, 'driving_force');
  assert.equal(moved.positions.driving_force.row, 0);
  const spans = sheet.cards.map(card => [moved.positions[card.alias].row, moved.positions[card.alias].row + moved.heights[card.alias]]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i][0] >= spans[i - 1][1]);
  const second = placeCards(sheet.cards, { ...initial.positions, driving_force: { col: 3, row: 2 } });
  assert.deepEqual(second.positions.driving_force, { col: 1, row: 2 });
  assert.equal(second.modelColumns, 2);
});

test('layout storage tolerates unavailable storage', () => {
  const broken = { getItem() { throw Error('no'); }, setItem() { throw Error('no'); } };
  assert.deepEqual(loadSheetLayout('k', broken), {});
  saveSheetLayout('k', { cards: {} }, broken);
  const memory = new Map(), storage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  saveSheetLayout('k', { cards: { a: { col: 0, row: 1 } } }, storage);
  assert.deepEqual(loadSheetLayout('k', storage), { cards: { a: { col: 0, row: 1 } } });
});
