#!/usr/bin/env bash
# Checks the tools a fresh clone needs. Prints what is missing and exits 1.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
ok()  { printf '  ok    %s\n' "$1"; }
bad() { printf '  MISSING %s\n' "$1"; fail=1; }

echo "Prerequisites:"
if command -v node >/dev/null; then
  v=$(node -p 'process.versions.node')
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)' \
    && ok "node $v (>= 22.12)" || bad "node >= 22.12 (found $v)"
else bad "node >= 22.12"; fi
command -v npm >/dev/null && ok "npm $(npm --version)" || bad "npm"

if command -v rustup >/dev/null; then
  ok "rustup ($(rustup --version 2>/dev/null | head -1 | cut -d' ' -f2))"
  # rust-toolchain.toml pins 1.95.0 + wasm32v1-none; rustup installs them on first use.
  rv=$(rustc --version 2>/dev/null | cut -d' ' -f2)
  [ "$rv" = "1.95.0" ] && ok "rustc $rv (from rust-toolchain.toml)" || bad "rustc 1.95.0 (found ${rv:-none}; run: rustup toolchain install 1.95.0 --target wasm32v1-none)"
  rustup target list --installed --toolchain 1.95.0 2>/dev/null | grep -qx wasm32v1-none \
    && ok "target wasm32v1-none" || bad "target wasm32v1-none (run: rustup target add wasm32v1-none --toolchain 1.95.0)"
else bad "rustup (https://rustup.rs)"; fi

# The build CLI must be 27.0.0: stellar-cli writes its own version into each Wasm
# (contractmetav0 "cliver"), so another version gives different hashes from the
# recorded ones and from the contracts deployed on testnet (test log D2.18).
STELLAR=${STELLAR:-stellar}
if command -v "$STELLAR" >/dev/null; then
  sv=$("$STELLAR" --version | head -1 | cut -d' ' -f2)
  [ "$sv" = "27.0.0" ] && ok "stellar-cli $sv (build)" || bad "stellar-cli 27.0.0 for the build (found $sv at $(command -v "$STELLAR")); set STELLAR=/path/to/27.0.0"
else bad "stellar-cli 27.0.0 for the build (cargo install --locked stellar-cli@27.0.0)"; fi
# Optional: stellar-cli >= 30 only for scripts/c3-testnet.sh (CAP-85 CLI operations).
if [ -n "${STELLAR_OPS:-}" ]; then
  ov=$("$STELLAR_OPS" --version | head -1 | cut -d' ' -f2)
  ok "stellar-cli $ov (optional, CAP-85 CLI script; STELLAR_OPS)"
fi
command -v python3 >/dev/null && ok "python3 (guard import check)" || bad "python3"

[ $fail = 0 ] && echo "All prerequisites present." || { echo "Install the missing tools above, then run make again."; exit 1; }
