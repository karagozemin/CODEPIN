#!/usr/bin/env bash
# rustfmt over every workspace package except the verbatim OpenZeppelin copies
# (fixtures/fx-oz-*), which must stay byte-identical to upstream (AGENTS.md).
# Usage: scripts/fmt.sh          format
#        scripts/fmt.sh --check  check only (CI)
set -euo pipefail
cd "$(dirname "$0")/.."
pkgs=$(cargo metadata --no-deps --format-version 1 \
  | python3 -c 'import json,sys; print(" ".join(p["name"] for p in json.load(sys.stdin)["packages"] if not p["name"].startswith("fx-oz-")))')
args=()
for p in $pkgs; do args+=(-p "$p"); done
cargo fmt "${args[@]}" "$@"
