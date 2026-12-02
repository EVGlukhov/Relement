import { createServer } from "node:http";
import {
  access,
  mkdir,
  readFile,
  readdir,
  stat,
  writeFile,
} from "node:fs/promises";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const resultsDirectory = join(packageRoot, "results");
const appDirectories = {
  relement: join(packageRoot, "dist/relement"),
  signals: join(packageRoot, "dist/signals"),
};
const appNames = Object.keys(appDirectories);
const actions = [
  "create",
  "update",
  "select",
  "swap",
  "remove",
  "append",
  "clear",
];
const warmupIterations = 3;
const measuredIterations = Number.parseInt(
  process.env.SIGNAL_BENCHMARK_RUNS ?? "15",
  10,
);

if (!Number.isInteger(measuredIterations) || measuredIterations < 1) {
  throw new Error("SIGNAL_BENCHMARK_RUNS must be a positive integer.");
}

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
]);

async function assertBuildsExist() {
  for (const [name, directory] of Object.entries(appDirectories)) {
    try {
      await access(join(directory, "index.html"));
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;

      throw new Error(
        `Missing ${name} build at ${directory}. Run "npm run benchmark:signals" to build it.`,
        { cause: error },
      );
    }
  }
}

function startStaticServer() {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const [appName, ...segments] = decodeURIComponent(
        requestUrl.pathname,
      ).split("/").filter(Boolean);
      const root = appDirectories[appName];

      if (!root) {
        response.writeHead(404).end("Unknown benchmark app.");
        return;
      }

      let filePath = resolve(root, ...segments);
      if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
        response.writeHead(403).end("Forbidden.");
        return;
      }

      if ((await stat(filePath)).isDirectory()) {
        filePath = join(filePath, "index.html");
      }

      const body = await readFile(filePath);
      response.writeHead(200, {
        "content-type":
          contentTypes.get(extname(filePath)) ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(body);
    } catch (error) {
      console.error("Signal benchmark server request failed:", error);
      response.writeHead(500).end("Benchmark server error.");
    }
  });

  return new Promise((resolveServer, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Could not determine benchmark server address."));
        return;
      }

      resolveServer({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

async function waitForApp(page, appName, baseUrl) {
  await page.goto(`${baseUrl}/${appName}/`, { waitUntil: "load" });
  await page.waitForFunction(() => window.benchmarkReady === true, null, {
    timeout: 15_000,
  });
}

async function resetApp(page, count) {
  await page.evaluate(async (rowCount) => {
    if (!window.resetBenchmark) {
      throw new Error("Benchmark reset API was not initialized.");
    }

    await window.resetBenchmark(rowCount);
  }, count);
}

async function runAction(page, action) {
  const durationMs = await page.evaluate(async (benchmarkAction) => {
    if (!window.runBenchmark) {
      throw new Error("Benchmark action API was not initialized.");
    }

    const target = document.querySelector("tbody");
    if (!target) throw new Error("Benchmark table body was not found.");

    return new Promise((resolveMutation, rejectMutation) => {
      const start = performance.now();
      const observer = new MutationObserver(() => {
        observer.disconnect();
        clearTimeout(timeout);
        resolveMutation(performance.now() - start);
      });
      const timeout = setTimeout(() => {
        observer.disconnect();
        rejectMutation(
          new Error(`Timed out waiting for the ${benchmarkAction} DOM update.`),
        );
      }, 5000);

      observer.observe(target, {
        attributes: true,
        characterData: true,
        childList: true,
        subtree: true,
      });

      try {
        const result = window.runBenchmark(benchmarkAction);
        if (result && typeof result.then === "function") {
          result.catch((error) => {
            observer.disconnect();
            clearTimeout(timeout);
            rejectMutation(error);
          });
        }
      } catch (error) {
        observer.disconnect();
        clearTimeout(timeout);
        rejectMutation(error);
      }
    });
  }, action);

  const snapshot = await page.evaluate(() => {
    const rows = Array.from(
      document.querySelectorAll("tbody > tr[data-row-id]"),
    );
    const rowIds = rows.map((row) =>
      Number(row.getAttribute("data-row-id")),
    );

    return {
      count: rows.length,
      firstId: rowIds[0] ?? null,
      secondId: rowIds[1] ?? null,
      lastId: rowIds.at(-1) ?? null,
      selectedCount: rows.filter((row) =>
        row.classList.contains("selected"),
      ).length,
      updatedCount: rows.filter((row) =>
        row.getAttribute("data-label")?.endsWith("(updated)"),
      ).length,
    };
  });

  assertActionResult(action, snapshot);
  return durationMs;
}

function assertActionResult(action, snapshot) {
  const expected = {
    create: { count: 1000, firstId: 0 },
    update: { count: 1000, updatedCount: 100 },
    select: { count: 1000, selectedCount: 1 },
    swap: { count: 1000, firstId: 0, secondId: 998 },
    remove: { count: 999, firstId: 1 },
    append: { count: 2000, lastId: 1999 },
    clear: { count: 0 },
  }[action];

  for (const [key, value] of Object.entries(expected)) {
    if (snapshot[key] !== value) {
      throw new Error(
        `${action} produced ${key}=${snapshot[key]}; expected ${value}.`,
      );
    }
  }
}

function summarize(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];

  return {
    medianMs: Number(median.toFixed(3)),
    p95Ms: Number(
      sorted[
        Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)
      ].toFixed(3),
    ),
    samplesMs: values.map((value) => Number(value.toFixed(3))),
  };
}

async function measureHeap(browser, appName, baseUrl) {
  const samples = [];

  for (let iteration = 0; iteration < 7; iteration += 1) {
    const page = await browser.newPage();
    const cdp = await page.context().newCDPSession(page);

    try {
      await waitForApp(page, appName, baseUrl);
      await cdp.send("HeapProfiler.enable");
      await cdp.send("HeapProfiler.collectGarbage");
      const baseline = (await cdp.send("Runtime.getHeapUsage")).usedSize;
      await resetApp(page, 1000);
      await cdp.send("HeapProfiler.collectGarbage");
      const populated = (await cdp.send("Runtime.getHeapUsage")).usedSize;
      samples.push(populated - baseline);
    } finally {
      await cdp.detach();
      await page.close();
    }
  }

  const sorted = samples.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];
  return Math.round(median);
}

