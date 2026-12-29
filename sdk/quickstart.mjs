// Offline Testnet example. Public Fleet inputs, no keys or RPC.
import { compareSwap, swapV2 } from "codepin-sdk";

const owner = "CDBRZDFG2Q3PWJMAFUICMZJJUT46MB275PR7SGN4YII5C7GUH6UDC3VP";
const terms = {
  owner, receiver: owner,
  guard: "CB4K4PBLMA2GE6C3KOBR3KI7MWYNXFLX5ST2PN6YO6723IIAGLTA4VT2",
  router: "CDEZPX5GBI7MDD2IIX5YZMT2LYAC4OA3M7MSQYQTHPGHQYIYEIO5YCY6",
  pool: "CC5TPSVNWAFZBWOL5GZ66TVXJXIZMU3LT56KDGUFPXYR5JUDKG47JYAP",
  input: "CAAAXXKAYCJHKZB63AWHYLGRCCOR37DTVNKIPDD6LFTPJRCWFPTCHJCS",
  output: "CC7IMKUMBSSCQSB73C2AGKDW2QIKSLKBBGLGL3CRNSIHCUORKYEDET2G",
  amount: "100", maxDebit: "100", minCredit: "200",
};
const h1 = "da682bf16b93f40b105f667c773c5e316a0540597ea266514609f1e6a8eced37";
const h2 = "664f936fa8a5245fd5fa44df28e19a620745221698c8651442e7db0203a8ef64";
const router = "c933e56c540e4e5db33ff445905a22388d065ca8021d9c9e10a376b471420615";
const draft = swapV2(terms, [
  { address: terms.router, code: router }, { address: terms.pool, code: h1 },
  { address: terms.input, code: "sac" }, { address: terms.output, code: "sac" },
]);
const approval = {
  ...terms, version: 2, pins: draft.selected, network: "Test SDF Network ; September 2015",
  nonce: "7155816276854882593", expiry: 6504752,
};
const before = Object.fromEntries(draft.selected.map(p => [p.address, p.code]));
const changed = compareSwap(approval, { ledger: 6504724, before: { ...before, [terms.pool]: h2 } });
// Hypothetical same-code control. These sample balances are independent of the quote.
const control = compareSwap(approval, {
  ledger: 6504724, before, after: before, start: ["900", "200"], end: ["800", "400"],
});
console.log("Quote 201 OUT, floor 200 OUT:", changed.status, changed.action);
console.log("Unchanged code:", control.status, control.action);
