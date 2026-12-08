// These pins move together. The POUNCE wheel in public/wheels is built for one
// Pyodide release (its file name carries the emscripten version), and Pyodide
// fixes the Python, numpy, scipy and pydantic versions.
export const PYODIDE_VERSION = '0.28.3';
export const POUNCE_WHEEL = 'pounce_solver-0.20.0-cp39-abi3-emscripten_4_0_9_wasm32.whl';
export const PYODIDE_PACKAGES = ['numpy', 'scipy', 'pandas', 'pydantic', 'networkx', 'micropip', 'ply', 'platformdirs', 'typing-extensions'];
// Pure-Python wheels from PyPI, matching pyproject.toml where it pins them.
export const PYPI_PACKAGES = ['pyomo==6.9.2', 'idaes-pse==2.8.0', 'pyomo-pounce==0.20.0', 'pint', 'flexcache', 'flexparser',
  // ahuora-compounds 0.0.31, which provides ahuora_property_packages. The exact
  // wheel uv.lock pins: the project has no index page on PyPI for micropip to query.
  'https://files.pythonhosted.org/packages/9e/fc/aa6689f0659736d08f7219460876765d06cbfa0f5bede442b77cae21030f/ahuora_compounds-0.0.31-py3-none-any.whl'];
// IDAES's Helmholtz external functions as a WebAssembly side module, built by
// wasm/build-helmholtz.sh for this Pyodide's emscripten. browser_solve.py
// expects it at HELMHOLTZ_PATH.
export const HELMHOLTZ_LIBRARY = 'general_helmholtz_external.so';
export const HELMHOLTZ_PATH = '/home/pyodide/.idaes/bin/general_helmholtz_external.so';
