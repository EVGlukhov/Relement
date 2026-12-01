import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { writeFileSync } from "node:fs";

/**
 * @param {ReturnType<import("./fixture.mjs").createPackConsumerFixture>} fixture
 */
export async function verifyPreview(fixture) {
  const previewPort = await findAvailablePort();

  writeFileSync(
    fixture.viteConfigPath,
    fixture.viteConfigSource.replace(
      "plugins:",
      `preview: { host: "127.0.0.1", port: ${previewPort}, strictPort: true },\n  plugins:`,
    ),
  );

  const previewProcess = spawn(fixture.relementBin, ["preview"], {
    cwd: fixture.generatedApp,
    stdio: "ignore",
  });
  const previewExit = new Promise((resolveExit) => {
    previewProcess.once("exit", resolveExit);
  });

  try {
    let response;
    const deadline = Date.now() + 10_000;

    while (Date.now() < deadline) {
      if (previewProcess.exitCode !== null) break;

      response = await fetch(`http://127.0.0.1:${previewPort}/`).catch(
        () => undefined,
      );
      if (response?.ok) break;

      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    }

    assert.equal(response?.status, 200);
    assert.match(await response.text(), /src="\/assets\/[^"]+\.js"/);
  } finally {
    if (previewProcess.exitCode === null) {
      previewProcess.kill("SIGTERM");
    }
    await previewExit;
    writeFileSync(fixture.viteConfigPath, fixture.viteConfigSource);
  }
}

/** @returns {Promise<number>} */
function findAvailablePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.once("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        rejectPort(new Error("Could not determine an available port"));
        return;
      }

      server.close((error) => {
        if (error) rejectPort(error);
        else resolvePort(address.port);
      });
    });
  });
}

/**
 * @param {ReturnType<import("./fixture.mjs").createPackConsumerFixture>} fixture
 */
export async function verifyDevServer(fixture) {
  const devPort = await findAvailablePort();
  writeFileSync(
    fixture.viteConfigPath,
    fixture.viteConfigSource.replace(
      "plugins:",
      `server: { host: "127.0.0.1", port: ${devPort}, strictPort: true },\n  plugins:`,
    ),
  );
  const devProcess = spawn(fixture.relementBin, ["dev"], {
    cwd: fixture.generatedApp,
    stdio: "ignore",
  });
  const devExit = new Promise((resolveExit) => {
    devProcess.once("exit", resolveExit);
  });

  try {
    let response;
    const deadline = Date.now() + 10_000;

    while (Date.now() < deadline) {
      if (devProcess.exitCode !== null) break;

      response = await fetch(`http://127.0.0.1:${devPort}/`).catch(
        () => undefined,
      );
      if (response?.ok) break;

      await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    }

    assert.equal(response?.status, 200);

    const devHtml = await response.text();
    assert.ok(devHtml.includes('id="root"'));

    const devScriptUrl = devHtml.match(/<script\b[^>]*\bsrc="([^"]+)"/)?.[1];
    assert.ok(devScriptUrl);

    const assetResponse = await fetch(
      new URL(devScriptUrl, `http://127.0.0.1:${devPort}`),
    );
    assert.equal(assetResponse.status, 200);
  } finally {
    if (devProcess.exitCode === null) {
      devProcess.kill("SIGTERM");
    }
    await devExit;
    writeFileSync(fixture.viteConfigPath, fixture.viteConfigSource);
  }
}
