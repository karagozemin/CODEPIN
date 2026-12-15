#!/usr/bin/env bash
# Rebuilds the guard and the pin exactly as CI does (stellar-cli 30.0.1, Rust
# 1.95.0 from rust-toolchain.toml, SEP-0055 source_repo meta) and compares each
# Wasm hash with the hash of the deployed testnet contract, read from chain.
# A match means the deployed code is this source, without trusting GitHub.
# Usage: make verify-build [STELLAR=/path/to/stellar-30.0.1]
set -euo pipefail
cd "$(dirname "$0")/.."
STELLAR=${STELLAR:-stellar}
NEED=30.0.1
have=$("$STELLAR" --version 2>/dev/null | head -1 | cut -d' ' -f2 || true)
if [ "$have" != "$NEED" ]; then
  echo "verify-build needs stellar-cli $NEED exactly (found: ${have:-none})." >&2
  echo "The CLI writes its version into each Wasm, so another version builds different hashes." >&2
  echo "Get it from https://github.com/stellar/stellar-cli/releases/tag/v$NEED and pass STELLAR=/path/to/stellar." >&2
  exit 2
fi
META=source_repo=github:karagozemin/CODEPIN
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for p in codepin-guard codepin-pin; do
  echo "building $p with stellar-cli $NEED --meta $META"
  if ! "$STELLAR" contract build --package "$p" --profile release --meta "$META" >"$log" 2>&1; then
    cat "$log" >&2
    exit 2
  fi
done
fail=0
for c in guard pin; do
  id=$(python3 -c 'import json,sys; print(json.load(open("deployments/testnet.json"))[sys.argv[1]]["id"])' "$c")
  local_hash=$(shasum -a 256 "target/wasm32v1-none/release/codepin_${c}.wasm" | cut -d' ' -f1)
  chain_hash=$("$STELLAR" contract info hash --contract-id "$id" --network testnet 2>/dev/null | tail -1)
  if [ "$local_hash" = "$chain_hash" ]; then verdict=MATCH; else verdict=MISMATCH; fail=1; fi
  printf '%-5s %s\n  local build: %s\n  on chain:    %s\n  %s\n' "$c" "$id" "$local_hash" "$chain_hash" "$verdict"
done
if [ $fail -eq 0 ]; then
  echo "OK: the deployed guard and pin are byte-identical to this source built with stellar-cli $NEED."
else
  echo "MISMATCH: see above. Check stellar-cli $NEED, Rust 1.95.0 and a clean checkout." >&2
fi
exit $fail
