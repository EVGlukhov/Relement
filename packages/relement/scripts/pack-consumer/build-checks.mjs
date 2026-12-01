import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @param {ReturnType<import("./fixture.mjs").createPackConsumerFixture>} fixture
 */
export function verifyScaffold(fixture) {
  for (const { packageName, files } of fixture.packedArtifacts) {
    assert.ok(
      files.includes("README.md"),
      `${packageName} tarball must include README.md`,
    );
    if (packageName === "@jgluhov/relement-vite") {
      assert.ok(
        files.includes("index.d.ts"),
        "Vite plugin tarball must include its TypeScript declarations",
      );
    }
  }

  assert.ok(existsSync(join(fixture.generatedApp, ".gitignore")));
  assert.ok(existsSync(join(fixture.generatedApp, "README.md")));
  assert.ok(existsSync(join(fixture.generatedApp, ".env.example")));
  assert.ok(
    existsSync(join(fixture.generatedApp, "public", "favicon.svg")),
  );
  assert.match(
    readFileSync(join(fixture.generatedApp, "README.md"), "utf8"),
    /^# generated-app/m,
  );
}

/**
 * @param {ReturnType<import("./fixture.mjs").createPackConsumerFixture>} fixture
 */
export function verifyViteBuild(fixture) {
  writeFileSync(
    join(fixture.generatedApp, ".env"),
    "RELEMENT_TEST_PUBLIC=visible-in-client\nPRIVATE_TEST_SECRET=must-not-be-bundled\n",
  );
  writeFileSync(
    fixture.entryPath,
    `${readFileSync(fixture.entryPath, "utf8")}\nconsole.log(import.meta.env.RELEMENT_TEST_PUBLIC, import.meta.env.PRIVATE_TEST_SECRET);\n`,
  );

  assert.ok(fixture.viteConfigSource.includes("export default defineConfig({"));
  writeFileSync(
    fixture.viteConfigPath,
    fixture.viteConfigSource.replace(
      "export default defineConfig({",
      'export default defineConfig({\n  base: "/app/",',
    ),
  );

  try {
    execFileSync(fixture.relementBin, ["build"], {
      cwd: fixture.generatedApp,
      stdio: "inherit",
    });

    const generatedHtml = readFileSync(
      join(fixture.buildDirectory, "index.html"),
      "utf8",
    );
    const scriptUrl = generatedHtml.match(
      /<script\b[^>]*\bsrc="([^"]+\.js)"/,
    )?.[1];
    const stylesheetUrl = generatedHtml.match(
      /<link\b[^>]*\bhref="([^"]+\.css)"/,
    )?.[1];

    assert.ok(scriptUrl);
    assert.ok(stylesheetUrl);
    assert.ok(scriptUrl.startsWith("/app/"));
    assert.ok(stylesheetUrl.startsWith("/app/"));

    const scriptOutputPath = join(
      fixture.buildDirectory,
      scriptUrl.replace(/^\/app\//, ""),
    );
    const stylesheetOutputPath = join(
      fixture.buildDirectory,
      stylesheetUrl.replace(/^\/app\//, ""),
    );

    assert.ok(existsSync(scriptOutputPath));
    assert.ok(existsSync(stylesheetOutputPath));

    const mainBundle = readFileSync(scriptOutputPath, "utf8");
    assert.match(mainBundle, /border-radius:\s*18px/);
    assert.ok(mainBundle.includes("visible-in-client"));
    assert.ok(!mainBundle.includes("must-not-be-bundled"));
  } finally {
    writeFileSync(fixture.viteConfigPath, fixture.viteConfigSource);
  }

  execFileSync(fixture.relementBin, ["build"], {
    cwd: fixture.generatedApp,
    stdio: "inherit",
  });
}
