# One path from a fresh clone: make setup -> make build -> make test -> make demo
# Prerequisites: Node >= 22.12, stellar-cli 30.0.1, Rust 1.95.0 + wasm32v1-none
# (rust-toolchain.toml pins the toolchain), python3. `make prereqs` checks them.
# Override the CLI with STELLAR=/path/to/stellar.

.PHONY: all prereqs setup build test test-rust test-sdk demo demo-cli clean

all: setup build test

prereqs:
	@./scripts/check-prereqs.sh

setup: prereqs
	cd sdk && npm ci

build:
	./scripts/build-fixtures.sh
	./scripts/check-hashes.sh

test: test-rust test-sdk
	python3 scripts/check-guard-imports.py target/wasm32v1-none/release/codepin_guard.wasm \
	  "$$(ls -d $${CARGO_HOME:-$$HOME/.cargo}/registry/src/*/soroban-env-common-28.0.2 | head -1)/env.json"

test-rust:
	cargo test -p codepin-tests -- --test-threads=1

test-sdk:
	cd sdk && npx tsc --noEmit -p . && npm test

# Web playground on http://127.0.0.1:5173. Creates a fresh testnet world per
# visitor (friendbot-funded). No funds or friendbot? Open the recorded run:
# http://127.0.0.1:5173/#recorded (creates nothing).
demo:
	cd sdk && npm run playground

# The same demo as a script: one full B + D scenario on testnet, JSON to stdout.
demo-cli:
	cd sdk && npx tsx playground/run-scenario.ts

clean:
	cargo clean
