import { defineConfig } from "vite";
import { relementVitePlugin } from "@jgluhov/relement-vite";

export default defineConfig(({ mode }) => ({
  base: mode === "development" ? "/" : "/Relement/",
  plugins: [relementVitePlugin()],
}));
