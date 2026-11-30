import type { UpdatePriority } from "./scheduler.js";

let currentPriority: UpdatePriority = "urgent";
let currentTransitionScope: TransitionScope | undefined;

export function getCurrentTransitionScope(): TransitionScope | undefined {
  return currentTransitionScope;
}

export function getCurrentUpdatePriority(): UpdatePriority {
  return currentPriority;
}

export function withUpdatePriority<T>(
  priority: UpdatePriority,
  callback: () => T,
  transitionScope?: TransitionScope,
): T {
  const previousPriority = currentPriority;
  const previousTransitionScope = currentTransitionScope;

  currentPriority = priority;
  currentTransitionScope =
    priority === "transition"
      ? (transitionScope ?? previousTransitionScope)
      : undefined;

  try {
    return callback();
  } finally {
    currentPriority = previousPriority;
    currentTransitionScope = previousTransitionScope;
  }
}

export class TransitionScope {
  #pendingUpdates = 0;
  #callbackFinished = false;
  #completed = false;
  #resolveCompletion: (() => void) | undefined;

  readonly completion: Promise<void>;

  constructor() {
    this.completion = new Promise<void>((resolve) => {
      this.#resolveCompletion = () => resolve();
    });
  }

  get isPending(): boolean {
    return !this.#completed;
  }

  trackUpdate(): void {
    if (this.#callbackFinished || this.#completed) {
      throw new Error("Cannot add work to a finished transition.");
    }

    this.#pendingUpdates += 1;
  }

  completeUpdate(): void {
    if (this.#pendingUpdates === 0 || this.#completed) {
      throw new Error("Transition has no pending updates");
    }

    this.#pendingUpdates -= 1;
    this.#settleIfComplete();
  }

  finish(): void {
    if (this.#callbackFinished) {
      throw new Error("Transition callback has already finished.");
    }

    this.#callbackFinished = true;
    this.#settleIfComplete();
  }

  #settleIfComplete(): void {
    if (
      this.#completed ||
      !this.#callbackFinished ||
      this.#pendingUpdates > 0
    ) {
      return;
    }

    const resolve = this.#resolveCompletion;

    if (!resolve) {
      throw new Error("Transition completion resolver in unavailable.");
    }

    this.#completed = true;
    this.#resolveCompletion = undefined;
    resolve();
  }
}

export function runTransition(
  callback: () => void,
  scope = new TransitionScope(),
): TransitionScope {
  try {
    withUpdatePriority("transition", callback, scope);
  } finally {
    scope.finish();
  }

  return scope;
}

export function startTransition(callback: () => void): void {
  runTransition(callback);
}
