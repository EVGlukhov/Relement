import { readFile } from "node:fs/promises";
import postcss from "postcss";
import postcssModules from "postcss-modules";

const virtualModulePrefix = "\0relement-css-module:";

/** @returns {import("vite").Plugin} */
export function relementVitePlugin() {
  return {
    name: "relement-vite-plugin",
    enforce: "pre",

    config() {
      return {
        oxc: {
          jsx: {
            runtime: "automatic",
            importSource: "@jgluhov/relement",
          },
        },
        envPrefix: "RELEMENT_",
      };
    },

    async resolveId(source, importer) {
      if (!source.split("?", 1)[0].endsWith(".module.css")) return null;

      const resolved = await this.resolve(source, importer, {
        skipSelf: true,
      });
      if (!resolved || resolved.external) return null;

      return `${virtualModulePrefix}${resolved.id.split("?", 1)[0]}.js`;
    },

    async load(id) {
      if (!id.startsWith(virtualModulePrefix)) return null;

      const filePath = id.slice(virtualModulePrefix.length, -".js".length);
      const source = await readFile(filePath, "utf8");
      let classes = {};
      const result = await postcss([
        postcssModules({
          generateScopedName: "[name]__[local]__[hash:base64:5]",
          getJSON(_cssPath, json) {
            classes = json;
          },
        }),
      ]).process(source, { from: filePath });

      this.addWatchFile(filePath);

      return {
        code:
          `import { registerCSSModule } from "@jgluhov/relement/internal/css-modules";\n` +
          `export default registerCSSModule(${JSON.stringify(classes)}, ` +
          `${JSON.stringify(result.css)});\n`,
        map: null,
      };
    },
  };
}
