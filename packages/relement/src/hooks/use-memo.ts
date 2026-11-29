import { getActiveHooks } from "./dispatcher.js";
import { sameDependencies } from "./dependencies.js";
import type { HookContext, Hooks } from "./types.js";

export function createUseMemo(context: HookContext): Hooks["useMemo"] {
  return <T>(factory: () => T, dependencies: readonly unknown[]): T => {
    const slot = context.nextMemoSlot(() => ({
      kind: "memo",
      dependencies: [...dependencies],
      value: factory(),
    }));

    if (!sameDependencies(slot.dependencies, dependencies)) {
      const value = factory();
      slot.value = value;
      slot.dependencies = [...dependencies];
    }

    return slot.value as T;
  };
}

export function useMemo<T>(
  factory: () => T,
  dependencies: readonly unknown[],
): T {
  return getActiveHooks().useMemo(factory, dependencies);
}
