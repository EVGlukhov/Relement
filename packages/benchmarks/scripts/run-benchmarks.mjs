import { createServer } from "node:http";
import { access, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";

const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const resultsDirectory = join(packageRoot, "results");
const frameworkNames = ["react", "vue", "angular", "relement"];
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
  process.env.BENCHMARK_RUNS ?? "15",
  10,
);

if (!Number.isInteger(measuredIterations) || measuredIterations < 1) {
  throw new Error("BENCHMARK_RUNS must be a positive integer.");
}

const outputDirectories = {
  react: join(packageRoot, "dist/react"),
  vue: join(packageRoot, "dist/vue"),
  angular: join(packageRoot, "dist/angular/browser"),
  relement: join(packageRoot, "dist/relement"),
};

const contentTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
]);

async function assertBuildsExist() {
  for (const [framework, directory] of Object.entries(outputDirectories)) {
    try {
      await access(join(directory, "index.html"));
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw error;
      }

      throw new Error(
        `Missing production build for ${framework}: ${directory}. Run "npm run build" first.`,
        { cause: error },
      );
    }
  }
}

function startStaticServer() {
  const server = createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const [framework, ...segments] = decodeURIComponent(
        requestUrl.pathname,
      ).split("/").filter(Boolean);
      const root = outputDirectories[framework];

      if (!root) {
        response.writeHead(404).end("Unknown benchmark app.");
        return;
      }

      let filePath = resolve(root, ...segments);

      if (filePath !== root && !filePath.startsWith(`${root}${sep}`)) {
        response.writeHead(403).end("Forbidden.");
        return;
      }

      let body;
      try {
        if ((await stat(filePath)).isDirectory()) {
          filePath = join(filePath, "index.html");
        }

        body = await readFile(filePath);
      } catch (error) {
        if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
          response.writeHead(404).end("Not found.");
          return;
        }

        throw error;
      }

      response.writeHead(200, {
        "content-type":
          contentTypes.get(extname(filePath)) ?? "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(body);
    } catch (error) {
      console.error("Static benchmark server request failed:", error);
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

async function waitForApp(page, framework, baseUrl, search = "") {
  await page.goto(`${baseUrl}/${framework}/${search}`, { waitUntil: "load" });
  await page.waitForFunction(
    () => window.benchmarkReady === true,
    null,
    { timeout: 15_000 },
  );
}

async function runAction(page, action) {
  const durationMs = await page.evaluate(async (benchmarkAction) => {
    if (!window.runBenchmark) {
      throw new Error("Benchmark action API was not initialized.");
    }

    const host = document.querySelector("benchmark-relement");
    const root = host?.shadowRoot ?? document;
    const target = root.querySelector("tbody");

    if (!target) {
      throw new Error("Benchmark table body was not found.");
    }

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
    const host = document.querySelector("benchmark-relement");
    const root = host?.shadowRoot ?? document;
    const rows = Array.from(
      root.querySelectorAll("tbody > tr[data-row-id]"),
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

async function collectActionTimings(
  page,
  framework,
  baseUrl,
  iterations,
  search = "",
) {
  const values = Object.fromEntries(actions.map((action) => [action, []]));

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    await waitForApp(page, framework, baseUrl, search);

    for (const action of actions) {
      await page.evaluate(async (count) => {
        if (!window.resetBenchmark) {
          throw new Error("Benchmark reset API was not initialized.");
        }

        await window.resetBenchmark(count);
      }, action === "create" ? 0 : 1000);

      const duration = await runAction(page, action);
      if (iteration >= warmupIterations) {
        values[action].push(duration);
      }
    }
  }

  return values;
}

function percentile(values, fraction) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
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
    p95Ms: Number(percentile(values, 0.95).toFixed(3)),
    samplesMs: values.map((value) => Number(value.toFixed(3))),
  };
}

async function measureHeapDelta(browser, framework, baseUrl, search = "") {
  const samples = [];

  for (let iteration = 0; iteration < 7; iteration += 1) {
    samples.push(
      await measureHeapSample(browser, framework, baseUrl, search),
    );
  }

  return summarizeHeap(samples);
}

async function measureHeapSample(browser, framework, baseUrl, search = "") {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);

  try {
    await waitForApp(page, framework, baseUrl, search);
    await cdp.send("HeapProfiler.enable");
    const baseline = await readHeap(cdp);

    await page.evaluate(async () => {
      if (!window.resetBenchmark) {
        throw new Error("Benchmark reset API was not initialized.");
      }

      await window.resetBenchmark(1000);
    });
    const populated = await readHeap(cdp);
    return populated - baseline;
  } finally {
    await cdp.detach();
    await page.close();
  }
}

function summarizeHeap(samples) {
  const sorted = samples.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? (sorted[middle - 1] + sorted[middle]) / 2
      : sorted[middle];

  return {
    medianBytes: Math.round(median),
    samplesBytes: samples.map(Math.round),
    source: "Chromium CDP HeapProfiler.collectGarbage + Runtime.getHeapUsage",
  };
}

async function collectRelementMemoComparison(page, browser, baseUrl) {
  const variants = {
    withoutMemo: "?memo=false",
    withMemo: "?memo=true",
  };
  const actionValues = Object.fromEntries(
    Object.keys(variants).map((variant) => [
      variant,
      Object.fromEntries(actions.map((action) => [action, []])),
    ]),
  );
  const heapValues = Object.fromEntries(
    Object.keys(variants).map((variant) => [variant, []]),
  );

  for (
    let iteration = 0;
    iteration < warmupIterations + measuredIterations;
    iteration += 1
  ) {
    const order =
      iteration % 2 === 0
        ? ["withoutMemo", "withMemo"]
        : ["withMemo", "withoutMemo"];

    for (const variant of order) {
      await waitForApp(page, "relement", baseUrl, variants[variant]);

      for (const action of actions) {
        await page.evaluate(async (count) => {
          if (!window.resetBenchmark) {
            throw new Error("Benchmark reset API was not initialized.");
          }

          await window.resetBenchmark(count);
        }, action === "create" ? 0 : 1000);

        const duration = await runAction(page, action);
        if (iteration >= warmupIterations) {
          actionValues[variant][action].push(duration);
        }
      }
    }
  }

  for (let iteration = 0; iteration < 7; iteration += 1) {
    const order =
      iteration % 2 === 0
        ? ["withoutMemo", "withMemo"]
        : ["withMemo", "withoutMemo"];

    for (const variant of order) {
      heapValues[variant].push(
        await measureHeapSample(
          browser,
          "relement",
          baseUrl,
          variants[variant],
        ),
      );
    }
  }

  return {
    component:
      "keyed Row component returning a native tr directly under tbody",
    sameProductionBuild: true,
    order: "alternating variants per iteration",
    withoutMemo: {
      actions: Object.fromEntries(
        Object.entries(actionValues.withoutMemo).map(([action, values]) => [
          action,
          summarize(values),
        ]),
      ),
      retainedHeapDelta: summarizeHeap(heapValues.withoutMemo),
    },
    withMemo: {
      actions: Object.fromEntries(
        Object.entries(actionValues.withMemo).map(([action, values]) => [
          action,
          summarize(values),
        ]),
      ),
      retainedHeapDelta: summarizeHeap(heapValues.withMemo),
    },
  };
}

async function collectRelementRowCreationComparison(page, baseUrl) {
  const variants = {
    functionComponentWithoutHooks: "?rowComponent=true&memo=false",
    functionComponentWithUseState: "?rowComponent=true&memo=false&rowHook=state",
    inlineVNode: "?rowComponent=false&memo=false",
  };
  const values = Object.fromEntries(
    Object.keys(variants).map((variant) => [variant, []]),
  );
  const variantNames = Object.keys(variants);

  for (
    let iteration = 0;
    iteration < warmupIterations + measuredIterations;
    iteration += 1
  ) {
    const order = variantNames.map(
      (_, index) => variantNames[(index + iteration) % variantNames.length],
    );

    for (const variant of order) {
      await waitForApp(page, "relement", baseUrl, variants[variant]);
      await page.evaluate(async () => {
        if (!window.resetBenchmark) {
          throw new Error("Benchmark reset API was not initialized.");
        }

        await window.resetBenchmark(0);
      });

      const duration = await runAction(page, "create");
      if (iteration >= warmupIterations) {
        values[variant].push(duration);
      }
    }
  }

  return {
    sameProductionBuild: true,
    order: "rotating variants per iteration",
    hook: "useState(false) in each row component",
    functionComponentWithoutHooks: summarize(
      values.functionComponentWithoutHooks,
    ),
    functionComponentWithUseState: summarize(
      values.functionComponentWithUseState,
    ),
    inlineVNode: summarize(values.inlineVNode),
  };
}

async function readHeap(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  const usage = await cdp.send("Runtime.getHeapUsage");
  return usage.usedSize;
}

async function listAssets(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listAssets(path)));
    } else if ([".js", ".css"].includes(extname(entry.name))) {
      files.push(path);
    }
  }

  return files;
}

