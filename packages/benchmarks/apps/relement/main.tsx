/** @jsxImportSource @jgluhov/relement */
import {
  defineElement,
  memo,
  useEffect,
  useMemo,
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

type RowProps = {
  row: BenchmarkRow;
  selected: boolean;
  onSelect: (id: number) => void;
};

function Row({ row, selected, onSelect }: RowProps) {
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
}

function RowWithStateHook({ row, selected, onSelect }: RowProps) {
  const [localSelected] = useState(false);

  return (
    <tr
      className={selected || localSelected ? "selected" : ""}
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
}

const MemoizedRow = memo(Row);
const rowParameters = new URLSearchParams(window.location.search);
const RowComponent =
  rowParameters.get("rowHook") === "state"
    ? RowWithStateHook
    : rowParameters.get("memo") === "false"
      ? Row
      : MemoizedRow;
const renderRowsAsComponents =
  rowParameters.get("rowComponent") !== "false";

function BenchmarkApp() {
  const [rows, setRows] = useState<BenchmarkRow[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selectRow = useMemo(() => (id: number) => setSelectedId(id), []);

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
        Production build; keyed native rows; optional row memoization.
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
            rows.map((row) => {
              const selected = selectedId === row.id;

              return renderRowsAsComponents ? (
                <RowComponent
                  key={row.id}
                  row={row}
                  selected={selected}
                  onSelect={selectRow}
                />
              ) : (
                <tr
                  key={row.id}
                  className={selected ? "selected" : ""}
                  data-row-id={row.id}
                  data-label={row.label}
                >
                  <td>{row.id}</td>
                  <td>{row.label}</td>
                  <td>
                    <button onClick={() => selectRow(row.id)}>Select</button>
                  </td>
                </tr>
              );
            })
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
