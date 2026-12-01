import { fileURLToPath } from "node:url";
import { runBuild } from "../../cli/scripts/cli/build.mjs";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const development = process.argv.includes("--dev");
const mode = development ? "development" : "production";

await runBuild(projectRoot, { mode });