async function measureBundle(directory) {
  const files = await listAssets(directory);
  let rawBytes = 0;
  let gzipBytes = 0;

  for (const file of files) {
    const content = await readFile(file);
    rawBytes += content.byteLength;
    gzipBytes += gzipSync(content).byteLength;
  }

  return {
    assetCount: files.length,
    rawBytes,
    gzipBytes,
    files: files.map((file) => relative(directory, file).split(sep).join("/")),
  };
}

async function readVersions() {
  const packageJson = JSON.parse(
    await readFile(join(packageRoot, "package.json"), "utf8"),
  );
  const relementPackageJson = JSON.parse(
    await readFile(
      resolve(packageRoot, "../relement/package.json"),
      "utf8",
    ),
  );

  return {
    react: {
      react: packageJson.dependencies.react,
      reactDom: packageJson.dependencies["react-dom"],
      vite: packageJson.devDependencies.vite,
    },
    vue: {
      vue: packageJson.dependencies.vue,
      vite: packageJson.devDependencies.vite,
    },
    angular: {
      angular: packageJson.dependencies["@angular/core"],
      angularCli: packageJson.devDependencies["@angular/cli"],
      typescript: packageJson.devDependencies.typescript,
    },
    relement: {
      relement: relementPackageJson.version,
      vite: packageJson.devDependencies.vite,
    },
  };
}

