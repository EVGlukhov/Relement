import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const packageRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  root: resolve(packageRoot, "apps/react"),
  plugins: [react()],
  build: {
    outDir: resolve(packageRoot, "dist/react"),
    emptyOutDir: true,
  },
});
