import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function createPackConsumerFixture() {
  const packageDirectory = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const repositoryDirectory = resolve(packageDirectory, "../..");
  const cliDirectory = resolve(repositoryDirectory, "packages", "cli");
  const vitePluginDirectory = resolve(repositoryDirectory, "packages", "vite");
  const packageManifest = JSON.parse(
    readFileSync(join(packageDirectory, "package.json"), "utf8"),
  );
  const cliManifest = JSON.parse(
    readFileSync(join(cliDirectory, "package.json"), "utf8"),
  );
  const vitePluginManifest = JSON.parse(
    readFileSync(join(vitePluginDirectory, "package.json"), "utf8"),
  );
  const temporaryDirectory = mkdtempSync(
    join(tmpdir(), "relement-pack-consumer-"),
  );

  try {
    const runtimeTarball = join(
      temporaryDirectory,
      `${packageManifest.name.replace(/^@/, "").replace("/", "-")}-${packageManifest.version}.tgz`,
    );
    const cliTarball = join(
      temporaryDirectory,
      `${cliManifest.name.replace(/^@/, "").replace("/", "-")}-${cliManifest.version}.tgz`,
    );
    const vitePluginTarball = join(
      temporaryDirectory,
      `${vitePluginManifest.name.replace(/^@/, "").replace("/", "-")}-${vitePluginManifest.version}.tgz`,
    );
    const packedArtifacts = [];

    for (const [directory, packageName] of [
      [packageDirectory, packageManifest.name],
      [cliDirectory, cliManifest.name],
      [vitePluginDirectory, vitePluginManifest.name],
    ]) {
      const packOutput = execFileSync(
        "npm",
        ["pack", "--json", "--pack-destination", temporaryDirectory],
        { cwd: directory, encoding: "utf8" },
      );
      /** @type {{ files: Array<{ path: string }> }[]} */
      const packedResults = JSON.parse(packOutput);
      packedArtifacts.push({
        packageName,
        files: packedResults[0].files.map(({ path }) => path),
      });
    }

    execFileSync("npm", ["init", "--yes"], {
      cwd: temporaryDirectory,
      stdio: "ignore",
    });
    execFileSync("npm", ["pkg", "set", "type=module"], {
      cwd: temporaryDirectory,
      stdio: "ignore",
    });
    execFileSync(
      "npm",
      [
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        runtimeTarball,
        cliTarball,
        vitePluginTarball,
      ],
      { cwd: temporaryDirectory, stdio: "inherit" },
    );

    const relementBin = join(
      temporaryDirectory,
      "node_modules",
      ".bin",
      "relement",
    );
    execFileSync(relementBin, ["--help"], {
      cwd: temporaryDirectory,
      stdio: "inherit",
    });
    execFileSync(relementBin, ["create", "generated-app"], {
      cwd: temporaryDirectory,
      stdio: "inherit",
    });

    const generatedApp = join(temporaryDirectory, "generated-app");
    const viteConfigPath = join(generatedApp, "vite.config.js");

    return {
      packageDirectory,
      repositoryDirectory,
      temporaryDirectory,
      packedArtifacts,
      generatedApp,
      entryPath: join(generatedApp, "src", "main.tsx"),
      viteConfigPath,
      viteConfigSource: readFileSync(viteConfigPath, "utf8"),
      buildDirectory: join(generatedApp, "dist"),
      relementBin,
      consumerPath: join(temporaryDirectory, "consumer-smoke.tsx"),
      typeScriptCompiler: resolve(
        repositoryDirectory,
        "node_modules",
        ".bin",
        "tsc",
      ),
      cleanup() {
        rmSync(temporaryDirectory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    rmSync(temporaryDirectory, { recursive: true, force: true });
    throw error;
  }
}