async function main() {
  await assertBuildsExist();
  const { server, baseUrl } = await startStaticServer();
  let browser;

  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const results = [];
    let relementMemoComparison;
    let relementRowCreationComparison;

    for (const framework of frameworkNames) {
      console.log(`Measuring ${framework}...`);
      let actionsSummary;
      let heapDelta;

      if (framework === "relement") {
        relementMemoComparison = await collectRelementMemoComparison(
          page,
          browser,
          baseUrl,
        );
        relementRowCreationComparison =
          await collectRelementRowCreationComparison(page, baseUrl);
        actionsSummary = relementMemoComparison.withMemo.actions;
        heapDelta = relementMemoComparison.withMemo.retainedHeapDelta;
      } else {
        const actionValues = await collectActionTimings(
          page,
          framework,
          baseUrl,
          warmupIterations + measuredIterations,
        );
        heapDelta = await measureHeapDelta(browser, framework, baseUrl);
        actionsSummary = Object.fromEntries(
          Object.entries(actionValues).map(([action, values]) => [
            action,
            summarize(values),
          ]),
        );
      }

      results.push({
        framework,
        versions: (await readVersions())[framework],
        bundle: await measureBundle(outputDirectories[framework]),
        actions: actionsSummary,
        retainedHeapDelta: heapDelta,
      });
    }

    if (!relementMemoComparison) {
      throw new Error("Relement memo comparison result is missing.");
    }

    if (!relementRowCreationComparison) {
      throw new Error("Relement row creation comparison result is missing.");
    }

    const report = {
      generatedAt: new Date().toISOString(),
      protocol: {
        rows: 1000,
        warmupIterations,
        measuredIterations,
        timing: "JavaScript invocation to the first MutationObserver delivery for the DOM update",
        browserVersion: browser.version(),
        memory: "V8 heap delta from a loaded empty app to 1,000 rows, sampled seven times",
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
      relementMemoComparison,
      relementRowCreationComparison,
    };

    await mkdir(resultsDirectory, { recursive: true });
    await writeFile(
      join(resultsDirectory, "benchmark.json"),
      `${JSON.stringify(report, null, 2)}\n`,
    );
    console.log(`Saved results to ${join(resultsDirectory, "benchmark.json")}`);
  } finally {
    await browser?.close();
    await new Promise((resolveClose, reject) =>
      server.close((error) => (error ? reject(error) : resolveClose())),
    );
  }
}

await main();
