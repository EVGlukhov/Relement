import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runBuild } from "../../cli/scripts/cli/build.mjs";
import { loadConfig } from "../../cli/scripts/dev-server/load-config.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const config = await loadConfig(resolve(projectRoot, "relement.config.ts"));
const development = process.argv.includes("--dev");
const mode = development ? "development" : "production";
const buildConfig = development ? { ...config, base: "/" } : config;

await runBuild(projectRoot, buildConfig, { mode });
