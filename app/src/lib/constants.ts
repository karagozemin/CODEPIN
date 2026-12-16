/** Plain values, free of the Stellar SDK, so the entry page loads without it. */
export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const EVIDENCE_URL = "https://karagozemin.github.io/CODEPIN/";
export const REPO_URL = "https://github.com/karagozemin/CODEPIN";

/** Test router code (fixtures/fx-router-v1 and -v2). Anyone can upgrade the router, so the walkthrough can play the attacker. */
export const ROUTER = {
  honest: "17946cea4aa903fed859280613255e75ed7dfe548f452e6dc6303ef701f3fff6",
  malicious: "7350268ae4e9da429992a0cb2e20dd87bf072cdaf8eed4154d983f6d550a1879",
};

export const PAY = { code: "TUSD", decimals: 7 };
export const RECEIVE = { code: "TBND", decimals: 7 };

/** The recorded 2-of-3 treasury run (test log D2.31). */
export const TREASURY = {
  router: "CCHJ3VBNZELCTIMUH56HFNKV4R2QMPCBFMHCNTBAR6JMI4XCIEUVEMFQ",
  replaced: "2da7edff60f17d0ca9ce3b4c545a5a6da8064937f1840d4d1dbfe44521e640d1",
  normal: "921d740b9e1f947cf3567790afd1d2800d9222c9a38ca03394c1c76436038670",
  pinned: "84080dd223ee8e856234717bd54b049495e7bf1d2e49d810953871be0b7dc12b",
};
