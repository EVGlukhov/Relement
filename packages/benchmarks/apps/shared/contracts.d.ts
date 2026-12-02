export type BenchmarkAction =
  | "create"
  | "update"
  | "select"
  | "swap"
  | "remove"
  | "append"
  | "clear";

export type BenchmarkRow = {
  id: number;
  label: string;
};

declare global {
  interface Window {
    benchmarkReady?: boolean;
    runBenchmark?: (action: BenchmarkAction) => void | Promise<void>;
    resetBenchmark?: (count: number) => Promise<void>;
    verifySignalStrategy?: () => boolean;
  }
}
