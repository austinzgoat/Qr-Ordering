import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const korean: Plugin = {
  name: "korean-from-google-fonts",
  enforce: "pre",
  resolveId: (id) => (id.endsWith("styles/korean.ts") ? at("preview/korean.ts") : undefined),
};

/** The line above the staff screens takes some of the height they count on. */
const roomForStrip: Plugin = {
  name: "room-for-the-strip",
  enforce: "pre",
  transform: {
    filter: { id: /src\/staff\/.*\.css$/ },
    handler: (code) => code.replaceAll("100dvh", "calc(100dvh - var(--strip))").replaceAll("top: 0;", "top: var(--strip);"),
  },
};

const standIn = (name: string) => at(`preview/staff/server/${name}.ts`);

/**
 * Builds the previews into plain files that work from any folder, with no server behind them: the customer pages into
 * dist-preview, and with `--mode staff` the staff screens, with a customer page connected to them, into dist-preview-staff.
 */
export default defineConfig(({ mode }) => {
  const staff = mode === "staff";
  return {
    root: at(staff ? "preview/staff" : "preview"),
    base: "./",
    publicDir: at("public"),
    plugins: [react(), korean, ...(staff ? [roomForStrip] : [])],
    ...(staff && {
      // The QR codes and invitations in the preview are samples. SITE is the address they start with.
      define: { "location.origin": JSON.stringify(process.env.SITE ?? "https://restaurant.example") },
      resolve: {
        alias: {
          "node:sqlite": standIn("sqlite"), "node:crypto": standIn("crypto"), "hono/cookie": standIn("cookie"),
          "node:fs/promises": standIn("files"), "node:fs": standIn("files"), "node:path": standIn("files"),
          // Without WebAssembly, which not every place that shows the preview allows.
          "sql.js": "sql.js/dist/sql-asm.js",
        },
      },
    }),
    build: {
      target: "es2022", outDir: at(staff ? "dist-preview-staff" : "dist-preview"), emptyOutDir: true, assetsInlineLimit: 0,
      rolldownOptions: { input: (staff ? ["staff/index.html", "staff/guest.html"] : ["index.html", "phone.html"]).map((page) => at(`preview/${page}`)) },
    },
  };
});
