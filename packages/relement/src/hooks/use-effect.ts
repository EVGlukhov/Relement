import { getActiveHooks } from "./dispatcher.js";
import type { Effect, EffectSlot, HookContext, Hooks } from "./types.js";

function sameDependencies(
  previous: readonly unknown[],
  next: readonly unknown[],
): boolean {
  return (
    previous.length === next.length &&
    next.every((value, index) => Object.is(value, previous[index]))
  );
}

export function createEffectHook(
  context: HookContext,
  kind: EffectSlot["kind"],
): Hooks["useEffect"] {
  return (effect, dependencies): void => {
    const slot = context.nextEffectSlot(kind, () => ({
      kind,
      dependencies,
      effect,
      active: false,
    }));

    const dependenciesChanged =
      dependencies === undefined ||
      slot.dependencies === undefined ||
      !sameDependencies(slot.dependencies, dependencies);

    slot.effect = effect;

    if (!slot.active || dependenciesChanged) {
      slot.dependencies =
        dependencies === undefined ? undefined : [...dependencies];

      if (kind === "layout-effect") {
        context.enqueueLayoutEffect(slot);
      } else {
        context.enqueueEffect(slot);
      }
    }
  };
}

export function createUseEffect(context: HookContext): Hooks["useEffect"] {
  return createEffectHook(context, "effect");
}

export function createUseLayoutEffect(
  context: HookContext,
): Hooks["useLayoutEffect"] {
  return createEffectHook(context, "layout-effect");
}

export function useEffect(
  effect: Effect,
  dependencies?: readonly unknown[],
): void {
  getActiveHooks().useEffect(effect, dependencies);
}

export function useLayoutEffect(
  effect: Effect,
  dependencies?: readonly unknown[],
): void {
  getActiveHooks().useLayoutEffect(effect, dependencies);
}
