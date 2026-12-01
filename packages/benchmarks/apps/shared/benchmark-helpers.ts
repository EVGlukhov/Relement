import type { BenchmarkRow } from "./contracts";

export function makeRows(start: number, count: number): BenchmarkRow[] {
  return Array.from({ length: count }, (_, offset) => ({
    id: start + offset,
    label: `Row ${start + offset} value`,
  }));
}

export function afterPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}
