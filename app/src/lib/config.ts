import { Networks } from "@stellar/stellar-sdk";
import { KNOWN_PIN_WASM, KNOWN_RG_WASM, KNOWN_SL_WASM } from "@codepin/session";
import published from "../../../deployments/testnet.json";
import shared from "../../../deployments/testnet-app.json";

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const EVIDENCE_URL = "https://karagozemin.github.io/CODEPIN/";
export const REPO_URL = "https://github.com/karagozemin/CODEPIN";

/** CI-built, attested CODEPIN contracts. */
export const GUARD = published.guard;
export const PIN = published.pin;
/** OZ policies shared by every account in this app. */
export const RECIPIENT_GUARD = shared.recipientGuard;
export const SPENDING_LIMIT = shared.spendingLimit;

export const CHECK_OPTIONS = {
  pinWasm: [...KNOWN_PIN_WASM],
  recipientGuardWasm: [...KNOWN_RG_WASM],
  spendingLimitWasm: [...KNOWN_SL_WASM],
};

/** smart-account-kit 0.11.1 canonical testnet deployments (its demo/.env.example). */
export const KIT = {
  accountWasm: "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1",
  webauthnVerifier: "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F",
  ed25519Verifier: "CAAVTMCBXEIBPR64EAASKFXERVPYFZA2JYP5A3BG6PESWEFUJX5IHKN4",
};

/** Test router code (fixtures/fx-router-v1 and -v2). Anyone can upgrade the router, so the walkthrough can play the attacker. */
export const ROUTER = {
  honest: "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6",
  malicious: "7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879",
};

export const PAY = { code: "TUSD", decimals: 7 };
export const RECEIVE = { code: "TBND", decimals: 7 };

/** Signed authorizations stay valid for about a day. */
export const SIGNATURE_LEDGERS = 17_280;
export const LEDGER_SECONDS = 5;
