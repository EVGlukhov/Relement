/** @jsxImportSource @jgluhov/relement */
import {
  defineElement,
  memo,
  useEffect,
  useState,
} from "@jgluhov/relement";
import type {
  BenchmarkAction,
  BenchmarkRow,
} from "../shared/contracts";
import { afterPaint, makeRows } from "../shared/benchmark-helpers";
import styles from "../shared/styles.css?inline";

const actions: readonly BenchmarkAction[] = [
  "create",
  "update",
  "select",
  "swap",
  "remove",
  "append",
  "clear",
];

const RowLabel = ({ row }: { row: BenchmarkRow }) => <span>{row.label}</span>;
const MemoizedRowLabel = memo(RowLabel);
const RowLabelComponent =
  new URLSearchParams(window.location.search).get("memo") === "false"
    ? RowLabel
    : MemoizedRowLabel;

function BenchmarkApp() {
  const [rows, setRows] = useState<BenchmarkRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);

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
    <main className="benchmark-app" data-framework="Relement">
      <style>{styles}</style>
      <h1>Relement 0.1.3 benchmark</h1>
      <p>
        Production build; keyed cell content; optional memo; Custom Element
        with Shadow DOM.
      </p>
      <div className="controls">
        {actions.map((action) => (
          <button key={action} onClick={() => runBenchmark(action)}>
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
              <tr
                key={row.id}
                className={selectedId === row.id ? "selected" : ""}
                data-row-id={row.id}
                data-label={row.label}
              >
                <td>{row.id}</td>
                <td>
                  <RowLabelComponent row={row} />
                </td>
                <td>
                  <button onClick={() => setSelectedId(row.id)}>Select</button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </main>
  );
}

defineElement("benchmark-relement", BenchmarkApp);
document
  .getElementById("app")!
  .append(document.createElement("benchmark-relement"));
