#!/usr/bin/env bash
# C1/C2/C3 on the public testnet (Protocol 30) with SDK-28-built fixtures.
# Usage: scripts/c3-testnet.sh <funded-testnet-identity>
# Prints every command and its full output (tx hashes are in the CLI output).
set -uo pipefail
cd "$(dirname "$0")/.."
SRC="${1:?identity}"
# CAP-85 (C2) needs stellar-cli >= 30 to decode P30 XDR; override with STELLAR=/path/to/stellar
STELLAR="${STELLAR:-stellar}"
echo "cli: $($STELLAR --version | head -1)"
W=target/wasm32v1-none/release
N=(--source "$SRC" --network testnet)
run() { echo "\$ $*"; "$@" 2>&1; echo "(exit=$?)"; echo; }
last() { "$@" 2>&1 | tee /dev/stderr | tail -1; }

echo "== C3: deploy + invoke"
COMPAT=$(last "$STELLAR" contract deploy --wasm $W/fx_compat.wasm "${N[@]}")
echo "COMPAT=$COMPAT"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- ping

echo "== C1: executable() and Executable argument"
H1=$(last "$STELLAR" contract upload --wasm $W/fx_target_v1.wasm "${N[@]}")
H2=$(last "$STELLAR" contract upload --wasm $W/fx_target_v2.wasm "${N[@]}")
echo "H1=$H1"; echo "H2=$H2"
TARGET=$(last "$STELLAR" contract deploy --wasm-hash "$H1" "${N[@]}")
echo "TARGET=$TARGET"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$TARGET"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- matches --target "$TARGET" --expected "{\"Wasm\":\"$H1\"}"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- matches --target "$TARGET" --expected "{\"Wasm\":\"$H2\"}"

echo "== C2: CAP-85 ExternalRef"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- publish --tag fleet --wasm_hash "$H1"
CHILD=$(last "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- deploy_ref --tag fleet --salt 0707070707070707070707070707070707070707070707070707070707070707)
CHILD=${CHILD//\"/}
echo "CHILD=$CHILD"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$CHILD"
run "$STELLAR" contract invoke --id "$CHILD" "${N[@]}" --send=yes -- version
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- publish --tag fleet --wasm_hash "$H2"
run "$STELLAR" contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$CHILD"
run "$STELLAR" contract invoke --id "$CHILD" "${N[@]}" --send=yes -- version
