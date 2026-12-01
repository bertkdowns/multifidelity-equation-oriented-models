const key = path => JSON.stringify(path);

// Blocks with a single valid formulation have nothing to choose.
export const hasChoice = (context, selection) => Object.keys(context.definition.formulations).length > 1 || !context.definition.formulations[selection?.formulation];

function subtreeInputCounts(analysis) {
  const counts = new Map();
  for (const input of analysis.inputs) {
    const parts = input.occurrence ? input.occurrence.split('.') : [];
    for (let depth = 0; depth <= parts.length; depth++) {
      const ancestor = key(parts.slice(0, depth));
      counts.set(ancestor, (counts.get(ancestor) ?? 0) + 1);
    }
  }
  return counts;
}

// Rows for the tree table: only occurrences that have a formulation choice, or
// whose sub-blocks do, in depth-first order so indentation reads as the tree.
export function choiceRows(analysis, root) {
  const counts = subtreeInputCounts(analysis);
  const relevant = new Set();
  for (const { path, context, selection } of analysis.occurrences)
    if (hasChoice(context, selection)) for (let depth = 0; depth <= path.length; depth++) relevant.add(key(path.slice(0, depth)));
  const rows = analysis.occurrences.filter(item => relevant.has(key(item.path))).map(({ path, context, selection }) => ({
    id: key(path), path, depth: path.length, label: path.at(-1) ?? root, block: context.definition.id,
    formulation: selection?.formulation ?? '', formulations: Object.keys(context.definition.formulations),
    valid: !!context.definition.formulations[selection?.formulation], unresolved: !!context.unresolved,
    choice: hasChoice(context, selection), subtreeInputs: counts.get(key(path)) ?? 0, hasChildren: false,
  }));
  const ids = new Set(rows.map(row => row.id));
  for (const row of rows) if (row.depth && ids.has(key(row.path.slice(0, -1)))) rows.find(other => other.id === key(row.path.slice(0, -1))).hasChildren = true;
  return rows;
}
