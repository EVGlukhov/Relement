import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { relementVitePlugin } from "@jgluhov/relement-vite";
import { defineConfig } from "vite";

const packageRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  root: resolve(packageRoot, "apps/relement"),
  plugins: [relementVitePlugin()],
  build: {
    outDir: resolve(packageRoot, "dist/relement"),
    emptyOutDir: true,
  },
});
