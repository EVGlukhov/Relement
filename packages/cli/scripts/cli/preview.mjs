import { access } from "node:fs/promises";
import { resolve } from "node:path";
import { preview } from "vite";

/** @param {string} projectRoot */
export async function runPreview(projectRoot) {
  const root = resolve(projectRoot);

  try {
    await access(resolve(root, "dist/index.html"));
  } catch {
    throw new Error('No production build found. Run "relement build" first.');
  }

  const server = await preview({
    configFile: resolve(root, "vite.config.js"),
  });

  server.printUrls();

  /** @type {Promise<void>} */
  const stopped = new Promise((resolveStop, rejectStop) => {
    let stopping = false;

    const shutdown = () => {
      if (stopping) return;
      stopping = true;

      process.off("SIGINT", shutdown);
      process.off("SIGTERM", shutdown);

      if (!server.httpServer.listening) {
        resolveStop();
        return;
      }

      void server.httpServer.close((error) => {
        if (error) rejectStop(error);
        else resolveStop();
      });
    };

    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  });

  await stopped;
}
