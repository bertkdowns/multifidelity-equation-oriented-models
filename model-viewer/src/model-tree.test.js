import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { analyzeModel, parseModel } from './model_selection.js';
import { choiceRows, initialCollapsed, modelTree } from './model-tree.js';
const dir = new URL('../../src/multifidelity/model_language/blocks/', import.meta.url);
const registry = Object.fromEntries(readdirSync(dir).filter(name => name.endsWith('.json')).map(name => {
  const model = JSON.parse(readFileSync(new URL(name, dir), 'utf8')); return [model.id, model];
}));
const context = id => ({ definition: registry[id], bindings: {} });
const example = path => parseModel(readFileSync(new URL(`../../examples/${path}`, import.meta.url), 'utf8'));

test('tree has one node per occurrence, linked parent to child, with input families as leaves', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const { nodes, edges } = modelTree(analysis, 'steam_generating_heat_pump_system');
  const occurrences = nodes.filter(node => node.type === 'occurrence');
  assert.equal(occurrences.length, analysis.occurrences.length);
  assert.equal(edges.filter(edge => edge.data.kind === 'subblock').length, analysis.occurrences.length - 1);
  const families = nodes.filter(node => node.data.kind === 'input');
  assert.equal(families.reduce((sum, node) => sum + node.data.variables.length, 0), analysis.inputs.length);
  const root = occurrences.find(node => !node.data.path.length);
  assert.equal(root.data.subtreeInputs, analysis.inputs.length);
  const ids = new Set(nodes.map(node => node.id));
  for (const edge of edges) assert.ok(ids.has(edge.source) && ids.has(edge.target), edge.id);
  for (const edge of edges.filter(edge => edge.data.kind === 'subblock'))
    assert.ok(nodes.find(node => node.id === edge.target).position.x > nodes.find(node => node.id === edge.source).position.x);
});

test('input leaves can be hidden', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/aggregate_aggregate.json'), registry);
  const { nodes } = modelTree(analysis, 'steam_generating_heat_pump_system', { showInputs: false });
  assert.ok(nodes.every(node => node.type === 'occurrence'));
});

test('collapsed occurrences hide their descendants and input leaves but keep subtree counts', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const collapsed = initialCollapsed(analysis);
  const { nodes, edges } = modelTree(analysis, 'steam_generating_heat_pump_system', { collapsed });
  const occurrences = nodes.filter(node => node.type === 'occurrence');
  assert.ok(occurrences.every(node => node.data.path.length <= 1));
  assert.equal(occurrences.length, 1 + analysis.occurrences.filter(item => item.path.length === 1).length);
  const sghp = occurrences.find(node => node.data.label === 'sghp');
  assert.ok(sghp.data.collapsed && sghp.data.children > 0 && sghp.data.subtreeInputs > 0);
  assert.ok(nodes.every(node => node.type === 'occurrence' || node.data.occurrence === ''));
  const ids = new Set(nodes.map(node => node.id));
  for (const edge of edges) assert.ok(ids.has(edge.source) && ids.has(edge.target), edge.id);
});

test('only occurrences with a real formulation choice get a control', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const { nodes } = modelTree(analysis, 'steam_generating_heat_pump_system');
  const occurrences = nodes.filter(node => node.type === 'occurrence');
  for (const node of occurrences) assert.equal(node.data.choice, node.data.formulations.length > 1, node.id);
  assert.ok(occurrences.find(node => node.data.label === 'sghp').data.choice);
  assert.ok(occurrences.some(node => !node.data.choice && node.data.height < occurrences.find(n => n.data.choice).data.height));
});

test('tree table keeps only occurrences with a choice and their ancestors', () => {
  const analysis = analyzeModel(context('steam_generating_heat_pump_system'), example('steam_generating_heat_pump_system/cycle_cycle.json'), registry);
  const rows = choiceRows(analysis, 'steam_generating_heat_pump_system');
  const ids = new Set(rows.map(row => row.id));
  assert.ok(rows.some(row => row.choice));
  assert.ok(rows.length < analysis.occurrences.length);
  for (const row of rows) {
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
