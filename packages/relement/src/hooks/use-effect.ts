import { sameDependencies } from "./dependencies.js";
import { getActiveHookContext } from "./dispatcher.js";
import type { Effect, EffectSlot, HookContext } from "./types.js";

function useEffectInContext(
  context: HookContext,
  kind: EffectSlot["kind"],
  effect: Effect,
  dependencies?: readonly unknown[],
): void {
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
}

export function useEffect(
  effect: Effect,
  dependencies?: readonly unknown[],
): void {
  useEffectInContext(
    getActiveHookContext(),
    "effect",
    effect,
    dependencies,
  );
}

export function useLayoutEffect(
  effect: Effect,
  dependencies?: readonly unknown[],
): void {
  useEffectInContext(
    getActiveHookContext(),
    "layout-effect",
    effect,
    dependencies,
  );
}
