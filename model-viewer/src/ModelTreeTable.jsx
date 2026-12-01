import React, { useMemo, useState } from 'react';
import { choiceRows } from './model-tree.js';

// Indented table of the formulation choices. Occurrences with no choice in
// themselves or their sub-blocks are left out entirely.
export default function ModelTreeTable({ analysis, root, onChoose, onInspect }) {
  const rows = useMemo(() => choiceRows(analysis, root), [analysis, root]);
  const [collapsed, setCollapsed] = useState(() => new Set());
  const toggle = id => setCollapsed(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
  const visible = rows.filter(row => !row.path.some((_, index) => collapsed.has(JSON.stringify(row.path.slice(0, index)))));
  if (!rows.length) return <p>This model has no formulation choices: every block in it has a single formulation.</p>;
  return <table className="model-tree-table">
    <thead><tr><th>Occurrence</th><th>Block</th><th>Formulation</th><th>Inputs</th><th/></tr></thead>
    <tbody>{visible.map(row => <tr key={row.id} className={row.choice ? 'has-choice' : undefined}>
      <td style={{ paddingLeft: 10 + row.depth * 18 }} title={row.path.join('.') || root}>
        {row.hasChildren ? <button className="tree-table-toggle" aria-expanded={!collapsed.has(row.id)} aria-label={`${collapsed.has(row.id) ? 'Expand' : 'Collapse'} ${row.label}`} onClick={() => toggle(row.id)}>{collapsed.has(row.id) ? '▸' : '▾'}</button> : <span className="tree-table-toggle"/>}
        {row.label}</td>
      <td><code>{row.block}</code></td>
      <td>{row.choice && <select aria-label={`Formulation for ${row.path.join('.') || root}`} value={row.formulation} disabled={row.unresolved} onChange={event => onChoose(row.path, event.target.value)}>
        {!row.valid && <option value="">Choose formulation…</option>}
        {row.formulations.map(name => <option key={name} value={name}>{name}</option>)}
      </select>}</td>
      <td>{row.subtreeInputs}</td>
      <td><button disabled={!row.valid} onClick={() => onInspect(row.path)}>Diagram</button></td>
    </tr>)}</tbody>
  </table>;
}
