import type {
  BenchmarkAction,
  BenchmarkRow,
} from "../shared/contracts";
import { afterPaint, makeRows } from "../shared/benchmark-helpers";
import "../shared/styles.css";

type Observer = {
  dependencies: Set<ReactiveSource>;
  cleanup?: () => void;
  disposed: boolean;
  running: boolean;
  rerun: boolean;
  run: () => void;
};

type ReactiveSource = {
  subscribers: Set<Observer>;
};

type SignalValue<T> = {
  value: T;
};

type ComputedValue<T> = {
  readonly value: T;
  dispose: () => void;
};

type SignalRow = {
  element: HTMLTableRowElement;
  label: SignalValue<string>;
  selected: SignalValue<boolean>;
  fullName: ComputedValue<string>;
  dispose: () => void;
};

let activeObserver: Observer | undefined;

function track(source: ReactiveSource): void {
  if (!activeObserver || activeObserver.dependencies.has(source)) return;

  source.subscribers.add(activeObserver);
  activeObserver.dependencies.add(source);
}

function signal<T>(initialValue: T): SignalValue<T> {
  let value = initialValue;
  const source: ReactiveSource = { subscribers: new Set() };

  return {
    get value(): T {
      track(source);
      return value;
    },
    set value(nextValue: T) {
      if (Object.is(value, nextValue)) return;

      value = nextValue;
      const subscribers = Array.from(source.subscribers);
      for (const observer of subscribers) observer.run();
    },
  };
}

function useSignal<T>(initialValue: T): SignalValue<T> {
  return signal(initialValue);
}

function useSignalEffect(callback: () => void | (() => void)): () => void {
  const observer: Observer = {
    dependencies: new Set(),
    disposed: false,
    running: false,
    rerun: false,
    run() {
      if (observer.disposed) return;
      if (observer.running) {
        observer.rerun = true;
        return;
      }

      observer.running = true;
      do {
        observer.rerun = false;
        for (const dependency of observer.dependencies) {
          dependency.subscribers.delete(observer);
        }
        observer.dependencies.clear();
        observer.cleanup?.();
        observer.cleanup = undefined;

        const previousObserver = activeObserver;
        activeObserver = observer;
        try {
          const cleanup = callback();
          if (typeof cleanup === "function") observer.cleanup = cleanup;
        } finally {
          activeObserver = previousObserver;
        }
      } while (observer.rerun && !observer.disposed);
      observer.running = false;
    },
  };

  observer.run();

  return () => {
    if (observer.disposed) return;
    observer.disposed = true;
    for (const dependency of observer.dependencies) {
      dependency.subscribers.delete(observer);
    }
    observer.dependencies.clear();
    observer.cleanup?.();
  };
}

function useComputed<T>(calculate: () => T): ComputedValue<T> {
  const result = signal<T | undefined>(undefined);
  const dispose = useSignalEffect(() => {
    result.value = calculate();
  });

  return {
    get value(): T {
      return result.value as T;
    },
    dispose,
  };
}

function createSignalRow(
  row: BenchmarkRow,
  onSelect: (id: number) => void,
): SignalRow {
  const element = document.createElement("tr");
  element.dataset.rowId = String(row.id);

  const idCell = document.createElement("td");
  idCell.textContent = String(row.id);

  const labelCell = document.createElement("td");
  const labelText = document.createTextNode("");
  labelCell.append(labelText);

  const actionCell = document.createElement("td");
  const button = document.createElement("button");
  button.textContent = "Select";
  button.addEventListener("click", () => onSelect(row.id));
  actionCell.append(button);
  element.append(idCell, labelCell, actionCell);

  const label = useSignal(row.label);
  const selected = useSignal(false);
  const fullName = useComputed(() => label.value);
  const disposeLabel = useSignalEffect(() => {
    const value = fullName.value;
    labelText.data = value;
    element.dataset.label = value;
  });
  const disposeSelected = useSignalEffect(() => {
    element.classList.toggle("selected", selected.value);
  });

  return {
    element,
    label,
    selected,
    fullName,
    dispose() {
      disposeLabel();
      disposeSelected();
      fullName.dispose();
    },
  };
}

function mountConditionalProbe(
  parent: HTMLElement,
  visible: SignalValue<boolean>,
): () => void {
  const start = document.createComment("conditional-start");
  const end = document.createComment("conditional-end");
  parent.append(start, end);
  let paragraph: HTMLParagraphElement | undefined;

  const disposeEffect = useSignalEffect(() => {
    if (visible.value) {
      if (!paragraph) {
        paragraph = document.createElement("p");
        paragraph.textContent = "Visible";
        parent.insertBefore(paragraph, end);
      }
    } else if (paragraph) {
      paragraph.remove();
      paragraph = undefined;
    }
  });

  return () => {
    disposeEffect();
    paragraph?.remove();
    start.remove();
    end.remove();
  };
}

