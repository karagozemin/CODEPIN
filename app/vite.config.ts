import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Only in builds: the dev server injects styles inline, which this policy blocks.
const CSP = "default-src 'self'; connect-src 'self' https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org https://api.github.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Relative URLs, so the build works at any path (Vercel, or a subfolder of a static host).
export default defineConfig({
  base: "./",
  plugins: [react(), { name: "csp", apply: "build", transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }] }],
  resolve: {
    // The CODEPIN SDK is compiled from source; it must share the app's copy of stellar-sdk.
    dedupe: ["@stellar/stellar-sdk"],
    alias: {
      "@codepin": here("../sdk/src"),
      buffer: here("./node_modules/buffer/index.js"),
    },
  },
  define: { global: "globalThis" },
  server: { fs: { allow: [here("..")] } },
  build: { target: "es2022", modulePreload: { polyfill: false }, chunkSizeWarningLimit: 2500 },
});
