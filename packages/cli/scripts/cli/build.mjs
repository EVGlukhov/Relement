import { resolve } from "node:path";
import { build as viteBuild } from "vite";

/**
 * @param {string} projectRoot
 * @param {{ mode?: "development" | "production" }} [options]
 */
export async function runBuild(projectRoot, { mode = "production" } = {}) {
  const root = resolve(projectRoot);

  await viteBuild({
    configFile: resolve(root, "vite.config.js"),
    root,
    mode,
  });
}
