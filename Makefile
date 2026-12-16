# One path from a fresh clone: make setup -> make build -> make test -> make demo
# Prerequisites: Node >= 22.12, Rust 1.95.0 + wasm32v1-none (rust-toolchain.toml
# pins it), any recent stellar-cli (>= 25.2.0; CI uses 30.0.1), python3.
# `make prereqs` checks them. Point at a specific CLI with STELLAR=/path/to/stellar.
# Tests don't depend on Wasm hashes. To check the deployed contracts against this
# source, `make verify-build` (needs stellar-cli 30.0.1) or the CI attestations.

.PHONY: all prereqs setup build verify-build check-hashes-cli27 test test-rust test-sdk test-app app demo demo-cli clean

all: setup build test

prereqs:
	@./scripts/check-prereqs.sh

setup: prereqs
	cd sdk && npm ci
	cd app && npm ci

build:
	STELLAR=$${STELLAR:-stellar} ./scripts/build-fixtures.sh

# Rebuild the guard and pin as CI does (stellar-cli 30.0.1 + SEP-0055 meta) and
# compare with the deployed testnet contracts' on-chain Wasm hashes.
verify-build:
	STELLAR=$${STELLAR:-stellar} ./scripts/verify-build.sh

# Historical: only a stellar-cli 27.0.0 build matches the Day 1–2 records.
check-hashes-cli27:
	./scripts/check-hashes.sh

test: test-rust test-sdk test-app
	python3 scripts/check-guard-imports.py target/wasm32v1-none/release/codepin_guard.wasm \
	  "$$(ls -d $${CARGO_HOME:-$$HOME/.cargo}/registry/src/*/soroban-env-common-28.0.2 | head -1)/env.json"

test-rust:
	cargo test -p codepin-tests -- --test-threads=1

test-sdk:
	cd sdk && npx tsc --noEmit -p . && npm test

test-app:
	cd app && npx tsc --noEmit && npm test

# The web app (app/) on http://localhost:5175, against testnet.
app:
	cd app && npm run dev

# Web playground on http://127.0.0.1:5173. Creates a fresh testnet world per
# visitor (friendbot-funded). No funds or friendbot? Open the recorded run:
# http://127.0.0.1:5173/#recorded (creates nothing).
demo:
	cd sdk && npm run playground

# The same demo as a script: one full B + D scenario on testnet, JSON to stdout.
demo-cli:
	@cd sdk && npx tsx playground/run-scenario.ts

clean:
	cargo clean
