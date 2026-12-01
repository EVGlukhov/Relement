import { resolve } from "node:path";
import { createServer } from "vite";

/** @param {string} projectRoot */
export async function runDev(projectRoot) {
  const root = resolve(projectRoot);
  const server = await createServer({
    configFile: resolve(root, "vite.config.js"),
  });

  await server.listen();
  server.printUrls();

  /** @type {Promise<void>} */
  const stopped = new Promise((resolveStop, rejectStop) => {
    let stopping = false;

    const shutdown = () => {
      if (stopping) return;
      stopping = true;

      process.off("SIGINT", shutdown);
      process.off("SIGTERM", shutdown);
      void server.close().then(resolveStop, rejectStop);
    };

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });

  await stopped;
}
