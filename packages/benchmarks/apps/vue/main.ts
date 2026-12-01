import { createApp, nextTick, ref, shallowRef } from "vue";
import type { Ref, ShallowRef } from "vue";
import type {
  BenchmarkAction,
  BenchmarkRow,
} from "../shared/contracts";
import { afterPaint, makeRows } from "../shared/benchmark-helpers";
import "../shared/styles.css";
import BenchmarkApp from "./BenchmarkApp.vue";

export type BenchmarkState = {
  rows: ShallowRef<BenchmarkRow[]>;
  selectedId: Ref<number | null>;
  runBenchmark: (action: BenchmarkAction) => void | Promise<void>;
  resetBenchmark: (count: number) => Promise<void>;
};

const state: BenchmarkState = {
  rows: shallowRef([]),
  selectedId: ref(null),
  runBenchmark: () => {},
  resetBenchmark: async () => {},
};

state.resetBenchmark = async (count) => {
  state.selectedId.value = null;
  state.rows.value = makeRows(0, count);
  await nextTick();
  await afterPaint();
};

state.runBenchmark = (action) => {
  switch (action) {
    case "create":
      state.selectedId.value = null;
      state.rows.value = makeRows(0, 1000);
      break;
    case "update":
      state.rows.value = state.rows.value.map((row, index) =>
        index % 10 === 0
          ? { ...row, label: `${row.label} (updated)` }
          : row,
      );
      break;
    case "select":
      state.selectedId.value = 500;
      break;
    case "swap": {
      const next = [...state.rows.value];
      [next[1], next[998]] = [next[998], next[1]];
      state.rows.value = next;
      break;
    }
    case "remove":
      state.rows.value = state.rows.value.slice(1);
      break;
    case "append":
      state.rows.value = [
        ...state.rows.value,
        ...makeRows(state.rows.value.length, 1000),
      ];
      break;
    case "clear":
      state.selectedId.value = null;
      state.rows.value = [];
      break;
  }

};

const app = createApp(BenchmarkApp, { state });
app.mount("#app");
window.runBenchmark = state.runBenchmark;
window.resetBenchmark = state.resetBenchmark;
window.benchmarkReady = true;
