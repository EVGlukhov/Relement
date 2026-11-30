import assert from "node:assert/strict";
import test from "node:test";
import {
  getCurrentUpdatePriority,
  withUpdatePriority,
  TransitionScope,
  getCurrentTransitionScope,
  startTransition,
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

test("restores transition scope across nested priorities", () => {
  const scope = new TransitionScope();

  withUpdatePriority(
    "transition",
    () => {
      assert.equal(getCurrentTransitionScope(), scope);

      withUpdatePriority("urgent", () => {
        assert.equal(getCurrentTransitionScope(), undefined);
      });

      assert.equal(getCurrentTransitionScope(), scope);
    },
    scope,
  );

  assert.equal(getCurrentTransitionScope(), undefined);
});

test("stays pending until the callback and all updates complete", async () => {
  const scope = new TransitionScope();

  scope.trackUpdate();
  scope.trackUpdate();
  scope.finish();

  assert.equal(scope.isPending, true);

  scope.completeUpdate();
  assert.equal(scope.isPending, true);

  scope.completeUpdate();
  await scope.completion;

  assert.equal(scope.isPending, false);
});

test("runs startTransition callback at transition priority", () => {
  let priority: string | undefined;

  startTransition(() => {
    priority = getCurrentUpdatePriority();
    assert.equal(getCurrentTransitionScope()?.isPending, true);
  });

  assert.equal(priority, "transition");
  assert.equal(getCurrentUpdatePriority(), "urgent");
});
