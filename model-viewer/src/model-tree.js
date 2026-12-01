import dagre from '@dagrejs/dagre';

export const treeSizes = Object.freeze({ occurrence: { width: 250, height: 118, compactHeight: 86 }, rowHeight: 19, familyWidth: 250, familyChrome: 42 });

const key = path => JSON.stringify(path);
const familyHeight = count => treeSizes.familyChrome + count * treeSizes.rowHeight;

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

// Lays out the chosen model as a left-to-right tree: one node per block occurrence,
// with its required input families (and dynamic initial-state families) as leaves.
// Default view: the root and its direct sub-blocks; deeper levels start collapsed.
export const initialCollapsed = analysis => new Set(analysis.occurrences.filter(item => item.path.length === 1).map(item => key(item.path)));

// Occurrences whose key is in `collapsed` keep their node but hide their descendants.
export function modelTree(analysis, root, { showInputs = true, collapsed = new Set() } = {}) {
  const nodes = [], edges = [];
  const occurrences = new Map(analysis.occurrences.map(item => [key(item.path), item]));
  const hidden = path => path.some((_, index) => collapsed.has(key(path.slice(0, index))));
  const children = new Map();
  for (const { path } of analysis.occurrences) if (path.length) {
    const parent = key(path.slice(0, -1));
    children.set(parent, (children.get(parent) ?? 0) + 1);
  }
  const counts = subtreeInputCounts(analysis);
  for (const { path, context, selection } of analysis.occurrences) {
    if (hidden(path)) continue;
    const formulations = Object.keys(context.definition.formulations);
    nodes.push({ id: `occ:${key(path)}`, type: 'occurrence', data: {
      kind: 'occurrence', path, label: path.at(-1) ?? root, block: context.definition.id,
      formulation: selection?.formulation ?? '', formulations, valid: !!context.definition.formulations[selection?.formulation],
      unresolved: !!context.unresolved, subtreeInputs: counts.get(key(path)) ?? 0,
      children: children.get(key(path)) ?? 0, collapsed: collapsed.has(key(path)),
      choice: hasChoice(context, selection),
      width: treeSizes.occurrence.width,
    } });
    nodes.at(-1).data.height = nodes.at(-1).data.choice ? treeSizes.occurrence.height : treeSizes.occurrence.compactHeight;
    if (path.length) {
      const parent = key(path.slice(0, -1));
      if (occurrences.has(parent)) edges.push({ id: `tree:${key(path)}`, source: `occ:${parent}`, target: `occ:${key(path)}`, data: { kind: 'subblock' } });
    }
  }
  if (showInputs) for (const [kind, items] of [['input', analysis.inputs], ['initial', analysis.initial]]) {
    const groups = new Map();
    for (const item of items) {
      const id = `${kind}:${item.occurrence}:${item.struct}`;
      if (!groups.has(id)) groups.set(id, { occurrence: item.occurrence, struct: item.struct, variables: [] });
      groups.get(id).variables.push(item);
    }
    for (const [id, group] of groups) {
      const path = group.occurrence ? group.occurrence.split('.') : [];
      if (hidden(path) || collapsed.has(key(path))) continue;
      nodes.push({ id, type: 'family', data: { kind, struct: group.struct, occurrence: group.occurrence, variables: group.variables,
        width: treeSizes.familyWidth, height: familyHeight(group.variables.length) } });
      edges.push({ id: `edge:${id}`, source: `occ:${key(path)}`, target: id, data: { kind } });
    }
  }
  const layout = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 18, ranksep: 80 }).setDefaultEdgeLabel(() => ({}));
  for (const node of nodes) layout.setNode(node.id, { width: node.data.width, height: node.data.height });
  for (const edge of edges) layout.setEdge(edge.source, edge.target);
  dagre.layout(layout);
  for (const node of nodes) {
    const { x, y } = layout.node(node.id);
    node.position = { x: x - node.data.width / 2, y: y - node.data.height / 2 };
  }
  return { nodes, edges };
}
