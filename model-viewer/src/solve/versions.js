// These pins move together. The POUNCE wheel in public/wheels is built for one
// Pyodide release (its file name carries the emscripten version), and Pyodide
// fixes the Python, numpy, scipy and pydantic versions.
export const PYODIDE_VERSION = '0.28.3';
export const POUNCE_WHEEL = 'pounce_solver-0.20.0-cp39-abi3-emscripten_4_0_9_wasm32.whl';
export const PYODIDE_PACKAGES = ['numpy', 'scipy', 'pandas', 'pydantic', 'networkx', 'micropip', 'ply', 'platformdirs', 'typing-extensions'];
// Pure-Python wheels from PyPI, matching pyproject.toml where it pins them.
export const PYPI_PACKAGES = ['pyomo==6.9.2', 'idaes-pse==2.8.0', 'pyomo-pounce==0.20.0', 'pint', 'flexcache', 'flexparser'];