async function measureBundle(directory) {
  const files = [];

  async function visit(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const filePath = join(path, entry.name);
      if (entry.isDirectory()) {
        await visit(filePath);
      } else if ([".js", ".css"].includes(extname(entry.name))) {
        files.push(filePath);
      }
    }
  }

  await visit(directory);
  let gzipBytes = 0;
  for (const file of files) gzipBytes += gzipSync(await readFile(file)).byteLength;
  return {
    assetCount: files.length,
    gzipBytes,
    files: files.map((file) => relative(directory, file).split(sep).join("/")),
  };
}

async function main() {
  await assertBuildsExist();
  const { server, baseUrl } = await startStaticServer();
  let browser;

  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await waitForApp(page, "signals", baseUrl);
    const signalSemanticsVerified = await page.evaluate(() => {
      if (!window.verifySignalStrategy) {
        throw new Error("Signal strategy verification was not initialized.");
      }
      return window.verifySignalStrategy();
    });
    if (!signalSemanticsVerified) {
      throw new Error("Signal computed or conditional binding verification failed.");
    }

    const timings = Object.fromEntries(
      appNames.map((name) => [
        name,
        Object.fromEntries(actions.map((action) => [action, []])),
      ]),
    );
    const totalIterations = warmupIterations + measuredIterations;

    for (let iteration = 0; iteration < totalIterations; iteration += 1) {
      const order =
        iteration % 2 === 0
          ? ["relement", "signals"]
          : ["signals", "relement"];

      for (const appName of order) {
        await waitForApp(page, appName, baseUrl);

        for (const action of actions) {
          await resetApp(page, action === "create" ? 0 : 1000);
          const duration = await runAction(page, action);
          if (iteration >= warmupIterations) {
            timings[appName][action].push(duration);
          }
        }
      }
    }

    const results = {};
    for (const appName of appNames) {
      results[appName] = {
        actions: Object.fromEntries(
          Object.entries(timings[appName]).map(([action, values]) => [
            action,
            summarize(values),
          ]),
        ),
        retainedHeapDeltaBytes: await measureHeap(browser, appName, baseUrl),
        bundle: await measureBundle(appDirectories[appName]),
      };
    }

    const report = {
      generatedAt: new Date().toISOString(),
      protocol: {
        rows: 1000,
        warmupIterations,
        measuredIterations,
        order: "alternating app order by iteration",
        timing:
          "JavaScript invocation to first MutationObserver delivery for the tbody DOM update",
        browserVersion: browser.version(),
        signalSemanticsVerified,
        signalPrototype:
          "Handwritten fine-grained signal/computed/effect runtime with direct DOM bindings and keyed row nodes; not compiled JSX or production framework code.",
        memory:
          "V8 heap delta from empty app to 1,000 rows, seven samples per app",
      },
      environment: {
        platform: `${platform()} ${release()}`,
        architecture: arch(),
        nodeVersion: process.version,
        cpu: cpus()[0]?.model ?? "unknown",
        logicalCpuCount: cpus().length,
        totalMemoryBytes: totalmem(),
      },
      results,
    };

    await mkdir(resultsDirectory, { recursive: true });
    const outputPath = join(resultsDirectory, "signal-prototype.json");
    await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Saved signal prototype results to ${outputPath}`);
  } finally {
    await browser?.close();
    await new Promise((resolveClose, reject) =>
      server.close((error) => (error ? reject(error) : resolveClose())),
    );
  }
}

await main();
