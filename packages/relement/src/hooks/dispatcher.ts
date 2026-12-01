import type { HookContext } from "./types.js";

let activeHookContext: HookContext | undefined;

export function getActiveHookContext(): HookContext {
  if (!activeHookContext) {
    throw new Error(
      "Hooks can only be called while rendering a Relement element.",
    );
  }

  return activeHookContext;
}

export function withActiveHooks<T>(
  context: HookContext,
  render: () => T,
): T {
  const previousContext = activeHookContext;
  activeHookContext = context;

  try {
    return render();
  } finally {
    activeHookContext = previousContext;
  }
}
