import { runTransition, TransitionScope } from "../core/update-priority.js";
import { useRef } from "./use-ref.js";
import { useState } from "./use-state.js";

export type TransitionStarter = (callback: () => void) => void;

export function useTransition(): [boolean, TransitionStarter] {
  const [isPending, setIsPending] = useState(false);
  const scopes = useRef(new Set<TransitionScope>());

  const start: TransitionStarter = (callback) => {
    const scope = new TransitionScope();
    scopes.current.add(scope);
    setIsPending(true);

    try {
      runTransition(callback, scope);
    } finally {
      void scope.completion.then(() => {
        scopes.current.delete(scope);

        if (scopes.current.size === 0) {
          setIsPending(false);
        }
      });
    }
  };

  return [isPending, start];
}
