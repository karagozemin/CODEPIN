import { Networks } from "@stellar/stellar-sdk";
import { KNOWN_PIN_WASM, KNOWN_RG_WASM, KNOWN_SL_WASM } from "@codepin/session";
import published from "../../../deployments/testnet.json";
import shared from "../../../deployments/testnet-app.json";

export { EVIDENCE_URL, EXPLORER, PAY, RECEIVE, REPO_URL, ROUTER } from "./constants";
export const RPC_URL = "https://soroban-testnet.stellar.org";
export const PASSPHRASE = Networks.TESTNET;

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


/** Signed authorizations stay valid for about a day. */
export const SIGNATURE_LEDGERS = 17_280;
export const LEDGER_SECONDS = 5;
