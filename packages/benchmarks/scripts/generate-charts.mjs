import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
const report = JSON.parse(
  await readFile(join(packageRoot, "results/benchmark.json"), "utf8"),
);
const relementMemoComparison = report.relementMemoComparison;
const outputDirectory = join(packageRoot, "article/assets");
const colors = {
  react: "#087ea4",
  vue: "#42b883",
  angular: "#dd0031",
  relement: "#6f42c1",
};
const labels = {
  react: "React",
  vue: "Vue",
  angular: "Angular",
  relement: "Relement (memo)",
};
const actionLabels = {
  create: "Создание 1 000 строк",
  update: "Обновление каждой 10-й строки",
  select: "Выбор строки",
  swap: "Перестановка строк",
  remove: "Удаление первой строки",
  append: "Добавление 1 000 строк",
  clear: "Очистка таблицы",
};

function escapeXml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function svgDocument(width, height, content, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">
  <title id="title">${escapeXml(title)}</title>
  <desc id="description">График построен из результатов production-бенчмарка.</desc>
  <style>text{font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;fill:#24292f}.muted{fill:#57606a}.grid{stroke:#d8dee4;stroke-width:1}</style>
  <rect width="100%" height="100%" fill="#fff"/>
  ${content}
</svg>
`;
}

function saveChart(filename, width, height, content, title) {
  return writeFile(
    join(outputDirectory, filename),
    svgDocument(width, height, content, title),
  );
}

const chartWidth = 1080;
const left = 250;
const right = 140;
const plotWidth = chartWidth - left - right;
const actionEntries = Object.entries(actionLabels);
const frameworkOrder = ["react", "vue", "angular", "relement"];
const maxActionMs = Math.max(
  ...report.results.flatMap((result) =>
    Object.values(result.actions).map((value) => value.p95Ms),
  ),
);
const actionAxisMax = Math.max(5, Math.ceil(maxActionMs / 5) * 5);
const actionHeight = 150 + actionEntries.length * 86;
const actionParts = [
  `<text x="${left}" y="32" font-size="15" font-weight="600">Время от запуска операции до DOM commit, мс</text>`,
];

for (let tick = 0; tick <= actionAxisMax; tick += 5) {
  const x = left + (tick / actionAxisMax) * plotWidth;
  actionParts.push(
    `<line class="grid" x1="${x}" y1="62" x2="${x}" y2="${actionHeight - 36}"/>`,
    `<text class="muted" x="${x}" y="54" text-anchor="middle" font-size="12">${tick}</text>`,
  );
}

actionEntries.forEach(([action, label], actionIndex) => {
  const baseY = 84 + actionIndex * 86;
  actionParts.push(
    `<text x="16" y="${baseY + 27}" font-size="13" font-weight="600">${escapeXml(label)}</text>`,
  );

  frameworkOrder.forEach((framework, frameworkIndex) => {
    const result = report.results.find((item) => item.framework === framework);
    const value = result.actions[action].medianMs;
    const width = (value / actionAxisMax) * plotWidth;
    const y = baseY + frameworkIndex * 15;
    actionParts.push(
      `<rect x="${left}" y="${y}" width="${width}" height="11" rx="3" fill="${colors[framework]}"/>`,
      `<text class="muted" x="${left + width + 6}" y="${y + 10}" font-size="11">${value.toFixed(2)}</text>`,
    );
  });
});

frameworkOrder.forEach((framework, index) => {
  const x = left + index * 190;
  actionParts.push(
    `<rect x="${x}" y="${actionHeight - 23}" width="12" height="12" rx="2" fill="${colors[framework]}"/>`,
    `<text x="${x + 18}" y="${actionHeight - 12}" font-size="12">${labels[framework]}</text>`,
  );
});

const comparisonMax = Math.max(
  ...actionEntries.flatMap(([action]) => {
    return [
      relementMemoComparison.withoutMemo.actions[action].medianMs,
      relementMemoComparison.withMemo.actions[action].medianMs,
    ];
  }),
);
const comparisonAxisMax = Math.max(5, Math.ceil(comparisonMax / 5) * 5);
const comparisonHeight = 150 + actionEntries.length * 82;
const comparisonLeft = 250;
const comparisonWidth = chartWidth - comparisonLeft - right;
const comparisonParts = [
  `<text x="${comparisonLeft}" y="32" font-size="15" font-weight="600">Relement: одинаковый component-host без memo и с memo, мс</text>`,
];

for (let tick = 0; tick <= comparisonAxisMax; tick += 5) {
  const x = comparisonLeft + (tick / comparisonAxisMax) * comparisonWidth;
  comparisonParts.push(
    `<line class="grid" x1="${x}" y1="62" x2="${x}" y2="${comparisonHeight - 36}"/>`,
    `<text class="muted" x="${x}" y="54" text-anchor="middle" font-size="12">${tick}</text>`,
  );
}

actionEntries.forEach(([action, label], index) => {
  const baseY = 84 + index * 82;
  const baselineValue =
    relementMemoComparison.withoutMemo.actions[action].medianMs;
  const memoValue = relementMemoComparison.withMemo.actions[action].medianMs;
  const baselineWidth = (baselineValue / comparisonAxisMax) * comparisonWidth;
  const memoWidth = (memoValue / comparisonAxisMax) * comparisonWidth;

  comparisonParts.push(
    `<text x="16" y="${baseY + 28}" font-size="13" font-weight="600">${escapeXml(label)}</text>`,
    `<text class="muted" x="170" y="${baseY + 14}" font-size="11">Без memo</text>`,
    `<rect x="${comparisonLeft}" y="${baseY + 4}" width="${baselineWidth}" height="12" rx="3" fill="#8c959f"/>`,
    `<text class="muted" x="${comparisonLeft + baselineWidth + 6}" y="${baseY + 14}" font-size="11">${baselineValue.toFixed(2)}</text>`,
    `<text class="muted" x="170" y="${baseY + 32}" font-size="11">С memo</text>`,
    `<rect x="${comparisonLeft}" y="${baseY + 22}" width="${memoWidth}" height="12" rx="3" fill="${colors.relement}"/>`,
    `<text class="muted" x="${comparisonLeft + memoWidth + 6}" y="${baseY + 32}" font-size="11">${memoValue.toFixed(2)}</text>`,
  );
});

const bundleMax = Math.max(...report.results.map((item) => item.bundle.gzipBytes));
const bundleAxisMax = Math.ceil(bundleMax / 10_000) * 10_000;
const bundleHeight = 390;
const bundleParts = [
  `<text x="74" y="34" font-size="15" font-weight="600">Передаваемые JS + CSS assets, gzip, КБ</text>`,
];

for (let tick = 0; tick <= bundleAxisMax; tick += 10_000) {
  const x = 74 + (tick / bundleAxisMax) * 830;
  bundleParts.push(
    `<line class="grid" x1="${x}" y1="66" x2="${x}" y2="330"/>`,
    `<text class="muted" x="${x}" y="56" text-anchor="middle" font-size="12">${Math.round(tick / 1000)}</text>`,
  );
}

report.results.forEach((result, index) => {
  const y = 90 + index * 58;
  const value = result.bundle.gzipBytes;
  const width = (value / bundleAxisMax) * 830;
  bundleParts.push(
    `<text x="16" y="${y + 19}" font-size="13" font-weight="600">${labels[result.framework]}</text>`,
    `<rect x="74" y="${y}" width="${width}" height="26" rx="4" fill="${colors[result.framework]}"/>`,
    `<text x="${Math.min(74 + width + 8, 970)}" y="${y + 18}" font-size="12">${(value / 1000).toFixed(1)} КБ</text>`,
  );
});

bundleParts.push(
  `<text class="muted" x="16" y="360" font-size="12">Сумма gzip-размеров каждого production JS/CSS-файла; HTML не включён.</text>`,
);

const heapValues = report.results.map(
  (result) => result.retainedHeapDelta.medianBytes,
);
const heapUnavailable = heapValues.some((value) => value === null);
const heapHeight = 390;
const heapParts = [
  `<text x="74" y="34" font-size="15" font-weight="600">Изменение usedJSHeapSize: пустое приложение → 1 000 строк, МиБ</text>`,
];

if (heapUnavailable) {
  heapParts.push(
    `<text x="24" y="100" font-size="14">Chromium не предоставил измерение памяти для всех приложений; сравнение не строится.</text>`,
  );
} else {
  const maximum = Math.max(...heapValues);
  const axisMax = Math.max(1, Math.ceil(maximum / 1_048_576));

  for (let tick = 0; tick <= axisMax; tick += 1) {
    const x = 74 + (tick / axisMax) * 830;
    heapParts.push(
      `<line class="grid" x1="${x}" y1="66" x2="${x}" y2="330"/>`,
      `<text class="muted" x="${x}" y="56" text-anchor="middle" font-size="12">${tick}</text>`,
    );
  }

  report.results.forEach((result, index) => {
    const y = 90 + index * 58;
    const value = result.retainedHeapDelta.medianBytes;
    const mib = value / 1_048_576;
    const width = (mib / axisMax) * 830;
    heapParts.push(
      `<text x="16" y="${y + 19}" font-size="13" font-weight="600">${labels[result.framework]}</text>`,
      `<rect x="74" y="${y}" width="${width}" height="26" rx="4" fill="${colors[result.framework]}"/>`,
      `<text x="${Math.min(74 + width + 8, 970)}" y="${y + 18}" font-size="12">${mib.toFixed(2)} МиБ</text>`,
    );
  });

  heapParts.push(
    `<text class="muted" x="16" y="360" font-size="12">7 повторов с принудительной сборкой мусора между снимками; heap не включает всю нативную память DOM.</text>`,
  );
}

await mkdir(outputDirectory, { recursive: true });
await Promise.all([
  saveChart(
    "interaction-latency.svg",
    chartWidth,
    actionHeight,
    actionParts.join("\n"),
    "Задержка DOM-обновлений в четырёх фреймворках",
  ),
  saveChart(
    "relement-memo-comparison.svg",
    chartWidth,
    comparisonHeight,
    comparisonParts.join("\n"),
    "Сравнение компонента ячейки Relement с memo и без него",
  ),
  saveChart(
    "production-bundle.svg",
    1080,
    bundleHeight,
    bundleParts.join("\n"),
    "Сжатый production bundle четырёх фреймворков",
  ),
  saveChart(
    "heap-delta.svg",
    1080,
    heapHeight,
    heapParts.join("\n"),
    "Изменение JS heap при создании 1 000 строк",
  ),
]);

console.log(`Generated charts in ${outputDirectory}`);
