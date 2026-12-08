import React, { useEffect, useRef, useState } from 'react';
import { parseWorkspace } from './workspace.js';
import { solveInBrowser, cancelSolve } from './solve/solver-client.js';
import { reusableParameters, solveRequest, describeResponse } from './solve-request.js';

export default function SolvePanel({ root, model_document, resources, results, problems = [], onSolved }) {
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const [outcome, setOutcome] = useState(null);
  const [log, setLog] = useState('');
  const [reuse, setReuse] = useState(true);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  useEffect(() => { setOutcome(null); setLog(''); setStatus(''); }, [root]);
  const saved = reusableParameters(root, model_document, results);
  const blocked = problems.length ? 'Fix the model selection errors first.' : !resources?.length ? 'Load resources to solve this model.' : '';
  async function run() {
    setRunning(true); setOutcome(null); setLog(''); setStatus('Starting…');
    const lines = [];
    try {
      const response = await solveInBrowser(
        solveRequest({ root, model_document, resources, parameters: reuse ? saved : null }),
        { onStatus: text => mounted.current && setStatus(text), onLog: text => { lines.push(text); if (mounted.current) setLog(lines.join('\n')); } });
      if (!mounted.current) return;
      const described = describeResponse(response);
      if (response.workspace) onSolved(parseWorkspace(JSON.stringify(response.workspace)));
      setOutcome(response.workspace && !described.ok ? { ...described, text: `${described.text} The unconverged values are loaded as results.` } : described);
      if (response.traceback) setLog([...lines, response.traceback].join('\n'));
    } catch (error) { if (mounted.current) setOutcome({ ok: false, text: error.message }); }
    finally { if (mounted.current) { setRunning(false); setStatus(''); } }
  }
  return <section className="workspace-files solve-panel" aria-label="Solve in browser">
    <div className="workspace-file-actions">
      <button className="workspace-open" disabled={running || !!blocked} onClick={run}>{running ? 'Solving…' : 'Solve in browser'}</button>
      {running && <button className="workspace-open" onClick={cancelSolve}>Cancel</button>}
    </div>
    {saved && <label className="solve-reuse"><input type="checkbox" checked={reuse} disabled={running} onChange={event => setReuse(event.target.checked)}/>Reuse parameters from loaded results</label>}
    <p>{blocked || (running ? status : 'Steady solve with POUNCE, run in this tab. The first run downloads about 40 MB.')}</p>
    {outcome && <p className={outcome.ok ? 'solve-ok' : 'upload-error'} role={outcome.ok ? 'status' : 'alert'}>{outcome.text}</p>}
    {log && <details><summary>Solver log</summary><pre className="solve-log">{log}</pre></details>}
  </section>;
}
