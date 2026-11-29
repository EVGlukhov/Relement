import { withActiveHooks } from "./dispatcher.js";
import type {
  EffectSlot,
  HookContext,
  HookSlot,
  MemoSlot,
  Hooks,
  RefSlot,
  StateSlot,
} from "./types.js";
import { createUseRef } from "./use-ref.js";
import { createUseState } from "./use-state.js";
import { createUseEffect, createUseLayoutEffect } from "./use-effect.js";
import { createUseMemo } from "./use-memo.js";

function scheduleAfterPaint(callback: () => void): void {
  if (typeof globalThis.requestAnimationFrame === "function") {
    globalThis.requestAnimationFrame(() => {
      globalThis.setTimeout(callback, 0);
    });
  } else {
    globalThis.setTimeout(callback, 0);
  }
}

export class HookRuntime implements HookContext {
  #slots: HookSlot[] = [];
  #hookIndex = 0;
  #expectedHookCount: number | undefined;
  #requestUpdate: () => void;
  #isConnected: () => boolean;
  #pendingEffects = new Set<EffectSlot>();
  #pendingLayoutEffects = new Set<EffectSlot>();
  #committingEffects = false;
  #hooks: Hooks;
  #passiveEffectsScheduled = false;
  #updateScheduled = false;
  #updateGeneration = 0;

  constructor(requestUpdate: () => void, isConnected: () => boolean) {
    this.#requestUpdate = requestUpdate;
    this.#isConnected = isConnected;

    this.#hooks = {
      useState: createUseState(this),
      useEffect: createUseEffect(this),
      useLayoutEffect: createUseLayoutEffect(this),
      useRef: createUseRef(this),
      useMemo: createUseMemo(this),
    };
  }

  nextStateSlot(initialValue: unknown): StateSlot {
    const index = this.#hookIndex++;
    const existingSlot = this.#slots[index];

    if (!existingSlot) {
      const slot: StateSlot = { kind: "state", value: initialValue };
      this.#slots[index] = slot;
      return slot;
    }

    if (existingSlot.kind !== "state") {
      throw new Error("Hook type changed at this position.");
    }

    return existingSlot;
  }

  nextEffectSlot(
    kind: EffectSlot["kind"],
    create: () => EffectSlot,
  ): EffectSlot {
    const index = this.#hookIndex++;
    const existingSlot = this.#slots[index];

    if (!existingSlot) {
      const slot = create();
      this.#slots[index] = slot;
      return slot;
    }

    if (existingSlot.kind !== kind) {
      throw new Error("Hook type changed at this position.");
    }

    return existingSlot;
  }

  nextRefSlot(initialValue: unknown): RefSlot {
    const index = this.#hookIndex++;
    const existingSlot = this.#slots[index];

    if (!existingSlot) {
      const slot: RefSlot = {
        kind: "ref",
        value: { current: initialValue },
      };

      this.#slots[index] = slot;
      return slot;
    }

    if (existingSlot.kind !== "ref") {
      throw new Error("Hook type changed at this position");
    }

    return existingSlot;
  }

  nextMemoSlot(create: () => MemoSlot): MemoSlot {
    const index = this.#hookIndex++;
    const existingSlot = this.#slots[index];

    if (!existingSlot) {
      const slot = create();
      this.#slots[index] = slot;
      return slot;
    }

    if (existingSlot.kind !== "memo") {
      throw new Error("Hook type changed at this position.");
    }

    return existingSlot;
  }

  isConnected(): boolean {
    return this.#isConnected();
  }

  requestUpdate(): void {
    if (this.#updateScheduled) return;

    this.#updateScheduled = true;
    const generation = this.#updateGeneration;

    queueMicrotask(() => {
      if (generation !== this.#updateGeneration) return;

      this.#updateScheduled = false;

      if (this.#isConnected()) {
        this.#requestUpdate();
      }
    });
  }

  enqueueEffect(slot: EffectSlot): void {
    this.#pendingEffects.add(slot);
  }

  enqueueLayoutEffect(slot: EffectSlot): void {
    this.#pendingLayoutEffects.add(slot);
  }

  render<T>(render: () => T): T {
    this.#hookIndex = 0;

    const view = withActiveHooks(this.#hooks, render);
    const hookCount = this.#hookIndex;

    if (
      this.#expectedHookCount !== undefined &&
      hookCount !== this.#expectedHookCount
    ) {
      throw new Error(
        "The number of hooks changed. " +
          "Call hooks in the same order on every render.",
      );
    }

    this.#expectedHookCount = hookCount;
    return view;
  }

  commitEffects(): void {
    if (this.#committingEffects) return;

    this.#committingEffects = true;

    try {
      while (this.#pendingLayoutEffects.size > 0) {
        const pending = [...this.#pendingLayoutEffects];
        this.#pendingLayoutEffects.clear();

        for (const slot of pending) {
          this.#commitEffect(slot);
        }
      }
    } finally {
      this.#committingEffects = false;
      this.#schedulePassiveEffects();
    }
  }

  #schedulePassiveEffects(): void {
    if (this.#passiveEffectsScheduled || this.#pendingEffects.size === 0) {
      return;
    }

    this.#passiveEffectsScheduled = true;

    scheduleAfterPaint(() => {
      this.#passiveEffectsScheduled = false;

      const pending = [...this.#pendingEffects];
      this.#pendingEffects.clear();

      try {
        for (const slot of pending) {
          this.#commitEffect(slot);
        }
      } finally {
        this.#schedulePassiveEffects();
      }
    });
  }

  #commitEffect(slot: EffectSlot): void {
    if (slot.active) {
      slot.active = false;
      const cleanup = slot.cleanup;
      slot.cleanup = undefined;
      cleanup?.();
    }

    slot.active = true;

    try {
      const cleanup = slot.effect();
      if (typeof cleanup === "function") {
        slot.cleanup = cleanup;
      }
    } catch (error) {
      slot.active = false;
      throw error;
    }
  }

  disconnect(): void {
    this.#updateGeneration += 1;
    this.#updateScheduled = false;
    this.#pendingEffects.clear();
    this.#pendingLayoutEffects.clear();

    for (const slot of this.#slots) {
      if (
        (slot?.kind === "effect" || slot?.kind === "layout-effect") &&
        slot.active
      ) {
        slot.active = false;
        const cleanup = slot.cleanup;
        slot.cleanup = undefined;
        cleanup?.();
      }
    }
  }
}
