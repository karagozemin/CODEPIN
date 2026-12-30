#!/usr/bin/env bash
# Builds the Wasm test fixtures that tests/ embeds with include_bytes!.
# soroban-sdk 28 refuses plain `cargo build` for Wasm; it requires stellar-cli >= 25.2.0.
# Extra arguments go to every `stellar contract build`, e.g. CI passes
#   --meta source_repo=github:karagozemin/CODEPIN   (SEP-0055)
# Any recent CLI works for building and testing. The CLI writes its own version
# into each Wasm, so hashes depend on it: the deployed contracts are the CI-built,
# attested ones (docs/verification.md).
set -euo pipefail
cd "$(dirname "$0")/.."
for p in fx-fleet-publisher fx-fleet-pool fx-fleet-plus codepin-swap codepin-soroswap fx-review-router fx-review-pool fx-review-replacement codepin-guard codepin-pin fx-target-v1 fx-target-v2 fx-masquerade fx-selfupdate-a fx-selfupdate-b fx-compat fx-vault fx-oz-account fx-oz-ed25519-verifier fx-deputy fx-router-v1 fx-router-v2 fx-router-to fx-oz-recipient-guard-policy fx-oz-spending-limit-policy fx-oz-threshold-policy; do
  "${STELLAR:-stellar}" contract build --package "$p" --profile release "$@"
done
ls -l target/wasm32v1-none/release/*.wasm
shasum -a 256 target/wasm32v1-none/release/*.wasm
