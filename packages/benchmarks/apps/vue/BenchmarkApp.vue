<script setup lang="ts">
import type { BenchmarkAction } from "../shared/contracts";
import type { BenchmarkState } from "./main";

const props = defineProps<{ state: BenchmarkState }>();
const rows = props.state.rows;
const selectedId = props.state.selectedId;
const runBenchmark = props.state.runBenchmark;

const actions: readonly BenchmarkAction[] = [
  "create",
  "update",
  "select",
  "swap",
  "remove",
  "append",
  "clear",
];
</script>

<template>
  <main class="benchmark-app" data-framework="Vue">
    <h1>Vue 3 benchmark</h1>
    <p>Production compiler; keyed rows; v-memo for unchanged rows.</p>
    <div class="controls">
      <button
        v-for="action in actions"
        :key="action"
        @click="runBenchmark(action)"
      >
        {{ action }}
      </button>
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
        <tr v-if="rows.length === 0">
          <td colspan="3">No rows</td>
        </tr>
        <tr
          v-for="row in rows"
          v-else
          :key="row.id"
          v-memo="[row, row.label, selectedId === row.id]"
          :class="{ selected: selectedId === row.id }"
          :data-row-id="row.id"
          :data-label="row.label"
        >
          <td>{{ row.id }}</td>
          <td>{{ row.label }}</td>
          <td>
            <button @click="selectedId = row.id">Select</button>
          </td>
        </tr>
      </tbody>
    </table>
  </main>
</template>
