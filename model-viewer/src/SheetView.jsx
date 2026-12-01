import React, { useMemo, useRef, useState } from 'react';
import { placeCards, structRows, sheetKey, loadSheetLayout, saveSheetLayout } from './sheet.js';
import { timeDimensionForVariable, timeSeries, plotNumber } from './time-series.js';
import { resultPreview } from './results.js';
import { resourcePreview } from './resources.js';

const ROW = 30, HEAD = 26, SUBHEAD = 22;
const WIDTHS = { inputs: [150, 135, 190], models: [165, 135, 260], outputs: [150, 135, 300] };
const letter = index => String.fromCharCode(65 + index);

function Sparkline({ points }) {
  const values = points.filter(p => Number.isFinite(p.value));
  if (values.length < 2) return null;
  const W = 44, H = 14;
  const t0 = values[0].time, t1 = values.at(-1).time || t0 + 1;
  let lo = Math.min(...values.map(p => p.value)), hi = Math.max(...values.map(p => p.value));
  if (hi === lo) { lo -= 1; hi += 1; }
  const xy = p => [1 + (W - 3) * (p.time - t0) / ((t1 - t0) || 1), 1.5 + (H - 3) * (hi - p.value) / (hi - lo)];
  const last = xy(values.at(-1));
  return <svg className="sheet-spark" viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true">
    <polyline points={values.map(p => xy(p).map(n => n.toFixed(1)).join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/>
    <circle cx={last[0]} cy={last[1]} r="1.8" fill="currentColor"/>
  </svg>;
}

function Value({ path, name, context }) {
  const { results, resources, onInspect } = context;
  const full = [results.prefix, path].filter(Boolean).join('.');
  const variable = results.index.get(full);
  if (variable) {
    const dimension = timeDimensionForVariable(variable, results.timeDomains);
    const points = dimension ? timeSeries(variable, dimension)[0]?.points ?? [] : [];
    const finite = points.filter(p => Number.isFinite(p.value));
    const fixed = variable.entries.every(entry => entry.fixed);
    const text = finite.length > 1 ? plotNumber(finite.at(-1).value) : resultPreview(variable);
    const title = `${fixed ? 'Fixed · ' : ''}${finite.length > 1 ? `last of ${points.length} time points` : 'saved snapshot'} · ${variable.unit} · click for details`;
    return <button className={`sheet-val ${fixed ? 'fixed' : ''}`} title={title} onClick={() => onInspect({ title: name, result: { variable, status: results.status } })}>
      {finite.length > 1 && <Sparkline points={points}/>}<span>{text}</span>
    </button>;
  }
  const records = resources.index.get(full) ?? [];
  if (records.length) return <button className="sheet-val resource" title={`Resource ${records[0].tag} · ${records[0].unit} · click for sources`}
    onClick={() => onInspect({ title: name, variable: { path: full, metadata: {}, records, selectedRecordTag: null } })}><span>{resourcePreview(records[0])}</span></button>;
  return <span className="sheet-val empty">—</span>;
}

function Equation({ row, context }) {
  if (row.equation) {
    const from = row.equation.from ? ` · equation from ${row.equation.from}` : '';
    return <button className={`sheet-c e ${row.equation.from ? 'parent' : ''}`} title={`${row.equation.name}: ${row.equation.text}${from}`}
      onClick={() => context.onInspect({ title: row.equation.name, equation: row.equation.equation })}><span>{row.equation.text}</span></button>;
  }
  if (row.alias) return <div className="sheet-c e alias" title={row.alias}><span>{row.alias}</span></div>;
  if (row.external) {
    const { provider, dependencies } = row.external;
    return <button className="sheet-c e by" title={`Computed by the external provider ${provider}${dependencies.length ? ` from ${dependencies.join(', ')}` : ''}`}
      onClick={() => context.onInspect({ title: row.name, equation: { external: provider, depends_on: dependencies } })}><span>External</span></button>;
  }
  if (row.by) return <div className="sheet-c e by"><span>(determined by {row.by})</span></div>;
  return <div className="sheet-c e"/>;
}

function Struct({ struct, row, column, context, showUnused }) {
  const vars = struct.vars.filter(v => showUnused || v.used);
  const hidden = struct.vars.length - vars.length;
  const style = { gridRow: `${row} / span ${structRows(struct, showUnused)}`, gridColumn: column };
  if (struct.alias) return <div className={`sheet-struct ${struct.direction}`} style={style}>
    <div className="sheet-c n title" style={{ gridRow: 1, gridColumn: '1 / 3' }}><b>{struct.name}</b>&nbsp;· connected</div>
    <div className="sheet-c e alias" style={{ gridRow: 1, gridColumn: 3 }} title={struct.alias}><span>{struct.alias}</span></div>
  </div>;
  return <div className={`sheet-struct ${struct.direction}`} style={style}>
    <div className="sheet-c n title" style={{ gridRow: 1, gridColumn: '1 / -1' }}><b>{struct.name}</b>&nbsp;· {hidden ? `+${hidden} not used here` : struct.direction}</div>
    {vars.map((v, index) => <React.Fragment key={v.name}>
      <div className="sheet-c n" style={{ gridRow: index + 2, gridColumn: 1 }} title={`${v.path}${v.dimensions.length ? `[${v.dimensions.join(', ')}]` : ''}`}><b>{v.name}</b>{v.unit && <span className="u">{v.unit}</span>}</div>
      <div className="sheet-c v" style={{ gridRow: index + 2, gridColumn: 2 }}><Value path={v.path} name={v.name} context={context}/></div>
      <div style={{ gridRow: index + 2, gridColumn: 3, display: 'grid', minWidth: 0 }}><Equation row={v} context={context}/></div>
    </React.Fragment>)}
  </div>;
}

export default function SheetView({ sheet, definitionId, formulation, results, resources, onInspect, onExplore }) {
  const key = sheetKey(definitionId, formulation);
  const [layout, setLayout] = useState(() => loadSheetLayout(key));
  const [drag, setDrag] = useState(null);
  const sheetRef = useRef(null);
  const expanded = layout.expanded ?? {};
  const placed = useMemo(() => placeCards(sheet.cards, layout.cards ?? {}, expanded), [sheet, layout]);
  const context = { results, resources, onInspect };

  function update(next) { setLayout(next); saveSheetLayout(key, next); }
  function toggleUnused(alias) { update({ ...layout, cards: placed.positions, expanded: { ...expanded, [alias]: !expanded[alias] } }); }

  // Columns: A inputs, one or more model columns, outputs last. While a card is
  // dragged an extra model column appears as a drop target.
  const modelColumns = placed.modelColumns + (drag ? 1 : 0);
  const groups = [['inputs', 'inputs'], ...Array.from({ length: modelColumns }, () => ['models', 'models']), ['outputs', 'outputs']];
  const tracks = ['38px', ...groups.flatMap(([kind]) => WIDTHS[kind].map(w => `${w}px`))];
  const groupStart = index => 2 + index * 3;
  const modelWidth = WIDTHS.models.reduce((a, b) => a + b, 0);

  let inputRow = 0, outputRow = 0;
  const inputs = sheet.inputs.map(struct => { const at = inputRow; inputRow += structRows(struct, true); return { struct, at }; });
  const outputs = sheet.outputs.map(struct => { const at = outputRow; outputRow += structRows(struct, true); return { struct, at }; });
  const target = drag ? {
    col: Math.max(0, Math.min(placed.modelColumns, placed.positions[drag.alias].col + Math.round(drag.dx / modelWidth))),
    row: Math.max(0, placed.positions[drag.alias].row + Math.round(drag.dy / ROW)),
  } : null;
  const cardBottom = Math.max(0, ...sheet.cards.map(card => placed.positions[card.alias].row + placed.heights[card.alias]));
  const rows = Math.max(inputRow, outputRow, cardBottom, target ? target.row + placed.heights[drag.alias] : 0) + 2;
  const gridRow = row => row + 3; // two header rows, 1-based

  function startDrag(event, alias) {
    if (event.button !== 0 || event.target.closest('button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ alias, x: event.clientX, y: event.clientY, dx: 0, dy: 0 });
  }
  function moveDrag(event) { if (drag) setDrag({ ...drag, dx: event.clientX - drag.x, dy: event.clientY - drag.y }); }
  function endDrag() {
    if (!drag) return;
    const moved = target && (target.col !== placed.positions[drag.alias].col || target.row !== placed.positions[drag.alias].row);
    if (moved) {
      const next = placeCards(sheet.cards, { ...placed.positions, [drag.alias]: target }, expanded, drag.alias);
      update({ ...layout, cards: next.positions });
    }
    setDrag(null);
  }
  function resetLayout() { update({}); }

  return <div className="sheet-wrap">
    <div className="sheet-tools">
      <span>{sheet.inputs.length} input structs · {sheet.cards.length} models · {sheet.outputs.length} output structs</span>
      <span>{results.index.size ? 'Values from the saved results' : resources.index.size ? 'Values are resource previews' : 'No results or resources loaded'}</span>
      {(layout.cards || layout.expanded) && <button onClick={resetLayout}>Reset layout</button>}
    </div>
    <div className="sheet-scroll">
      <div className="sheet" ref={sheetRef} style={{ gridTemplateColumns: tracks.join(' '), gridTemplateRows: `${HEAD}px ${SUBHEAD}px repeat(${rows}, ${ROW}px)` }}>
        <div className="sheet-corner" style={{ gridRow: '1 / 3' }}/>
        {groups.map(([kind, role], index) => <React.Fragment key={index}>
          <div className={`sheet-colhd ${drag && kind === 'models' && index === modelColumns ? 'drop' : ''}`} style={{ gridColumn: `${groupStart(index)} / span 3` }}><b>{letter(index)}</b><span>{role}</span></div>
          {['name', 'value', 'equation'].map((label, j) => <React.Fragment key={label}>
            <div className={`sheet-subhd ${j === 1 ? 'v' : ''} ${j === 2 ? 'edge' : ''}`} style={{ gridColumn: groupStart(index) + j }}>{label}</div>
            <div className={`sheet-colbg ${j === 2 ? 'edge' : ''}`} style={{ gridColumn: groupStart(index) + j, gridRow: `3 / span ${rows}` }}/>
          </React.Fragment>)}
        </React.Fragment>)}
        {Array.from({ length: rows }, (_, row) => <div key={row} className="sheet-rn" style={{ gridRow: gridRow(row) }}>{row + 1}</div>)}
        {inputs.map(({ struct, at }) => <Struct key={struct.name} struct={struct} row={gridRow(at)} column={`${groupStart(0)} / span 3`} context={context} showUnused/>)}
        {outputs.map(({ struct, at }) => <Struct key={struct.name} struct={struct} row={gridRow(at)} column={`${groupStart(groups.length - 1)} / span 3`} context={context} showUnused/>)}
        {drag && target && <div className="sheet-ghost" style={{ gridColumn: `${groupStart(1 + target.col)} / span 3`, gridRow: `${gridRow(target.row)} / span ${placed.heights[drag.alias]}` }}/>}
        {sheet.cards.map(card => {
          const at = placed.positions[card.alias], show = !!expanded[card.alias];
          const dragging = drag?.alias === card.alias;
          const hidden = card.structs.reduce((sum, s) => sum + (s.alias ? 0 : s.vars.filter(v => !v.used).length), 0);
          let local = 2;
          return <div key={card.alias} className={`sheet-card ${dragging ? 'lifted' : ''}`}
            style={{ gridColumn: `${groupStart(1 + at.col)} / span 3`, gridRow: `${gridRow(at.row)} / span ${placed.heights[card.alias]}`, transform: dragging ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined }}>
            <div className="sheet-card-head" style={{ gridRow: 1 }} onPointerDown={event => startDrag(event, card.alias)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}>
              <span className="grip" title="Drag to move this model" aria-hidden="true">⋮⋮</span>
              <button className="title" disabled={card.unresolved} title={card.unresolved ? 'Generic argument: open a concrete wrapper to resolve it' : `Open ${card.alias}`} onClick={() => onExplore({ child: card.child, title: card.alias })}>{card.alias}</button>
              <span className="type">{card.type}{card.external ? ' · external' : ''}</span>
              {(hidden > 0 || show) && <button className="unused" onClick={() => toggleUnused(card.alias)}>{show ? 'Hide unused' : `+${hidden} unused`}</button>}
              {!card.unresolved && <button className="open" onClick={() => onExplore({ child: card.child, title: card.alias })}>Open ›</button>}
            </div>
            {card.structs.map(struct => { const row = local; local += structRows(struct, show); return <Struct key={struct.name} struct={struct} row={row} column="1 / -1" context={context} showUnused={show}/>; })}
          </div>;
        })}
      </div>
    </div>
    {sheet.warnings.length > 0 && <div className="sheet-warnings">{sheet.warnings.map(w => <p key={w}>{w}</p>)}</div>}
  </div>;
}
