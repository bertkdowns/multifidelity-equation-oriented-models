import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { analyzeModel, parseModel } from './model_selection.js';
import { choiceRows } from './model-tree.js';
const dir = new URL('../../src/multifidelity/model_language/blocks/', import.meta.url);
const registry = Object.fromEntries(readdirSync(dir).filter(name => name.endsWith('.json')).map(name => {
  const model = JSON.parse(readFileSync(new URL(name, dir), 'utf8')); return [model.id, model];
}));
const context = id => ({ definition: registry[id], bindings: {} });
const example = path => parseModel(readFileSync(new URL(`../../examples/${path}`, import.meta.url), 'utf8'));

test('tree table keeps only occurrences with a choice and their ancestors', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const rows = choiceRows(analysis, 'steam_generating_heat_pump_system');
  const ids = new Set(rows.map(row => row.id));
  assert.ok(rows.some(row => row.choice));
  assert.ok(rows.length < analysis.occurrences.length);
  for (const row of rows) {
    assert.equal(row.choice, row.formulations.length > 1, row.id);
    for (let depth = 0; depth < row.depth; depth++) assert.ok(ids.has(JSON.stringify(row.path.slice(0, depth))), row.id);
    if (!row.choice) assert.ok(rows.some(other => other.choice && other.depth > row.depth && row.path.every((alias, index) => other.path[index] === alias)), row.id);
  }
  assert.equal(rows[0].depth, 0);
});

test('tree table is empty when nothing in the model has a choice', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const single = { ...analysis, occurrences: analysis.occurrences.filter(item => Object.keys(item.context.definition.formulations).length === 1) };
  assert.deepEqual(choiceRows(single, 'root'), []);
});
