import type { UpdatePriority } from "./scheduler.js";

let currentPriority: UpdatePriority = "urgent";

export function getCurrentUpdatePriority(): UpdatePriority {
  return currentPriority;
}

export function withUpdatePriority<T>(
  priority: UpdatePriority,
  callback: () => T,
): T {
  const previousPriority = currentPriority;
  currentPriority = priority;

  try {
    return callback();
  } finally {
    currentPriority = previousPriority;
  }
}
