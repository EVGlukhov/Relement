import { createServer } from "vite";

const projectRoot = process.cwd();
const server = await createServer({
  configFile: false,
  root: projectRoot,
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});

await server.listen();
server.printUrls();

await new Promise((resolveStop, rejectStop) => {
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
