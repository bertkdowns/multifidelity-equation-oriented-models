import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ReactFlow, Handle, Position, Background, Controls } from '@xyflow/react';
import { initialCollapsed, modelTree } from './model-tree.js';
import { variableLabel } from './graph.js';
import { diagramColors } from './diagram-theme.js';

const TreeActions = createContext({ choose: () => {}, inspect: () => {}, toggle: () => {} });

function OccurrenceNode({ data }) {
  const { choose, inspect, toggle } = useContext(TreeActions);
  return <div className={`tree-node tree-occurrence${data.valid ? '' : ' invalid'}`} style={{ width: data.width, minHeight: data.height }}>
    {data.path.length > 0 && <Handle type="target" position={Position.Left}/>}
    <header><strong title={data.path.join('.') || data.label}>{data.label}</strong><span>{data.block}</span></header>
    {data.choice && <select className="nodrag" aria-label={`Formulation for ${data.path.join('.') || data.label}`} value={data.formulation} disabled={data.unresolved} onChange={event => choose(data.path, event.target.value)}>
      {!data.valid && <option value="">Choose formulation…</option>}
      {data.formulations.map(name => <option key={name} value={name}>{name}</option>)}
    </select>}
    <footer><span>{data.subtreeInputs} input{data.subtreeInputs === 1 ? '' : 's'} in subtree</span>
      <button className="nodrag" disabled={!data.valid} onClick={() => inspect(data.path)}>Diagram</button></footer>
    <Handle type="source" position={Position.Right}/>
    {data.children > 0 && <button className="tree-toggle nodrag" aria-expanded={!data.collapsed} title={data.collapsed ? `Show ${data.children} sub-blocks` : 'Hide sub-blocks'} onClick={() => toggle(data.path)}>{data.collapsed ? `+${data.children}` : '−'}</button>}
  </div>;
}

function FamilyNode({ data }) {
  return <div className={`tree-node tree-family ${data.kind}`} style={{ width: data.width }}>
    <Handle type="target" position={Position.Left}/>
    <header><strong>{data.struct}</strong><span>{data.kind === 'initial' ? 'initial state' : 'input family'}</span></header>
    {data.variables.map(item => <div key={item.path} title={item.path}><span>{variableLabel(item.name, item.variable)}</span><code>{item.variable.unit ?? '—'}</code></div>)}
  </div>;
}

const nodeTypes = { occurrence: OccurrenceNode, family: FamilyNode };
const edgeColor = { subblock: diagramColors.block, input: diagramColors.input, initial: diagramColors.constraint };

export default function ModelTreeView({ analysis, root, onChoose, onInspect }) {
  const [showInputs, setShowInputs] = useState(true);
  const [collapsed, setCollapsed] = useState(() => initialCollapsed(analysis));
  const toggle = useCallback(path => setCollapsed(previous => {
    const next = new Set(previous), id = JSON.stringify(path);
    if (!next.delete(id)) next.add(id);
    return next;
  }), []);
  const graph = useMemo(() => {
    const { nodes, edges } = modelTree(analysis, root, { showInputs, collapsed });
    return { nodes, edges: edges.map(edge => ({ ...edge, type: 'smoothstep', style: { stroke: edgeColor[edge.data.kind], strokeWidth: edge.data.kind === 'subblock' ? 2 : 1.25 } })) };
  }, [analysis, root, showInputs, collapsed]);
  const actions = useMemo(() => ({ choose: onChoose, inspect: onInspect, toggle }), [onChoose, onInspect, toggle]);
  return <TreeActions.Provider value={actions}>
    <div className="model-tree-toolbar">
      <div className="tree-controls"><label><input type="checkbox" checked={showInputs} onChange={event => setShowInputs(event.target.checked)}/> Show input families</label>
        <button onClick={() => setCollapsed(new Set())}>Expand all</button><button onClick={() => setCollapsed(new Set(analysis.occurrences.filter(item => item.path.length).map(item => JSON.stringify(item.path))))}>Collapse all</button></div>
      <span className="tree-key"><i className="occurrence"/>Block occurrence<i className="input"/>Required inputs{analysis.initial.length > 0 && <><i className="initial"/>Initial state</>}</span>
    </div>
    <div className="model-tree-canvas">
      <ReactFlow key={`${root}:${showInputs}:${[...collapsed].sort().join('|')}`} nodes={graph.nodes} edges={graph.edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.1, minZoom: 0.45, maxZoom: 1 }}
        minZoom={0.05} maxZoom={1.5} nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} proOptions={{ hideAttribution: true }}>
        <Background gap={22} color="#e3e8ef"/><Controls position="bottom-right" showInteractive={false}/>
      </ReactFlow>
    </div>
  </TreeActions.Provider>;
}
