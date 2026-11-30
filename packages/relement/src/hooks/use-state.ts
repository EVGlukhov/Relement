import { getActiveHooks } from "./dispatcher.js";
import type { HookContext, Hooks, StateSetter } from "./types.js";
import { getCurrentUpdatePriority } from "../core/update-priority.js";

export function createUseState(context: HookContext): Hooks["useState"] {
  return <T>(initialValue: T): [T, StateSetter<T>] => {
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

      slot.pendingUpdates.push({
        priority,
        apply,
        hasEagerValue,
        eagerBase,
        eagerValue,
      });

      if (context.isConnected()) {
        context.requestUpdate(priority);
      }
    };

    return [context.readStateValue(slot) as T, setState];
  };
}

export function useState<T>(initialValue: T): [T, StateSetter<T>] {
  return getActiveHooks().useState(initialValue);
}
