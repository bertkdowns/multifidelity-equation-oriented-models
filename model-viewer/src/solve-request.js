import { sameModel } from './results.js';

// Parameters saved with the loaded results can be reused only when they were
// chosen for this root model and this formulation selection.
export function reusableParameters(root, model_document, results) {
  if (!results || results.block_id !== root || !sameModel(model_document, results.model_document)) return null;
  return results.parameters?.parameters?.length ? results.parameters : null;
}

export function solveRequest({ root, model_document, resources, parameters }) {
  return { block_id: root, model_document, resources: resources ?? [], ...(parameters ? { parameters } : {}) };
}

// Turn the driver's response into what the panel shows.
export function describeResponse(response) {
  if (response.ok) return { ok: true, text: `Solved · ${response.termination_condition}` };
  const error = response.error ?? 'The solve did not finish.';
  if (/ahuora_property_packages|helmholtz/i.test(error))
    return { ok: false, text: 'This model uses Helmholtz property blocks, which need native code that cannot run in the browser. Choose constant-property formulations or solve it from Python.' };
  const stage = { load: 'Loading the case', build: 'Building the model', parameters: 'Applying parameters', initialize: 'Initialising', solve: 'Solving', export: 'Exporting results', done: 'Solving' }[response.stage] ?? 'Solving';
  return { ok: false, text: `${stage} failed. ${error}` };
}
