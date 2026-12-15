#!/usr/bin/env bash
# Historical check: compares the built Wasm with the hashes recorded on Day 1–2,
# which were built with stellar-cli 27.0.0 (scripts/wasm-hashes-cli27.txt).
# Only a 27.0.0 build matches, because the CLI writes its version into each Wasm.
# Not part of the judge path; the deployed code is verified by attestation instead.
set -euo pipefail
cd "$(dirname "$0")/.."
( cd target/wasm32v1-none/release && shasum -a 256 -c ../../../scripts/wasm-hashes-cli27.txt )
echo "All $(wc -l < scripts/wasm-hashes-cli27.txt | tr -d ' ') Wasm hashes match the CLI 27.0.0 records."
