import { getActiveHookContext } from "./dispatcher.js";
import type { HookContext, RefObject } from "./types.js";

function useRefInContext<T>(
  context: HookContext,
  initialValue: T,
): RefObject<T> {
  const slot = context.nextRefSlot(initialValue);
  return slot.value as RefObject<T>;
}

export function useRef<T>(initialValue: T): RefObject<T> {
  return useRefInContext(getActiveHookContext(), initialValue);
}
