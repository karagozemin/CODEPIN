#!/usr/bin/env bash
# C1/C2/C3 on the public testnet (Protocol 30) with SDK-28-built fixtures.
# Usage: scripts/c3-testnet.sh <funded-testnet-identity>
# Prints every command and its full output (tx hashes are in the CLI output).
set -uo pipefail
cd "$(dirname "$0")/.."
SRC="${1:?identity}"
W=target/wasm32v1-none/release
N=(--source "$SRC" --network testnet)
run() { echo "\$ $*"; "$@" 2>&1; echo "(exit=$?)"; echo; }
last() { "$@" 2>&1 | tee /dev/stderr | tail -1; }

echo "== C3: deploy + invoke"
COMPAT=$(last stellar contract deploy --wasm $W/fx_compat.wasm "${N[@]}")
echo "COMPAT=$COMPAT"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- ping

echo "== C1: executable() and Executable argument"
H1=$(last stellar contract upload --wasm $W/fx_target_v1.wasm "${N[@]}")
H2=$(last stellar contract upload --wasm $W/fx_target_v2.wasm "${N[@]}")
echo "H1=$H1"; echo "H2=$H2"
TARGET=$(last stellar contract deploy --wasm-hash "$H1" "${N[@]}")
echo "TARGET=$TARGET"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$TARGET"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- matches --target "$TARGET" --expected "{\"Wasm\":\"$H1\"}"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- matches --target "$TARGET" --expected "{\"Wasm\":\"$H2\"}"

echo "== C2: CAP-85 ExternalRef"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- publish --tag fleet --wasm_hash "$H1"
CHILD=$(last stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- deploy_ref --tag fleet --salt 0707070707070707070707070707070707070707070707070707070707070707)
CHILD=${CHILD//\"/}
echo "CHILD=$CHILD"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$CHILD"
run stellar contract invoke --id "$CHILD" "${N[@]}" --send=yes -- version
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- publish --tag fleet --wasm_hash "$H2"
run stellar contract invoke --id "$COMPAT" "${N[@]}" --send=yes -- exec_of --target "$CHILD"
run stellar contract invoke --id "$CHILD" "${N[@]}" --send=yes -- version
