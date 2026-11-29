import type { ErrorBoundaryProps } from "./error-boundary.js";
import type { PortalTarget } from "./portal.js";
import { Fragment, type VNode, type VNodeChild } from "./vdom.js";

export function isFragment(child: VNodeChild): child is VNode {
  return (
    typeof child === "object" &&
    child !== null &&
    !(child instanceof Node) &&
    (child as VNode).type === Fragment
  );
}

export function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    "then" in value &&
    typeof value.then === "function"
  );
}

export function isErrorFallback(
  value: unknown,
): value is ErrorBoundaryProps["fallback"] {
  return typeof value === "function";
}

export function isStyleObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPortalTarget(value: unknown): value is PortalTarget {
  return (
    value instanceof HTMLElement ||
    (value instanceof Node &&
      value.nodeType === Node.DOCUMENT_FRAGMENT_NODE &&
      "host" in value)
  );
}

export function isEventHandler(value: unknown): value is EventListener {
  return typeof value === "function";
}

export type FormAction = (formData: FormData) => unknown;

export function isFormAction(value: unknown): value is FormAction {
  return typeof value === "function";
}
