# Framework benchmarks

This workspace compares production builds of React, Vue, Angular, and Relement
with the same 1,000-row table and the same sequence of updates. It includes
framework-appropriate optimizations and records the exact versions, browser,
host, and measured samples with each run.

## Run

From the repository root:

```sh
npm run benchmark
```

The command builds all four apps, runs the browser measurements in headless
Chromium, writes `results/benchmark.json`, and regenerates the SVG charts used
by [`ARTICLE.md`](./ARTICLE.md). Set `BENCHMARK_RUNS` to change the number of
measured repetitions; three warm-up repetitions are always performed:

```sh
BENCHMARK_RUNS=30 npm run benchmark
```

The article tables are a snapshot of the checked-in result. If you rerun on a
different machine or with a different number of repetitions, review the tables
before publishing.

Playwright's Chromium browser must be installed. If needed, install the browser
with `npx playwright install chromium`.

## Signal renderer prototype

Run a separate side-by-side experiment of the current Relement renderer and a
small direct-DOM signal prototype:

```sh
npm run benchmark:signals
```

The prototype report is written to `results/signal-prototype.json`. It uses the
same 1,000-row workload, but its handwritten signal runtime is an architectural
proof of concept, not a production signal implementation or compiled JSX.

## Workload and reported metrics

Each app renders the same table and supports these operations:

1. Create 1,000 rows from an empty table.
2. Update every tenth row.
3. Select row 500.
4. Swap rows at indexes 1 and 998.
5. Remove the first row.
6. Append 1,000 rows to the existing 1,000.
7. Clear the table.

The runner checks row counts, changed labels, selection, and row order after
each operation. Operation time is measured from the call to the app's action
API until the first `MutationObserver` notification for the table DOM. This
captures framework work through DOM mutation, but not style/layout, paint, or
input-to-photon latency. Results include median and p95 over repeated runs.

Bundle size is the sum of the individually gzipped production JavaScript and
CSS assets; HTML is excluded. The memory estimate is the change in V8 heap
usage reported by Chromium's DevTools Protocol from a loaded empty app to 1,000
rows, after explicit garbage collection. It is sampled seven times and is not
total process or native DOM memory.

## Optimizations used

- **React:** production Vite build, keyed rows, `memo` row component, and a
  stable selection callback.
- **Vue:** production compiler, keyed `v-for`, `shallowRef` state, and
  `v-memo` for unchanged rows.
- **Angular:** production AOT build, signals, `OnPush` row components, and
  `@for` with `track`.
- **Relement:** production Vite build, keyed child reconciliation, hooks, and
  an optional `memo` wrapper around a row component that returns a native
  `<tr>`. Function components render directly into their parent DOM; only the
  benchmark app mounts into a regular light-DOM element, matching the other
  benchmark apps.

The original no-memo report is preserved at
[`results/benchmark-without-memo.json`](./results/benchmark-without-memo.json)
as a historical baseline from the previous renderer architecture. The current
report includes a paired `relementMemoComparison` using the same production
build and native row component for both variants; only `memo` differs.

These are deliberately small client-side microbenchmarks, not a universal
framework ranking. See the article for the environment, results, and caveats.
