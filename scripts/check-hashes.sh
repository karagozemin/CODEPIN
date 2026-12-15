#!/usr/bin/env bash
# Compares the built Wasm against the recorded hashes (scripts/wasm-hashes.txt,
# the values in docs/test-log.md). Exit 1 on any mismatch or missing file.
set -euo pipefail
cd "$(dirname "$0")/.."
( cd target/wasm32v1-none/release && shasum -a 256 -c ../../../scripts/wasm-hashes.txt )
echo "All $(wc -l < scripts/wasm-hashes.txt | tr -d ' ') Wasm hashes match the recorded values."
