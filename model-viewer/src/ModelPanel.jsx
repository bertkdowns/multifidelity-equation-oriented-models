import React, { useCallback, useEffect, useState } from 'react';
import { analyzeModel, defaultModel, parseModel, replaceSelection } from './model_selection.js';
import { variableLabel } from './graph.js';
import ModelTreeView from './ModelTreeView.jsx';
import ModelTreeTable from './ModelTreeTable.jsx';

function InputGroups({ items, root }) {
  const groups = new Map();
  for (const item of items) {
    const group = [item.occurrence || root, item.struct].join(' · ');
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(item);
  }
  return [...groups].map(([name, variables]) => <section className="required-input-group" key={name}><h4>{name}</h4>{variables.map(item => <div key={item.path} title={item.path}><span>{variableLabel(item.name, item.variable)}</span><code>{item.variable.unit ?? 'dimensionless'}</code></div>)}</section>);
}

export default function ModelPanel({ context, document, analysis, registry, onChange, onInspect }) {
  const [fileError, setFileError] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState('');
  const [layout, setLayout] = useState('tree');
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(document, null, 2) + '\n'], { type: 'application/json' }));
    setDownloadUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [document]);
  const root = context.definition.id;
  const byPath = new Map(analysis.occurrences.map(item => [JSON.stringify(item.path), item]));
  const choose = useCallback((path, formulation) => {
    const occurrence = byPath.get(JSON.stringify(path));
    if (occurrence) onChange(replaceSelection(document, path, defaultModel(occurrence.context, registry, formulation)));
  }, [analysis, document, registry, onChange]);
  async function upload(file) {
    if (!file) return;
    setLoading(true); setFileError('');
    try {
      if (file.size > 5 * 1024 * 1024) throw Error('Please use a model document file smaller than 5 MB.');
      const candidate = parseModel(await file.text());
      const result = analyzeModel(context, candidate, registry);
      if (result.errors.length) throw Error(result.errors.slice(0, 10).join('\n'));
      onChange(candidate);
    } catch (error) { setFileError(error.message); }
    finally { setLoading(false); }
  }
  return <div className="model_document-panel">
    <header className="model_document-header"><div><h2>Model · {root}</h2><p>Choose one formulation per occurrence. Changing a formulation creates default choices for its new subtree.</p></div>
      <a className="model_document-download" href={!analysis.errors.length ? downloadUrl : undefined} download={`${root}_model_selection.json`} aria-disabled={!!analysis.errors.length || !downloadUrl}>Download model document JSON</a></header>
    <section className="model_document-upload" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); if (!loading) upload(event.dataTransfer.files[0]); }}>
      <label>Drop a model document JSON here, or upload<input disabled={loading} type="file" accept=".json,application/json" onChange={event => { upload(event.target.files[0]); event.target.value = ''; }}/></label>
      <p>The file applies to <strong>{root}</strong>. It contains formulation choices only; select the matching root in the block registry first.</p>
      {fileError && <pre role="alert">{fileError}</pre>}
    </section>
    {analysis.errors.length > 0 && <div className="model_document-errors" role="alert"><b>Complete or correct these choices before downloading</b>{analysis.errors.slice(0, 30).map((error, index) => <p key={index}>{error}</p>)}</div>}
    <div className="model-layout-toggle view-toggle" role="group" aria-label="Model layout">{[['tree', 'Tree'], ['list', 'Table']].map(([value, label]) => <button key={value} aria-pressed={layout === value} onClick={() => setLayout(value)}>{label}</button>)}</div>
    {layout === 'tree' ? <section className="model-tree"><h3>Formulation choices and {analysis.inputs.length} required input families</h3>
      <ModelTreeView analysis={analysis} root={root} onChoose={choose} onInspect={onInspect}/></section> :
    <><section className="model-table"><h3>Formulation choices</h3>
      <ModelTreeTable analysis={analysis} root={root} onChoose={choose} onInspect={onInspect}/></section>
      <section className="model_document-inputs model-table-inputs"><h3>{analysis.inputs.length} required input families</h3>
        <p>{analysis.errors.length ? 'Partial summary until all choices are valid. ' : ''}Inputs not supplied by parent equations or connections. A block can be partially supplied, so only the remaining fields are listed. This is declaration coverage, not a solvability check.</p>
        {!analysis.inputs.length && !analysis.errors.length && <p>No external input families required.</p>}
        <div className="required-input-grid"><InputGroups items={analysis.inputs} root={root}/></div>
        {analysis.initial.length > 0 && <><h3>{analysis.initial.length} dynamic initial-state families</h3><p>Separate initial profiles for derivative targets when building in dynamic mode.</p><div className="required-input-grid"><InputGroups items={analysis.initial} root={root}/></div></>}
      </section></>}
  </div>;
}
