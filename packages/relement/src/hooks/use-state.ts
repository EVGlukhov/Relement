import { getActiveHookContext } from "./dispatcher.js";
import type { HookContext, StateSetter } from "./types.js";
import {
  getCurrentUpdatePriority,
  getCurrentTransitionScope,
} from "../core/update-priority.js";

function useStateInContext<T>(
  context: HookContext,
  initialValue: T,
): [T, StateSetter<T>] {
  const slot = context.nextStateSlot(initialValue);

  const setState: StateSetter<T> = (nextValue) => {
    const apply = (previousValue: unknown): unknown =>
      typeof nextValue === "function"
        ? (nextValue as (previousValue: T) => T)(previousValue as T)
        : nextValue;

    const hasEagerValue = slot.pendingUpdates.length === 0;
    const eagerBase = slot.value;
    const eagerValue = hasEagerValue ? apply(eagerBase) : undefined;

    if (hasEagerValue && Object.is(eagerBase, eagerValue)) return;

    const priority = getCurrentUpdatePriority();
    const isConnected = context.isConnected();
    const transitionScope =
      priority === "transition" && isConnected
        ? getCurrentTransitionScope()
        : undefined;

    transitionScope?.trackUpdate();

    slot.pendingUpdates.push({
      priority,
      transitionScope,
      apply,
      hasEagerValue,
      eagerBase,
      eagerValue,
    });

    if (isConnected) {
      context.requestUpdate(priority);
    }
  };

  return [context.readStateValue(slot) as T, setState];
}

export function useState<T>(initialValue: T): [T, StateSetter<T>] {
  return useStateInContext(getActiveHookContext(), initialValue);
}
