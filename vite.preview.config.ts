import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Builds preview/ into plain files that work from any folder, with no server behind them. */
export default defineConfig({
  root: at("preview"),
  base: "./",
  publicDir: at("public"),
  plugins: [
    react(),
    {
      name: "korean-from-google-fonts",
      enforce: "pre",
      resolveId: (id) => (id.endsWith("styles/korean.ts") ? at("preview/korean.ts") : undefined),
    },
  ],
  build: {
    target: "es2022", outDir: at("dist-preview"), emptyOutDir: true, assetsInlineLimit: 0,
    rolldownOptions: { input: [at("preview/index.html"), at("preview/phone.html")] },
  },
});
