import type { UpdatePriority } from "../core/scheduler.js";
import type { TransitionScope } from "../core/update-priority.js";

export type StateUpdate<T> = T | ((previousValue: T) => T);
export type StateSetter<T> = (nextValue: StateUpdate<T>) => void;

export type EffectCleanup = () => void;
export type Effect = () => void | EffectCleanup;

export type PendingStateUpdates = {
  priority: UpdatePriority;
  transitionScope?: TransitionScope;
  apply: (previousValue: unknown) => unknown;
  hasEagerValue: boolean;
  eagerBase: unknown;
  eagerValue: unknown;
};

export type StateSlot = {
  kind: "state";
  value: unknown;
  baseValue: unknown;
  pendingUpdates: PendingStateUpdates[];
};

export type EffectSlot = {
  kind: "effect" | "layout-effect";
  dependencies: readonly unknown[] | undefined;
  effect: Effect;
  cleanup?: EffectCleanup;
  active: boolean;
};

export type MemoSlot = {
  kind: "memo";
  dependencies: readonly unknown[];
  value: unknown;
};

export type HookSlot = StateSlot | EffectSlot | RefSlot | MemoSlot;

export type Hooks = {
  useState: <T>(initialValue: T) => [T, StateSetter<T>];
  useEffect: (effect: Effect, dependencies?: readonly unknown[]) => void;
  useLayoutEffect: (effect: Effect, dependencies?: readonly unknown[]) => void;
  useRef: <T>(initialValue: T) => RefObject<T>;
  useMemo: <T>(factory: () => T, dependencies: readonly unknown[]) => T;
};

export type Render = () => Node;

export interface HookContext {
  nextStateSlot(initialValue: unknown): StateSlot;
  nextEffectSlot(
    kind: EffectSlot["kind"],
    create: () => EffectSlot,
  ): EffectSlot;
  nextMemoSlot(create: () => MemoSlot): MemoSlot;
  nextRefSlot(initialValue: unknown): RefSlot;
  isConnected(): boolean;
  requestUpdate(priority?: UpdatePriority): void;
  enqueueEffect(slot: EffectSlot): void;
  enqueueLayoutEffect(slot: EffectSlot): void;
  readStateValue(slot: StateSlot): unknown;
  commitStateUpdates(): void;
  abortStateUpdates(): void;
}

export type RefObject<T> = {
  current: T;
};

export type RefSlot = {
  kind: "ref";
  value: RefObject<unknown>;
};
