import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryDirectory = resolve(packageDirectory, "../..");
const cliDirectory = resolve(repositoryDirectory, "packages", "cli");
const packageManifest = JSON.parse(
  readFileSync(join(packageDirectory, "package.json"), "utf8"),
);
const cliManifest = JSON.parse(
  readFileSync(join(cliDirectory, "package.json"), "utf8"),
);
const temporaryDirectory = mkdtempSync(
  join(tmpdir(), "relement-pack-consumer-"),
);
const runtimeTarball = join(
  temporaryDirectory,
  `${packageManifest.name.replace(/^@/, "").replace("/", "-")}-${packageManifest.version}.tgz`,
);
const cliTarball = join(
  temporaryDirectory,
  `${cliManifest.name.replace(/^@/, "").replace("/", "-")}-${cliManifest.version}.tgz`,
);
const consumerPath = join(temporaryDirectory, "consumer-smoke.tsx");
const typeScriptCompiler = resolve(
  repositoryDirectory,
  "node_modules",
  ".bin",
  "tsc",
);

try {
  for (const [directory, packageName] of [
    [packageDirectory, packageManifest.name],
    [cliDirectory, cliManifest.name],
  ]) {
    const packOutput = execFileSync(
      "npm",
      ["pack", "--json", "--pack-destination", temporaryDirectory],
      { cwd: directory, encoding: "utf8" },
    );
    const packedFiles = JSON.parse(packOutput)[0].files.map(({ path }) => path);
    assert.ok(
      packedFiles.includes("README.md"),
      `${packageName} tarball must include README.md`,
    );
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
    ],
    { cwd: temporaryDirectory, stdio: "inherit" },
  );

  execFileSync(
    join(temporaryDirectory, "node_modules", ".bin", "relement"),
    ["--help"],
    {
      cwd: temporaryDirectory,
      stdio: "inherit",
    },
  );
  execFileSync(
    join(temporaryDirectory, "node_modules", ".bin", "relement"),
    ["create", "generated-app"],
    { cwd: temporaryDirectory, stdio: "inherit" },
  );
  const generatedApp = join(temporaryDirectory, "generated-app");
  const entryPath = join(generatedApp, "src", "main.tsx");
  writeFileSync(
    join(generatedApp, ".env"),
    "RELEMENT_TEST_PUBLIC=visible-in-client\nPRIVATE_TEST_SECRET=must-not-be-bundled\n",
  );
  writeFileSync(
    entryPath,
    `${readFileSync(entryPath, "utf8")}\nconsole.log(import.meta.env.RELEMENT_TEST_PUBLIC, import.meta.env.PRIVATE_TEST_SECRET);\n`,
  );
  const configPath = join(generatedApp, "relement.config.js");
  const configSource = readFileSync(configPath, "utf8");

  assert.ok(configSource.includes('base: "/",'));
  writeFileSync(
    configPath,
    configSource.replace('base: "/",', 'base: "/app/",'),
  );
  assert.ok(
    existsSync(join(temporaryDirectory, "generated-app", ".gitignore")),
  );
  assert.ok(existsSync(join(temporaryDirectory, "generated-app", "README.md")));
  assert.ok(
    existsSync(join(temporaryDirectory, "generated-app", ".env.example")),
  );
  assert.ok(
    existsSync(
      join(temporaryDirectory, "generated-app", "public", "favicon.svg"),
    ),
  );
  assert.match(
    readFileSync(
      join(temporaryDirectory, "generated-app", "README.md"),
      "utf8",
    ),
    /^# generated-app/m,
  );
  execFileSync(
    join(temporaryDirectory, "node_modules", ".bin", "relement"),
    ["build"],
    { cwd: join(temporaryDirectory, "generated-app"), stdio: "inherit" },
  );
  const buildDirectory = join(temporaryDirectory, "generated-app", "dist");
  const generatedHtml = readFileSync(
    join(buildDirectory, "index.html"),
    "utf8",
  );
  assert.ok(existsSync(join(buildDirectory, "assets", "main.js")));
  assert.ok(existsSync(join(buildDirectory, "assets", "main.css")));
  const mainBundle = readFileSync(
    join(buildDirectory, "assets", "main.js"),
    "utf8",
  );
  assert.ok(mainBundle.includes("border-radius:18px"));
  assert.ok(mainBundle.includes("visible-in-client"));
  assert.ok(!mainBundle.includes("must-not-be-bundled"));
  assert.match(
    generatedHtml,
    /<script type="module" src="\/app\/assets\/main\.js"><\/script>/,
  );
  cpSync(
    join(packageDirectory, "fixtures", "consumer-smoke.tsx"),
    consumerPath,
  );
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      "const api = await import('@jgluhov/relement'); await import('@jgluhov/relement/jsx-runtime'); await import('@jgluhov/relement/internal/css-modules'); if (typeof api.createElement !== 'function') throw new Error('createElement is not exported');",
    ],
    { cwd: temporaryDirectory, stdio: "inherit" },
  );
  execFileSync(
    typeScriptCompiler,
    [
      "--noEmit",
      "--strict",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      "--moduleResolution",
      "NodeNext",
      "--lib",
      "ES2022,DOM",
      "--jsx",
      "react-jsx",
      "--jsxImportSource",
      "@jgluhov/relement",
      consumerPath,
    ],
    { cwd: temporaryDirectory, stdio: "inherit" },
  );

  console.log(
    "Packed package runtime, CLI, and TypeScript consumer checks passed.",
  );
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
