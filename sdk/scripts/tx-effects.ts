/**
 * What each key testnet transaction must have done, written down from the
 * recorded runs (contract IDs from docs/evidence/*.json), not derived from the
 * transactions being checked. Amounts are in the tokens' smallest unit.
 */
import type { Expected } from "./tx-evidence.js";

const GUARD = "CCOONP6Z6K5426S4GEERMFEWRZ6JTAIMKC6VAAE65YSPDHRGBEL6YKNS";
const PIN = "CAGQ2SONO3NWPKMQ2XJRWRZNHI224FMDNRKLHMCV7LFLCUGYLI2VUV3S";
/** 2-of-3 treasury (treasury-testnet.json). */
const T = { account: "CBGNQKLC6SYA7H56UJTJ5SHEHILPAAY42553PUO7YNMIH77E4KPHTFOX", router: "CCHJ3VBNZELCTIMUH56HFNKV4R2QMPCBFMHCNTBAR6JMI4XCIEUVEMFQ" };
/** Held signature (playground-testnet-ci.json). */
const B = { account: "CC2KFRNXR6UG6BIEBU6EEJRBN4SRJ2R3UMEMZOIJMYKKUEGZPOIH5ECH", router: "CAZ2P4PUQEHYNXVMQTQICXG6XJ6344EZXEDWSZHFOM35TZCZLXGQ42IM" };
/** Session key (d-testnet-ci.json). */
const D = { account: "CBKPGPGGL4C4HYUSIARTIGH4AZV32BXD2H3YJ3V7WE3GRR2PNNEQGDC3", router: "CCC4N7DN6ESSJNFSSLUNBMSFWBSSDHJHMDB6WY2ZY62X62NE6A2NL2TW" };

const guard = { contract: GUARD, code: 1 };
const pin = { contract: PIN, code: 4106 };

export const EFFECTS: Record<string, Expected> = {
  // Treasury: guarded control on R1, guarded after the upgrade, stock after the upgrade
  ecd5ebdcea6f80685f11d8e0acdd7790880b0f8ee0172e69812b9479834c2e46: {
    moves: [
      { asset: "INEKV5", from: T.account, to: T.router, amount: "100" },
      { asset: "OUTEKV5", from: T.router, to: T.account, amount: "200" },
    ],
    called: `${T.router}.swap`,
  },
  "84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b": { moves: [], error: guard, notCalled: `${T.router}.swap` },
  "921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670": {
    moves: [{ asset: "INEKV5", from: T.account, to: T.router, amount: "100" }],
    called: `${T.router}.swap`,
  },
  // Held signature: stock entry with the old footprint, the same entry re-prepared, guarded entry
  "3b4473f86a2d5edb0d9c48e423602dcdf0f55b6c6b89c399bff627fe4ca9ad75": { moves: [], error: { hostText: "trying to access contract code outside of the footprint" } },
  e1e13fe233328617fe5b14debb355a3ea39a30feee9351dc98528d2a165bccb4: {
    moves: [{ asset: "INDSDT", from: B.account, to: B.router, amount: "100" }],
    called: `${B.router}.swap`,
  },
  "8954f0670618a019163601ee349fd415f06fd8505a6259af9d83ba3d0138a28f": { moves: [], error: guard, notCalled: `${B.router}.swap` },
  // R4(B): upgraded target. R5(B): masquerading target (day2-testnet-ci.json)
  c9df80e21a9e7d42492f5d2b383affe7347d4c62161611224e88ee41a23b940d: { moves: [], error: guard, notCalled: "CCOGEZ5YSZ4IEJXOEW2NKVX4I35P5NGIUZKWJMR7MQIP3H44FAJSIOSL.act" },
  "7e9d3dd78ae12b44e5901e636c897f9323677127f039ca64ca96ed135888d5d3": { moves: [], error: guard, notCalled: "CDU5CJGADJONGNPDY26HMZR2RKK5U6A2ZWJPCQHKUGNHOO2BPBUZXBGF.act" },
  // Session key: swap on R1, D4a (upgraded), D4b (masquerading), D4 on a smart-account-kit account
  b37cdb6f78439229ed482ff9b6d461b5c4560a18f9fbc4ce6f48c5c1969c9be2: {
    moves: [
      { asset: "ING7XI", from: D.account, to: D.router, amount: "100" },
      { asset: "OUTG7XI", from: D.router, to: D.account, amount: "200" },
    ],
    called: `${D.router}.swap`,
  },
  "5d9d353ffea909b5b5538e2420a24dc7a85a879143a31b75f3ee26fbb1b9dd0d": { moves: [], error: pin, notCalled: `${D.router}.swap` },
  c91a668fcb9696723717ce67786ebbda80456d91f8afbb60f04d6af1972f4233: { moves: [], error: pin, notCalled: "CCPHJBAWZNVUDHIJRTBGW3GEBPANRVCJBMFLAZVFHOSD3NZCTBKXGMKO.act" },
  "97d73fdb8a97f632a331554a45c7b0e78bd8a258086a20eb83c3d140c3407757": { moves: [], error: pin, notCalled: "CDPEKPKMF6AEZHQH7CV3WRUYN7JS6LKRC5PXLO2IYLMCM5U7AUHBEJV6.swap" },
};
