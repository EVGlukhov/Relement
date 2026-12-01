import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import type {
  BenchmarkAction,
  BenchmarkRow,
} from "../../shared/contracts";
import { afterPaint, makeRows } from "../../shared/benchmark-helpers";

@Component({
  selector: "tr[benchmarkRow]",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <td>{{ row().id }}</td>
    <td>{{ row().label }}</td>
    <td><button (click)="rowSelected.emit(row().id)">Select</button></td>
  `,
  host: {
    "[class.selected]": "selected()",
    "[attr.data-row-id]": "row().id",
    "[attr.data-label]": "row().label",
  },
})
class BenchmarkRowComponent {
  readonly row = input.required<BenchmarkRow>();
  readonly selected = input(false);
  readonly rowSelected = output<number>();
}

@Component({
  selector: "benchmark-app",
  standalone: true,
  imports: [BenchmarkRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="benchmark-app" data-framework="Angular">
      <h1>Angular 21 benchmark</h1>
      <p>Production AOT; signals; OnPush rows; &#64;for with track.</p>
      <div class="controls">
        @for (action of actions; track action) {
          <button (click)="runBenchmark(action)">{{ action }}</button>
        }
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
          @for (row of rows(); track row.id) {
            <tr
              benchmarkRow
              [row]="row"
              [selected]="selectedId() === row.id"
              (rowSelected)="selectRow($event)"
            ></tr>
          } @empty {
            <tr>
              <td colspan="3">No rows</td>
            </tr>
          }
        </tbody>
      </table>
    </main>
  `,
})
class BenchmarkApp {
  readonly actions: readonly BenchmarkAction[] = [
    "create",
    "update",
    "select",
    "swap",
    "remove",
    "append",
    "clear",
  ];
  readonly rows = signal<BenchmarkRow[]>([]);
  readonly selectedId = signal<number | null>(null);

  constructor() {
    window.runBenchmark = (action) => this.runBenchmark(action);
    window.resetBenchmark = (count) => this.resetBenchmark(count);
  }

  selectRow(id: number): void {
    this.selectedId.set(id);
  }

  async resetBenchmark(count: number): Promise<void> {
    this.selectedId.set(null);
    this.rows.set(makeRows(0, count));
    await afterPaint();
  }

  runBenchmark(action: BenchmarkAction): void {
    switch (action) {
      case "create":
        this.selectedId.set(null);
        this.rows.set(makeRows(0, 1000));
        break;
      case "update":
        this.rows.update((current) =>
          current.map((row, index) =>
            index % 10 === 0
              ? { ...row, label: `${row.label} (updated)` }
              : row,
          ),
        );
        break;
      case "select":
        this.selectedId.set(500);
        break;
      case "swap":
        this.rows.update((current) => {
          const next = [...current];
          [next[1], next[998]] = [next[998], next[1]];
          return next;
        });
        break;
      case "remove":
        this.rows.update((current) => current.slice(1));
        break;
      case "append":
        this.rows.update((current) => [
          ...current,
          ...makeRows(current.length, 1000),
        ]);
        break;
      case "clear":
        this.selectedId.set(null);
        this.rows.set([]);
        break;
    }
  }
}

bootstrapApplication(BenchmarkApp).then(() => {
  window.benchmarkReady = true;
});
