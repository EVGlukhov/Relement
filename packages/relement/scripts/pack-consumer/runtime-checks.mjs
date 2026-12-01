import { cpSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

/**
 * @param {ReturnType<import("./fixture.mjs").createPackConsumerFixture>} fixture
 */
export function verifyRuntimeAndTypes(fixture) {
  cpSync(
    join(fixture.packageDirectory, "fixtures", "consumer-smoke.tsx"),
    fixture.consumerPath,
  );
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      "const api = await import('@jgluhov/relement'); await import('@jgluhov/relement/jsx-runtime'); await import('@jgluhov/relement/internal/css-modules'); if (typeof api.createElement !== 'function') throw new Error('createElement is not exported');",
    ],
    { cwd: fixture.temporaryDirectory, stdio: "inherit" },
  );
  execFileSync(
    fixture.typeScriptCompiler,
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
      fixture.consumerPath,
    ],
    { cwd: fixture.temporaryDirectory, stdio: "inherit" },
  );
}
