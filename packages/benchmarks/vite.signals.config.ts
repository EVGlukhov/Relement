import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const packageRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  root: resolve(packageRoot, "apps/signals"),
  build: {
    outDir: resolve(packageRoot, "dist/signals"),
    emptyOutDir: true,
  },
});
