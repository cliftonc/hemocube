#!/bin/sh
# Builds the browser server into build/hemocube.wasm. Apple's clang has no WebAssembly support, so unless
# BLOOD_CC and BLOOD_WASM_LD are set this uses the official wasi-sdk, checked and unpacked in build/.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"
if [ -z "${BLOOD_WASM_LD:-}" ]; then
    case "$(uname -s)-$(uname -m)" in
        Darwin-arm64) name=arm64-macos; sum=257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109;;
        *) echo "wasm.sh: set BLOOD_CC and BLOOD_WASM_LD to a clang and wasm-ld that support wasm32" >&2; exit 2;;
    esac
    f=build/dl/wasi-sdk-35.0-$name.tar.gz
    if [ ! -x build/wasi-sdk/bin/wasm-ld ]; then
        mkdir -p build/dl build/wasi-sdk
        [ -f "$f" ] || { curl -fsSL -o "$f.part" "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/${f##*/}" && mv "$f.part" "$f"; }
        echo "$sum  $f" | shasum -a 256 -c >/dev/null || { echo "wasm.sh: $f is not the expected file; delete it and try again" >&2; exit 1; }
        tar -xzf "$f" -C build/wasi-sdk --strip-components 1
    fi
    export BLOOD_CC="$PWD/build/wasi-sdk/bin/clang" BLOOD_WASM_LD="$PWD/build/wasi-sdk/bin/wasm-ld"
fi
rm -f build/hemocube.wasm
blood build company.web.main --target wasm32-wasip1 --release --opt z -o "$PWD/build/hemocube.wasm"
