import assert from "node:assert/strict";
import test from "node:test";
import {
  getCurrentUpdatePriority,
  withUpdatePriority,
} from "../src/core/update-priority.js";

test("defaults to urgent priority and restores nested priorities", () => {
  const priorities: string[] = [];

  assert.equal(getCurrentUpdatePriority(), "urgent");

  withUpdatePriority("transition", () => {
    priorities.push(getCurrentUpdatePriority());

    withUpdatePriority("urgent", () => {
      priorities.push(getCurrentUpdatePriority());
    });

    priorities.push(getCurrentUpdatePriority());
  });

  assert.deepEqual(priorities, ["transition", "urgent", "transition"]);
  assert.equal(getCurrentUpdatePriority(), "urgent");
});

test("restores priority when the callback throws", () => {
  assert.throws(
    () =>
      withUpdatePriority("transition", () => {
        throw new Error("test error");
      }),
    /test error/,
  );

  assert.equal(getCurrentUpdatePriority(), "urgent");
});
