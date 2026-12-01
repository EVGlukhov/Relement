import { defineConfig } from "vite";
import { relementVitePlugin } from "@jgluhov/relement-cli/vite";

export default defineConfig({
  plugins: [relementVitePlugin()],
});
