import test from 'node:test';
import assert from 'node:assert/strict';
import { reusableParameters, solveRequest, describeResponse } from './solve-request.js';

const model_document = { formulation: 'isenthalpic', subblocks: {} };
const results = { block_id: 'valve', model_document, parameters: { parameters: ['inlet_flow'], replacements: {} } };

test('saved parameters are reused only for the same root and model selection', () => {
  assert.deepEqual(reusableParameters('valve', model_document, results), results.parameters);
  assert.equal(reusableParameters('pump', model_document, results), null);
  assert.equal(reusableParameters('valve', { formulation: 'other', subblocks: {} }, results), null);
  assert.equal(reusableParameters('valve', model_document, { ...results, parameters: { parameters: [] } }), null);
  assert.equal(reusableParameters('valve', model_document, null), null);
});

test('a request omits parameters unless they are reused', () => {
  assert.deepEqual(solveRequest({ root: 'valve', model_document }), { block_id: 'valve', model_document, resources: [] });
  assert.deepEqual(solveRequest({ root: 'valve', model_document, resources: [{ tag: 'a' }], parameters: results.parameters }).parameters, results.parameters);
});

test('responses are described by outcome and failed stage', () => {
  assert.deepEqual(describeResponse({ ok: true, termination_condition: 'optimal' }), { ok: true, text: 'Solved · optimal' });
  assert.match(describeResponse({ ok: false, stage: 'parameters', error: 'ValueError: got 2.' }).text, /^Applying parameters failed\. ValueError: got 2\.$/);
  assert.match(describeResponse({ ok: false, stage: 'build', error: "provider 'standard.helmholtz_ph': No module named 'ahuora_property_packages'" }).text, /cannot run in the browser/);
});
