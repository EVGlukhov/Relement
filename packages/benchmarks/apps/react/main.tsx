import { memo, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type {
  BenchmarkAction,
  BenchmarkRow,
} from "../shared/contracts";
import { afterPaint, makeRows } from "../shared/benchmark-helpers";
import "../shared/styles.css";

const actions: readonly BenchmarkAction[] = [
  "create",
  "update",
  "select",
  "swap",
  "remove",
  "append",
  "clear",
];

const Row = memo(function Row({
  row,
  selected,
  onSelect,
}: {
  row: BenchmarkRow;
  selected: boolean;
  onSelect: (id: number) => void;
}) {
  return (
    <tr
      className={selected ? "selected" : ""}
      data-row-id={row.id}
      data-label={row.label}
    >
      <td>{row.id}</td>
      <td>{row.label}</td>
      <td>
        <button onClick={() => onSelect(row.id)}>Select</button>
      </td>
    </tr>
  );
});

function BenchmarkApp() {
  const [rows, setRows] = useState<BenchmarkRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectRow = useCallback((id: number) => setSelectedId(id), []);

  const resetBenchmark = async (count: number): Promise<void> => {
    setSelectedId(null);
    setRows(makeRows(0, count));
    await afterPaint();
  };

  const runBenchmark = (action: BenchmarkAction): void => {
    switch (action) {
      case "create":
        setSelectedId(null);
        setRows(makeRows(0, 1000));
        break;
      case "update":
        setRows((current) =>
          current.map((row, index) =>
            index % 10 === 0
              ? { ...row, label: `${row.label} (updated)` }
              : row,
          ),
        );
        break;
      case "select":
        setSelectedId(500);
        break;
      case "swap":
        setRows((current) => {
          const next = [...current];
          [next[1], next[998]] = [next[998], next[1]];
          return next;
        });
        break;
      case "remove":
        setRows((current) => current.slice(1));
        break;
      case "append":
        setRows((current) => [...current, ...makeRows(current.length, 1000)]);
        break;
      case "clear":
        setSelectedId(null);
        setRows([]);
        break;
    }

  };

  useEffect(() => {
    window.runBenchmark = runBenchmark;
    window.resetBenchmark = resetBenchmark;
    window.benchmarkReady = true;
  }, []);

  return (
    <main className="benchmark-app" data-framework="React">
      <h1>React 19 benchmark</h1>
      <p>Production build; keyed rows; memoized row component.</p>
      <div className="controls">
        {actions.map((action) => (
          <button key={action} onClick={() => void runBenchmark(action)}>
            {action}
          </button>
        ))}
      </div>
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Value</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={3}>No rows</td>
            </tr>
          ) : (
            rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                selected={selectedId === row.id}
                onSelect={selectRow}
              />
            ))
          )}
        </tbody>
      </table>
    </main>
  );
}

createRoot(document.getElementById("app")!).render(<BenchmarkApp />);
