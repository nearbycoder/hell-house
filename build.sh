#!/bin/sh
# Compiles the game to WebAssembly. Needs LLD and the Blood version pinned in package.blood (https://blood-lang.org).
set -e
cd "$(dirname "$0")"
for d in /opt/homebrew/opt/lld@22/bin /opt/homebrew/opt/llvm@22/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
export PATH
WANT="$(sed -n 's/^ *toolchain: *"\([^"]*\)".*/\1/p' package.blood)"
[ -n "$WANT" ] || { echo "package.blood has no toolchain pin" >&2; exit 1; }
# Any blood hands over to the pinned one, unless BLOOD_TOOLCHAIN tells it not to. docs/play/hellhouse.wasm is checked in, so don't let that happen.
unset BLOOD_TOOLCHAIN
BLOOD="${BLOOD:-$(command -v blood || echo "$HOME/.blood/bin/blood")}"
GOT="$("$BLOOD" --version | sed -n 's/^blood \([0-9][0-9.]*\).*/\1/p')"
[ "$GOT" = "$WANT" ] || { echo "Needs Blood $WANT, but $BLOOD is ${GOT:-unknown}. Try: blood toolchain install $WANT --no-default" >&2; exit 1; }
"$BLOOD" build . --target wasm32-unknown-unknown --emit cdylib -o docs/play/hellhouse.wasm
ls -l docs/play/hellhouse.wasm
