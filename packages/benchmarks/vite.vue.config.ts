import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

const packageRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  root: resolve(packageRoot, "apps/vue"),
  plugins: [vue()],
  build: {
    outDir: resolve(packageRoot, "dist/vue"),
    emptyOutDir: true,
  },
});
