#!/bin/sh
# Compiles the game to WebAssembly. Needs Blood 0.0.19+ (https://blood-lang.org) and LLD.
set -e
cd "$(dirname "$0")"
for d in /opt/homebrew/opt/lld@22/bin /opt/homebrew/opt/llvm@22/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
export PATH
BLOOD="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
"$BLOOD" build . --target wasm32-unknown-unknown --emit cdylib -o docs/play/hellhouse.wasm
ls -l docs/play/hellhouse.wasm
