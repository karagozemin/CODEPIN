import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// Relative URLs, so the build works at any path (Vercel, or a subfolder of a static host).
export default defineConfig({
  base: "./",
  plugins: [react()],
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
