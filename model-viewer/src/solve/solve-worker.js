// Runs CPython (Pyodide), Pyomo, IDAES and the POUNCE solver in a worker, so a
// solve never blocks the page. Nothing leaves the tab: the downloads are the
// runtime arriving, not the model being sent anywhere.
import driver from './browser_solve.py?raw';
import { POUNCE_WHEEL, PYODIDE_VERSION, PYPI_PACKAGES, PYODIDE_PACKAGES, HELMHOLTZ_LIBRARY, HELMHOLTZ_PATH } from './versions.js';

const sources = import.meta.glob('../../../src/multifidelity/**/*.{py,json}', { query: '?raw', import: 'default', eager: true });
const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
const post = message => self.postMessage(message);

async function start() {
  post({ type: 'status', text: 'Downloading Python runtime…' });
  const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE_URL}pyodide.mjs`);
  const pyodide = await loadPyodide({ indexURL: PYODIDE_URL });
  pyodide.setStdout({ batched: text => post({ type: 'log', text }) });
  pyodide.setStderr({ batched: text => post({ type: 'log', text }) });
  post({ type: 'status', text: 'Loading numerical packages…' });
  await pyodide.loadPackage(PYODIDE_PACKAGES, { messageCallback: () => {} });
  post({ type: 'status', text: 'Installing Pyomo, IDAES and POUNCE…' });
  pyodide.globals.set('WHEELS', pyodide.toPy([new URL(`${import.meta.env.BASE_URL}wheels/${POUNCE_WHEEL}`, self.location.href).href, ...PYPI_PACKAGES]));
  // deps=False: every runtime dependency is in PYODIDE_PACKAGES already, and
  // the declared ones (matplotlib, sympy, click) are not needed to solve.
  await pyodide.runPythonAsync('import micropip\nawait micropip.install(WHEELS, deps=False)');
  post({ type: 'status', text: 'Loading the model language…' });
  // Without the library, models with Helmholtz property blocks fail at the build stage; the rest still solve.
  const helmholtz = await fetch(new URL(`${import.meta.env.BASE_URL}wasm/${HELMHOLTZ_LIBRARY}`, self.location.href));
  if (helmholtz.ok) {
    pyodide.FS.mkdirTree(HELMHOLTZ_PATH.slice(0, HELMHOLTZ_PATH.lastIndexOf('/')));
    pyodide.FS.writeFile(HELMHOLTZ_PATH, new Uint8Array(await helmholtz.arrayBuffer()));
  }
  for (const [path, text] of Object.entries(sources)) {
    const target = `/app/${path.slice(path.indexOf('multifidelity/'))}`;
    pyodide.FS.mkdirTree(target.slice(0, target.lastIndexOf('/')));
    pyodide.FS.writeFile(target, text);
  }
  pyodide.FS.writeFile('/app/browser_solve.py', driver);
  await pyodide.runPythonAsync('import sys\nsys.path.insert(0, "/app")\nimport browser_solve');
  return pyodide;
}

let runtime;
self.onmessage = async ({ data }) => {
  if (data.type !== 'solve') return;
  try {
    runtime ??= start();
    const pyodide = await runtime;
    post({ type: 'status', text: 'Building and solving…' });
    const solve = pyodide.globals.get('browser_solve').solve_case;
    post({ type: 'result', id: data.id, response: JSON.parse(solve(JSON.stringify(data.request))) });
  } catch (error) {
    runtime = undefined;
    post({ type: 'failure', id: data.id, error: String(error?.message ?? error) });
  }
};
