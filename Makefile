# From a fresh clone, each of these installs or builds what it needs first:
#   make app             the web app; needs only Node
#   make demo            the playground without passkeys; needs all prerequisites
#   make test            every test; needs all prerequisites
#   make verify-onchain  re-checks the testnet evidence; needs only Node
# Prerequisites: Node >= 22.12, Rust 1.95.0 + wasm32v1-none (rust-toolchain.toml
# pins it), any recent stellar-cli (>= 25.2.0; CI uses 30.0.1), python3.
# `make prereqs` checks them. Point at a specific CLI with STELLAR=/path/to/stellar.
# Tests don't depend on Wasm hashes. To check the deployed contracts against this
# source, `make verify-build` (needs stellar-cli 30.0.1) or the CI attestations.

.PHONY: all prereqs setup build verify-build verify-onchain check-hashes-cli27 test test-rust test-sdk test-app app demo demo-cli clean

all: setup build test

# Installed packages, made only when missing or when a lockfile changed.
sdk/node_modules: sdk/package-lock.json
	@cd sdk && npm ci >&2
	@touch $@

app/node_modules: app/package-lock.json
	cd app && npm ci
	@touch $@

# Touched only when every Wasm was built. When a source below is newer, the next
# command that needs the Wasm builds it again, also after a build that stopped halfway.
WASM := target/wasm32v1-none/release/.built
WASM_SRC := $(shell find contracts fixtures -type f \( -name '*.rs' -o -name Cargo.toml \)) \
  Cargo.toml Cargo.lock rust-toolchain.toml scripts/build-fixtures.sh
$(WASM): $(WASM_SRC)
	$(MAKE) prereqs build

prereqs:
	@./scripts/check-prereqs.sh

setup: prereqs
	cd sdk && npm ci
	cd app && npm ci

build:
	STELLAR=$${STELLAR:-stellar} ./scripts/build-fixtures.sh
	@touch $(WASM)

# Rebuild the guard and pin as CI does (stellar-cli 30.0.1 + SEP-0055 meta) and
# compare with the deployed testnet contracts' on-chain Wasm hashes.
verify-build:
	STELLAR=$${STELLAR:-stellar} ./scripts/verify-build.sh

# Re-check the recorded testnet transactions, contracts and attestations. The
# summary goes to the terminal, the full JSON to verify-onchain.out.json.
verify-onchain: sdk/node_modules
	cd sdk && npx tsx scripts/verify-onchain.ts > ../verify-onchain.out.json
	@echo "Everything matched. Details: verify-onchain.out.json"

# Historical: only a stellar-cli 27.0.0 build matches the Day 1–2 records.
check-hashes-cli27:
	./scripts/check-hashes.sh

test: $(WASM) test-rust test-sdk test-app
	python3 scripts/check-guard-imports.py target/wasm32v1-none/release/codepin_guard.wasm \
	  "$$(ls -d $${CARGO_HOME:-$$HOME/.cargo}/registry/src/*/soroban-env-common-28.0.2 | head -1)/env.json"
	python3 scripts/check-guard-imports.py target/wasm32v1-none/release/codepin_swap.wasm \
	  "$$(ls -d $${CARGO_HOME:-$$HOME/.cargo}/registry/src/*/soroban-env-common-28.0.2 | head -1)/env.json"

test-rust: $(WASM)
	cargo test -p codepin-tests -- --test-threads=1

test-sdk: sdk/node_modules
	cd sdk && npx tsc --noEmit -p . && npm test

test-app: app/node_modules
	cd app && npx tsc --noEmit && npm test

# The web app (app/) on http://localhost:5175, against testnet.
app: app/node_modules
	cd app && npm run dev

# Web playground on http://127.0.0.1:5173. Creates a fresh testnet world per
# visitor (friendbot-funded). No funds or friendbot? Open the recorded run:
# http://127.0.0.1:5173/#recorded (creates nothing).
demo: sdk/node_modules $(WASM)
	cd sdk && npm run playground

# The same demo as a script: one full B + D scenario on testnet, JSON to stdout.
demo-cli: sdk/node_modules $(WASM)
	@cd sdk && npx tsx playground/run-scenario.ts

clean:
	cargo clean

.PHONY: review review-json review-mcp reproduce-review
review: sdk/node_modules
	@cd sdk && node --import tsx review/verify.ts >/dev/null
	@echo 'Open http://localhost:5175/#/review'
	$(MAKE) app

review-json: sdk/node_modules
	@cd sdk && node --import tsx review/verify.ts

review-mcp: sdk/node_modules
	@cd sdk && node --import tsx review/client.ts

# CLI 27 local fixtures only. Does not replace the committed run.
reproduce-review: $(WASM)
	CODEPIN_LOCAL_RECORD="$(CURDIR)/target/review.json" cargo test -p codepin-tests --test swap_review -- --test-threads=1
	cmp docs/review/swaps.json target/review.json

.PHONY: verify-v2 verify-v2-live
verify-v2: sdk/node_modules
	@cd sdk && node --import tsx validation/verify.ts

verify-v2-live: sdk/node_modules
	@cd sdk && node --import tsx validation/verify.ts --live

.PHONY: verify-attested verify-deployment
verify-attested: sdk/node_modules
	cd sdk && STELLAR="$(STELLAR)" node --import tsx validation/attested.ts --build
verify-deployment: sdk/node_modules
	cd sdk && node --import tsx validation/attested.ts

.PHONY: fleet-build fleet-testnet
fleet-build:
	@for p in publisher pool plus; do \
	  $(or $(STELLAR),stellar) contract build --package fx-fleet-$$p --profile release --meta source_repo=github:karagozemin/CODEPIN || exit 1; \
	done

fleet-testnet: sdk/node_modules
	@test "$(CONFIRM)" = disposable-testnet || (echo 'Set CONFIRM=disposable-testnet for a fresh public Testnet run'; exit 1)
	$(MAKE) fleet-build
	cd sdk && node --import tsx validation/fleet-run.ts --disposable-testnet

.PHONY: verify-attested-checks
verify-attested-checks: verify-deployment
	cd sdk && node --import tsx validation/attested-checks.ts

.PHONY: fleet verify-fleet verify-fleet-live
fleet: app/node_modules
	@echo 'Open http://localhost:5175/#/fleet'
	cd app && npm run dev -- --open '/#/fleet'
verify-fleet: sdk/node_modules
	cd sdk && node --import tsx validation/verify-fleet.ts
verify-fleet-live: sdk/node_modules
	cd sdk && node --import tsx validation/verify-fleet.ts --live

# One-hop Soroswap checks. These targets submit no transactions.
.PHONY: verify-soroswap-live test-soroswap test-soroswap-local
verify-soroswap-live: sdk/node_modules
	cd sdk && node --import tsx validation/soroswap-run.ts

test-soroswap: sdk/node_modules
	cd sdk && node --import tsx validation/soroswap.ts fetch
	$(MAKE) test-soroswap-local

test-soroswap-local: $(WASM) sdk/node_modules
	CODEPIN_SOROSWAP_VECTOR="$(CURDIR)/target/soroswap/vector.json" cargo test -p codepin-tests --features soroswap --test soroswap -- --test-threads=1 --nocapture
	cd sdk && node --import tsx validation/soroswap.ts compare

.PHONY: benchmark-v2
benchmark-v2: $(WASM)
	cargo test -p codepin-tests --test swap_review matched_swap_benchmark -- --exact --nocapture --test-threads=1

.PHONY: verify-demo
verify-demo: sdk/node_modules
	@cd sdk && node --import tsx validation/verify-demo.ts $(if $(filter 1,$(LIVE)),--live)
