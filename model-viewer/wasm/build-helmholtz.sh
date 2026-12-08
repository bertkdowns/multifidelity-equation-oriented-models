#!/usr/bin/env bash
# Build IDAES's Helmholtz external functions as a WebAssembly side module that
# Pyodide can dlopen, and stage it in ../public/wasm/.
#
#   model-viewer/wasm/build-helmholtz.sh
#
# Needs Docker and network access. The result is the same library IDAES
# installs as ~/.idaes/bin/general_helmholtz_external.so: AMPL "imported
# functions" registered through funcadd_ASL. In the browser, POUNCE loads it
# through AMPLFUNC and IDAES loads it through ctypes.
#
# Three pins move together with src/solve/versions.js:
#   * EMSCRIPTEN_VERSION is the emscripten Pyodide itself was built with. A side
#     module built with another version may not load.
#   * IDAES_EXT_TAG is the binary release idaes-pse expects
#     (idaes.config.default_binary_release), so function names and argument
#     orders match the Python side.
#   * ASL_COMMIT is the AMPL solver library the Helmholtz code reads its
#     equation-of-state .nl files with.
#
# -fwasm-exceptions and -sSUPPORT_LONGJMP=wasm match Pyodide's main module: the
# C++ code throws, and ASL uses setjmp/longjmp.
set -euo pipefail

EMSCRIPTEN_VERSION=4.0.9
IDAES_EXT_TAG=3.4.2
ASL_COMMIT=ca98a50b0edd22517cd79be72fc5983ec2a06787

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="${HELMHOLTZ_BUILD_DIR:-$here/build}"
out="$here/../public/wasm"
mkdir -p "$work" "$out"

if [[ ! -d "$work/idaes-ext" ]]; then
  git clone --quiet --depth 1 --branch "$IDAES_EXT_TAG" https://github.com/IDAES/idaes-ext.git "$work/idaes-ext"
fi
if [[ ! -d "$work/asl" ]]; then
  git clone --quiet https://github.com/ampl/asl.git "$work/asl"
  git -C "$work/asl" checkout --quiet "$ASL_COMMIT"
fi

cat > "$work/inner.sh" <<'INNER'
set -euo pipefail
FLAGS="-O2 -fPIC -fwasm-exceptions -sSUPPORT_LONGJMP=wasm"

mkdir -p /work/out/asl && cd /work/out/asl
emcmake cmake /work/asl -DCMAKE_BUILD_TYPE=Release -DBUILD_ASL2_LIB=OFF \
  -DBUILD_ASL_EXAMPLES=OFF -DBUILD_F2C=OFF -DBUILD_CPP=OFF -DBUILD_MT_LIBS=OFF \
  -DUSE_LTO=OFF -DCMAKE_C_FLAGS="$FLAGS" > cmake.log 2>&1 || { tail -40 cmake.log; exit 1; }
emmake make -j"$(nproc)" asl > make.log 2>&1 || { tail -60 make.log; exit 1; }

mkdir -p /work/out/helmholtz && cd /work/out/helmholtz
src=/work/idaes-ext/src/general_helmholtz
for name in read_params phi props sat delta state props_hp props_sp props_up props_tp ampl_wrap; do
  em++ -c $FLAGS -std=c++14 -sUSE_BOOST_HEADERS=1 -I/work/asl/src/solvers -I/work/out/asl/include \
    "$src/$name.cpp" -o "$name.o" 2> "$name.log" || { cat "$name.log"; exit 1; }
done
em++ $FLAGS -sSIDE_MODULE=2 -sEXPORTED_FUNCTIONS=_funcadd_ASL *.o /work/out/asl/lib/libasl.a \
  -o general_helmholtz_external.so
INNER

docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e EM_CACHE=/work/out/emcache \
  -v "$work":/work -w /work "emscripten/emsdk:$EMSCRIPTEN_VERSION" bash inner.sh

cp "$work/out/helmholtz/general_helmholtz_external.so" "$out/general_helmholtz_external.so"
ls -l "$out/general_helmholtz_external.so"
