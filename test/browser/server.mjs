import { resolve } from "node:path";
import { createHttpServer } from "../../scripts/dev-server/http-server.mjs";
import { loadConfig } from "../../scripts/dev-server/load-config.mjs";

const projectRoot = process.cwd();
const config = await loadConfig(resolve(projectRoot, "relement.config.ts"));
const { server } = createHttpServer(projectRoot, config, { hmr: false });

server.listen(4173, "127.0.0.1");
