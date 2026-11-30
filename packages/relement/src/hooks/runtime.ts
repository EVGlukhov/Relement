import { withActiveHooks } from "./dispatcher.js";
import type {
  EffectSlot,
  HookContext,
  HookSlot,
  MemoSlot,
  Hooks,
  RefSlot,
  StateSlot,
  PendingStateUpdates,
} from "./types.js";
import { createUseRef } from "./use-ref.js";
import { createUseState } from "./use-state.js";
import { createUseEffect, createUseLayoutEffect } from "./use-effect.js";
import { createUseMemo } from "./use-memo.js";
import { UpdatePriority, updateScheduler } from "../core/scheduler.js";
import {
  getCurrentUpdatePriority,
  withUpdatePriority,
} from "../core/update-priority.js";

function scheduleAfterPaint(callback: () => void): void {
  if (typeof globalThis.requestAnimationFrame === "function") {
    globalThis.requestAnimationFrame(() => {
      globalThis.setTimeout(callback, 0);
    });
  } else {
    globalThis.setTimeout(callback, 0);
  }
}

type StateDraft = {
  priority: UpdatePriority;
  values: Map<StateSlot, unknown>;
  baseValues: Map<StateSlot, unknown>;
  pendingUpdates: Map<StateSlot, PendingStateUpdates[]>;
  sourceUpdateCounts: Map<StateSlot, number>;
  hasPendingUpdates: boolean;
  appliedUpdates: PendingStateUpdates[];
};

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
  #scheduledPriority: UpdatePriority | undefined;
  #runScheduledUpdate: () => void;
  #stateDraft: StateDraft | undefined;

  constructor(requestUpdate: () => void, isConnected: () => boolean) {
    this.#requestUpdate = requestUpdate;
    this.#isConnected = isConnected;

    this.#runScheduledUpdate = () => {
      const priority = this.#scheduledPriority ?? "urgent";
      this.#scheduledPriority = undefined;

      if (this.#isConnected()) {
        withUpdatePriority(priority, this.#requestUpdate);
      }
    };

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
      const slot: StateSlot = {
        kind: "state",
        value: initialValue,
        baseValue: initialValue,
        pendingUpdates: [],
      };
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

  requestUpdate(priority = getCurrentUpdatePriority()): void {
    if (!this.#isConnected()) return;

    const scheduledPriority =
      this.#scheduledPriority === "urgent" || priority === "urgent"
        ? "urgent"
        : "transition";

    this.#scheduledPriority = scheduledPriority;
    updateScheduler.schedule(this.#runScheduledUpdate, scheduledPriority);
  }

  enqueueEffect(slot: EffectSlot): void {
    this.#pendingEffects.add(slot);
  }

  enqueueLayoutEffect(slot: EffectSlot): void {
    this.#pendingLayoutEffects.add(slot);
  }

  #createStateDraft(priority: UpdatePriority): StateDraft {
    const draft: StateDraft = {
      priority,
      values: new Map(),
      baseValues: new Map(),
      pendingUpdates: new Map(),
      sourceUpdateCounts: new Map(),
      hasPendingUpdates: false,
      appliedUpdates: [],
    };

    for (const slot of this.#slots) {
      if (slot?.kind !== "state") continue;

      draft.sourceUpdateCounts.set(slot, slot.pendingUpdates.length);

      let value = slot.baseValue;
      let baseValue = value;
      let hasSkippedUpdate = false;
      const pendingUpdates: PendingStateUpdates[] = [];

      for (const update of slot.pendingUpdates) {
        const shouldApply =
          priority === "transition" || update.priority === "urgent";

        if (!shouldApply) {
          if (!hasSkippedUpdate) baseValue = value;
          hasSkippedUpdate = true;
          pendingUpdates.push(update);
          continue;
        }

        value =
          update.hasEagerValue && Object.is(value, update.eagerBase)
            ? update.eagerValue
            : update.apply(value);

        draft.appliedUpdates.push(update);

        if (hasSkippedUpdate) pendingUpdates.push(update);
      }

      draft.values.set(slot, value);
      draft.baseValues.set(slot, hasSkippedUpdate ? baseValue : value);
      draft.pendingUpdates.set(slot, pendingUpdates);
      draft.hasPendingUpdates ||= pendingUpdates.length > 0;
    }

    return draft;
  }

  readStateValue(slot: StateSlot): unknown {
    if (this.#stateDraft?.values.has(slot)) {
      return this.#stateDraft.values.get(slot);
    }

    return slot.value;
  }

  commitStateUpdates(): void {
    const draft = this.#stateDraft;
    if (!draft) return;

    for (const [slot, value] of draft.values) {
      const sourceCount = draft.sourceUpdateCounts.get(slot) ?? 0;
      const updatesAddedSinceDraft = slot.pendingUpdates.slice(sourceCount);

      slot.value = value;
      slot.baseValue = draft.baseValues.get(slot);
      slot.pendingUpdates = [
        ...(draft.pendingUpdates.get(slot) ?? []),
        ...updatesAddedSinceDraft,
      ];
    }

    this.#stateDraft = undefined;

    for (const update of draft.appliedUpdates) {
      update.transitionScope?.completeUpdate();
    }

    if (
      draft.priority === "urgent" &&
      draft.hasPendingUpdates &&
      this.#isConnected()
    ) {
      this.requestUpdate("transition");
    }
  }

  abortStateUpdates(): void {
    this.#stateDraft = undefined;
  }

  render<T>(render: () => T): T {
    this.#hookIndex = 0;

    this.abortStateUpdates();

    try {
      this.#stateDraft = this.#createStateDraft(getCurrentUpdatePriority());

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
    } catch (error) {
      this.abortStateUpdates();
      throw error;
    }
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
    updateScheduler.cancel(this.#runScheduledUpdate);
    this.#scheduledPriority = undefined;
    this.abortStateUpdates();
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
