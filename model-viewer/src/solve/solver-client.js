// One worker at a time: a solve runs synchronously inside it, so cancelling
// means terminating the worker and starting a fresh one on the next solve.
let worker = null, pending = null, nextId = 1;

function stop(reason) {
  worker?.terminate();
  worker = null;
  const waiting = pending;
  pending = null;
  waiting?.reject(Error(reason));
}

export function solveInBrowser(request, { onStatus = () => {}, onLog = () => {} } = {}) {
  if (pending) return Promise.reject(Error('A solve is already running.'));
  if (!worker) {
    worker = new Worker(new URL('./solve-worker.js', import.meta.url), { type: 'module' });
    worker.onerror = event => stop(event.message || 'The solve worker failed to start.');
  }
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending = { resolve, reject };
    worker.onmessage = ({ data }) => {
      if (data.type === 'status') onStatus(data.text);
      else if (data.type === 'log') onLog(data.text);
      else if (data.id === id) {
        pending = null;
        if (data.type === 'result') resolve(data.response);
        else { worker.terminate(); worker = null; reject(Error(data.error)); }
      }
    };
    worker.postMessage({ type: 'solve', id, request });
  });
}

export function cancelSolve() { stop('Solve cancelled.'); }