function verifySignalStrategy(): boolean {
  const host = document.createElement("div");
  const firstName = useSignal("Ada");
  const lastName = useSignal("Lovelace");
  const expanded = useSignal(false);
  const fullName = useComputed(
    () => `${firstName.value} ${lastName.value}`,
  );
  const heading = document.createElement("h2");
  const text = document.createTextNode("");
  heading.append(text);
  host.append(heading);
  const disposeName = useSignalEffect(() => {
    text.data = fullName.value;
  });
  const disposeConditional = mountConditionalProbe(host, expanded);

  const initialPasses =
    heading.textContent === "Ada Lovelace" && !host.querySelector("p");
  firstName.value = "Augusta";
  const updatesTextDirectly = heading.textContent === "Augusta Lovelace";
  expanded.value = true;
  const mountsConditionalBranch =
    host.querySelector("p")?.textContent === "Visible";
  expanded.value = false;
  const removesConditionalBranch = !host.querySelector("p");

  disposeName();
  disposeConditional();
  fullName.dispose();
  host.remove();

  return (
    initialPasses &&
    updatesTextDirectly &&
    mountsConditionalBranch &&
    removesConditionalBranch
  );
}

const actions: readonly BenchmarkAction[] = [
  "create",
  "update",
  "select",
  "swap",
  "remove",
  "append",
  "clear",
];
const app = document.createElement("main");
app.className = "benchmark-app";
app.dataset.framework = "Signal prototype";
app.innerHTML = `
  <h1>Signal direct-DOM prototype</h1>
  <p>Fine-grained signals, computed values, and direct DOM bindings.</p>
  <div class="controls"></div>
  <table>
    <thead>
      <tr><th>ID</th><th>Value</th><th>Action</th></tr>
    </thead>
    <tbody></tbody>
  </table>
`;
document.getElementById("app")!.append(app);

const controls = app.querySelector(".controls")!;
const body = app.querySelector("tbody")!;
const emptyRow = document.createElement("tr");
const emptyCell = document.createElement("td");
emptyCell.colSpan = 3;
emptyCell.textContent = "No rows";
emptyRow.append(emptyCell);
const actionRows = new Map<number, SignalRow>();
let rows: BenchmarkRow[] = [];
let selectedId: number | null = null;
body.append(emptyRow);

function selectRow(id: number): void {
  if (selectedId !== null) {
    const previous = actionRows.get(selectedId);
    if (previous) previous.selected.value = false;
  }

  selectedId = id;
  const row = actionRows.get(id);
  if (row) row.selected.value = true;
}

function reconcileRows(nextRows: BenchmarkRow[]): void {
  const nextIds = new Set(nextRows.map((row) => row.id));

  for (const [id, row] of actionRows) {
    if (nextIds.has(id)) continue;
    row.dispose();
    row.element.remove();
    actionRows.delete(id);
    if (selectedId === id) selectedId = null;
  }

  if (nextRows.length === 0) {
    body.append(emptyRow);
    rows = nextRows;
    return;
  }

  emptyRow.remove();

  for (const row of nextRows) {
    const existing = actionRows.get(row.id);
    if (existing) {
      if (existing.label.value !== row.label) existing.label.value = row.label;
    } else {
      actionRows.set(row.id, createSignalRow(row, selectRow));
    }
  }

  let anchor: Node | null = null;
  for (let index = nextRows.length - 1; index >= 0; index -= 1) {
    const element = actionRows.get(nextRows[index]!.id)!.element;
    if (element.parentNode !== body || element.nextSibling !== anchor) {
      body.insertBefore(element, anchor);
    }
    anchor = element;
  }

  rows = nextRows;
}

function runBenchmark(action: BenchmarkAction): void {
  switch (action) {
    case "create":
      selectedId = null;
      reconcileRows(makeRows(0, 1000));
      break;
    case "update":
      reconcileRows(
        rows.map((row, index) =>
          index % 10 === 0
            ? { ...row, label: `${row.label} (updated)` }
            : row,
        ),
      );
      break;
    case "select":
      selectRow(500);
      break;
    case "swap": {
      const next = [...rows];
      [next[1], next[998]] = [next[998]!, next[1]!];
      reconcileRows(next);
      break;
    }
    case "remove":
      reconcileRows(rows.slice(1));
      break;
    case "append":
      reconcileRows([...rows, ...makeRows(rows.length, 1000)]);
      break;
    case "clear":
      selectedId = null;
      reconcileRows([]);
      break;
  }
}

async function resetBenchmark(count: number): Promise<void> {
  if (selectedId !== null) {
    const selected = actionRows.get(selectedId);
    if (selected) selected.selected.value = false;
  }
  selectedId = null;
  reconcileRows(makeRows(0, count));
  await afterPaint();
}

for (const action of actions) {
  const button = document.createElement("button");
  button.textContent = action;
  button.addEventListener("click", () => runBenchmark(action));
  controls.append(button);
}

window.runBenchmark = runBenchmark;
window.resetBenchmark = resetBenchmark;
window.verifySignalStrategy = verifySignalStrategy;
window.benchmarkReady = true;
