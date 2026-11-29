import { createHttpServer } from "../../../cli/scripts/dev-server/http-server.mjs";

const projectRoot = process.cwd();
const config = {
  root: ".",
  html: "test/browser/index.html",
  entry: "test/browser/index.html",
  port: 4173,
  base: "/",
};
const { server } = createHttpServer(projectRoot, config, { hmr: false });

server.listen(4173, "127.0.0.1");
