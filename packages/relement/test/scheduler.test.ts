import assert from "node:assert/strict";
import { UpdateScheduler } from "../src/core/scheduler.js";
import test from "node:test";

const flushScheduler = (): Promise<void> =>
  new Promise((resolve) => queueMicrotask(resolve));

test("runs urgent tasks first and preserves FIFO order", async () => {
  const scheduler = new UpdateScheduler();
  const events: string[] = [];

  scheduler.schedule(() => events.push("transition-1"), "transition");
  scheduler.schedule(() => events.push("urgent-1"), "urgent");
  scheduler.schedule(() => events.push("transition-2"), "transition");
  scheduler.schedule(() => events.push("urgent-2"), "urgent");

  await flushScheduler();

  assert.deepEqual(events, [
    "urgent-1",
    "urgent-2",
    "transition-1",
    "transition-2",
  ]);
});

test("promotes a queued transition task when it becomes urgent", async () => {
  const scheduler = new UpdateScheduler();
  const events: string[] = [];
  const task = (): void => {
    events.push("render");
  };

  scheduler.schedule(task, "transition");
  scheduler.schedule(task, "urgent");

  await flushScheduler();

  assert.deepEqual(events, ["render"]);
});

test("does not interrupt a task already in progress", async () => {
  const scheduler = new UpdateScheduler();
  const events: string[] = [];

  scheduler.schedule(() => {
    events.push("transition-start");
    scheduler.schedule(() => events.push("urgent"), "urgent");
    events.push("transition-end");
  }, "transition");

  scheduler.schedule(() => events.push("transition-next"), "transition");

  await flushScheduler();

  assert.deepEqual(events, [
    "transition-start",
    "transition-end",
    "urgent",
    "transition-next",
  ]);
});
