import { HookRuntime } from "../hooks/runtime.js";
import type { FunctionComponent, VNode, VNodeChild, VNodeKey } from "./vdom.js";
import { Fragment } from "./vdom.js";
import { getCSSForClassNames } from "../styles/css-modules.js";
import { getHotComponentId, subscribeToHotComponent } from "../hmr.js";
import { getGlobalStyles } from "../styles/global-styles.js";
import { Suspense } from "../async/suspense.js";
import { ErrorBoundary } from "./error-boundary.js";
import { Portal, type PortalTarget } from "./portal.js";
import {
  isErrorFallback,
  isEventHandler,
  isFormAction,
  isFragment,
  isPortalTarget,
  isPromiseLike,
  isStyleObject,
} from "./type-guards.js";

const nodeKeys = new WeakMap<Node, VNodeKey>();
const selectDefaultValues = new WeakMap<
  HTMLSelectElement,
  ReadonlySet<string>
>();

interface PortalState {
  target: PortalTarget;
  container: HTMLElement;
}
interface SuspenseBoundary {
  suspend(promise: PromiseLike<unknown>): void;
}

interface FunctionComponentHost extends HTMLElement {
  matchesComponent(component: FunctionComponent): boolean;
  updateComponent(
    component: FunctionComponent,
    renderComponent: () => VNodeChild,
    suspenseBoundary?: SuspenseBoundary,
    errorBoundary?: ErrorBoundaryContext,
    props?: Readonly<Record<string, unknown>>,
  ): void;
}

interface ErrorBoundaryContext {
  capture(error: unknown): void;
}

const elementProps = new WeakMap<
  HTMLElement,
  Readonly<Record<string, unknown>>
>();
const portalStates = new WeakMap<Comment, PortalState>();
const portalContainers = new WeakSet<HTMLElement>();
const formActionListeners = new WeakMap<HTMLFormElement, EventListener>();

const componentHostTags = new Set<string>();

function isFunctionComponentHost(
  node: Node | undefined,
): node is FunctionComponentHost {
  return node instanceof HTMLElement && componentHostTags.has(node.localName);
}

function getChildKey(child: VNodeChild): VNodeKey | undefined {
  if (child instanceof Node || typeof child !== "object" || child === null) {
    return undefined;
  }

  return (child as VNode).key;
}

function getComponentTag(component: FunctionComponent): string {
  const hostId = getHotComponentId(component);

  if (hostId) {
    const suffix = Array.from(new TextEncoder().encode(hostId), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");

    return `r-hot-${suffix}`;
  }

  const name = component.name
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `r-${name || "anonymous"}`;
}

function disposePortals(node: Node): void {
  if (node.nodeType === Node.COMMENT_NODE) {
    const anchor = node as Comment;
    const state = portalStates.get(anchor);

    if (state) {
      disposePortals(state.container);
      state.container.remove();
      portalContainers.delete(state.container);
      portalStates.delete(anchor);
    }
  }

  if (node instanceof HTMLElement && node.shadowRoot) {
    disposePortals(node.shadowRoot);
  }

  for (const child of Array.from(node.childNodes)) {
    disposePortals(child);
  }
}

function toCssPropertyName(name: string): string {
  return name.startsWith("--")
    ? name
    : name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function updateFormAction(
  form: HTMLFormElement,
  previousValue: unknown,
  value: unknown,
): boolean {
  if (typeof previousValue === "function") {
    const previousListener = formActionListeners.get(form);

    if (previousListener) {
      form.removeEventListener("submit", previousListener);
      formActionListeners.delete(form);
    }
  }

  if (!isFormAction(value)) return false;

  const listener: EventListener = (event) => {
    event.preventDefault();
    value(new FormData(form));
  };

  formActionListeners.set(form, listener);
  form.addEventListener("submit", listener);

  return true;
}

function updateInlineStyles(
  element: HTMLElement,
  previousValue: unknown,
  value: unknown,
): void {
  const previous = isStyleObject(previousValue) ? previousValue : {};

  if (value !== null && value !== undefined && !isStyleObject(value)) {
    throw new TypeError("The style prop must be an object");
  }

  const next = isStyleObject(value) ? value : {};
  const names = new Set([...Object.keys(previous), ...Object.keys(next)]);

  for (const name of names) {
    const styleValue = next[name];
    const property = toCssPropertyName(name);

    if (styleValue === undefined || styleValue === null || styleValue === "") {
      element.style.removeProperty(property);
    } else if (typeof styleValue === "string") {
      element.style.setProperty(property, styleValue);
    } else {
      throw new TypeError(`The style value for "${name}" must be a string.`);
    }
  }
}

function updateSelectValue(select: HTMLSelectElement, value: unknown): void {
  const isArray = Array.isArray(value);

  if (select.multiple !== isArray) {
    throw new TypeError(
      "A single select requires a scalar value; a multiple select requires an array.",
    );
  }

  const values = new Set(
    (isArray ? value : [value]).map((item) => String(item)),
  );

  for (const option of Array.from(select.options)) {
    option.selected = values.has(option.value);
  }
}

function updateSelectDefaultValue(
  select: HTMLSelectElement,
  value: unknown,
): void {
  const isArray = Array.isArray(value);

  if (select.multiple !== isArray) {
    throw new TypeError(
      "A single select requires a scalar defaultValue; a multiple select requires an array.",
    );
  }

  const values = new Set(
    (isArray ? value : [value]).map((item) => String(item)),
  );

  const previousValues = selectDefaultValues.get(select);
  const valuesChanged =
    previousValues === undefined ||
    previousValues.size !== values.size ||
    [...values].some((item) => !previousValues.has(item));

  for (const option of Array.from(select.options)) {
    const selected = values.has(option.value);
    option.defaultSelected = selected;

    if (selected) {
      option.setAttribute("selected", "");
    } else {
      option.removeAttribute("selected");
    }

    if (valuesChanged) {
      option.selected = selected;
    }
  }

  selectDefaultValues.set(select, values);
}

function updateDOMProperty(
  element: HTMLElement,
  name: string,
  value: unknown,
): boolean {
  let propertyValue: unknown;

  if ((name === "value" || name === "defaultValue") && name in element) {
    propertyValue = value === null || value === undefined ? "" : String(value);
  } else if (
    [
      "checked",
      "defaultChecked",
      "selected",
      "disabled",
      "multiple",
      "readOnly",
      "required",
    ].includes(name) &&
    name in element
  ) {
    propertyValue = Boolean(value);
  } else {
    return false;
  }

  if (!Reflect.set(element, name, propertyValue)) {
    throw new TypeError(`Cannot set DOM property "${name}".`);
  }

  return true;
}

function flattenChildren(children: readonly VNodeChild[]): VNodeChild[] {
  const result: VNodeChild[] = [];

  for (const child of children) {
    if (Array.isArray(child)) {
      result.push(...flattenChildren(child));
    } else if (isFragment(child)) {
      result.push(...flattenChildren(child.children));
    } else if (
      child !== null &&
      child !== undefined &&
      typeof child !== "boolean"
    ) {
      result.push(child);
    }
  }

  return result;
}

function collectCSSModuleStyles(children: readonly VNodeChild[]): string[] {
  const stylesheets = new Set<string>();

  function visit(child: VNodeChild): void {
    if (Array.isArray(child)) {
      child.forEach(visit);
      return;
    }

    if (
      child === null ||
      child === undefined ||
      typeof child === "boolean" ||
      typeof child === "string" ||
      typeof child === "number" ||
      child instanceof Node
    ) {
      return;
    }

    const vnode = child as VNode;

    if (vnode.type === Fragment) {
      vnode.children.forEach(visit);
      return;
    }

    if (typeof vnode.type !== "string") return;

    const className = vnode.props.className;

    if (typeof className === "string") {
      getCSSForClassNames(className).forEach((css) => stylesheets.add(css));
    }

    vnode.children.forEach(visit);
  }

  children.forEach(visit);
  return [...stylesheets];
}

function updateElementProps(
  element: HTMLElement,
  props: Readonly<Record<string, unknown>>,
): void {
  const previous = elementProps.get(element) ?? {};
  const names = new Set([...Object.keys(previous), ...Object.keys(props)]);

  for (const name of names) {
    const oldValue = previous[name];
    const value = props[name];

    if (Object.is(oldValue, value)) continue;

    if (
      element.localName === "input" &&
      String(props.type ?? "").toLowerCase() === "file" &&
      (name === "value" || name === "defaultValue") &&
      value !== null &&
      value !== undefined &&
      String(value) !== ""
    ) {
      throw new TypeError(
        `Cannot set a non-empty "${name}" on an <input type="file">.`,
      );
    }

    if (name === "style") {
      updateInlineStyles(element, oldValue, value);
      continue;
    }

    if (name === "action" && element.localName === "form") {
      if (updateFormAction(element as HTMLFormElement, oldValue, value)) {
        continue;
      }
    }

    if (name === "defaultValue" && element.localName === "select") {
      continue;
    }

    if (name === "defaultSelected" && element.localName === "option") {
      if (value) {
        element.setAttribute("selected", "");
      } else {
        element.removeAttribute("selected");
      }

      continue;
    }

    if (updateDOMProperty(element, name, value)) continue;

    if (name.startsWith("on") && isEventHandler(oldValue)) {
      element.removeEventListener(name.slice(2).toLowerCase(), oldValue);
    }

    if (name.startsWith("on") && isEventHandler(value)) {
      element.addEventListener(name.slice(2).toLowerCase(), value);
    } else {
      const attributeName = name === "className" ? "class" : name;

      if (value === false || value === null || value === undefined) {
        element.removeAttribute(attributeName);
      } else {
        element.setAttribute(attributeName, String(value));
      }
    }
  }

  elementProps.set(element, props);
}

function reconcilePortal(
  current: ChildNode | undefined,
  vnode: VNode,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): Comment {
  const target = vnode.props.target;

  if (!isPortalTarget(target)) {
    throw new TypeError("Portal requires an HTMLElement or ShadowRoot target.");
  }

  const currentAnchor =
    current?.nodeType === Node.COMMENT_NODE ? (current as Comment) : undefined;
  const existingState = currentAnchor
    ? portalStates.get(currentAnchor)
    : undefined;

  let anchor: Comment;
  let state: PortalState;

  if (currentAnchor && existingState) {
    anchor = currentAnchor;
    state = existingState;
  } else {
    anchor = document.createComment("relement-portal");

    const container = document.createElement("div");
    portalContainers.add(container);
    container.setAttribute("data-relement-portal", "");
    container.style.display = "contents";

    state = { target, container };
    portalStates.set(anchor, state);
    target.appendChild(container);
  }

  if (state.target !== target) {
    target.appendChild(state.container);
    state.target = target;
  }

  reconcileChildren(
    state.container,
    vnode.children,
    undefined,
    suspenseBoundary,
    errorBoundary,
  );

  return anchor;
}

function reconcileChild(
  current: ChildNode | undefined,
  child: VNodeChild,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): Node {
  if (typeof child === "string" || typeof child === "number") {
    const text = String(child);

    if (current?.nodeType === Node.TEXT_NODE) {
      current.textContent = text;
      return current;
    }

    return document.createTextNode(text);
  }

  if (child instanceof Node) {
    return child;
  }

  const vnode = child as VNode;

  if (vnode.type === Fragment) {
    throw new Error("Fragment nodes must be flattened before reconciliation.");
  }

  if (vnode.type === Portal) {
    return reconcilePortal(current, vnode, suspenseBoundary, errorBoundary);
  }

  if (typeof vnode.type !== "string") {
    const renderComponent = vnode.renderComponent;

    if (!renderComponent) {
      throw new Error("Function component VNode has no render function.");
    }

    const tag = ensureComponentHost(vnode.type);

    if (isFunctionComponentHost(current)) {
      if (current.matchesComponent(vnode.type)) {
        current.updateComponent(
          vnode.type,
          renderComponent,
          suspenseBoundary,
          errorBoundary,
          vnode.props,
        );
        return current;
      }
    }

    const host = document.createElement(tag) as FunctionComponentHost;
    host.updateComponent(
      vnode.type,
      renderComponent,
      suspenseBoundary,
      errorBoundary,
      vnode.props,
    );
    return host;
  }

  const element =
    current instanceof HTMLElement &&
    current.localName === vnode.type.toLowerCase()
      ? current
      : document.createElement(vnode.type);

  updateElementProps(element, vnode.props);

  const children =
    element.localName === "textarea" &&
    vnode.children.length === 0 &&
    vnode.props.defaultValue !== null &&
    vnode.props.defaultValue !== undefined
      ? [String(vnode.props.defaultValue)]
      : vnode.children;

  reconcileChildren(
    element,
    children,
    undefined,
    suspenseBoundary,
    errorBoundary,
  );

  if (element.localName === "select") {
    const select = element as HTMLSelectElement;
    const defaultValue = vnode.props.defaultValue;
    const value = vnode.props.value;

    if (defaultValue !== null && defaultValue !== undefined) {
      updateSelectDefaultValue(select, defaultValue);
    }

    if (value !== null && value !== undefined) {
      updateSelectValue(select, value);
    }
  }

  return element;
}

export function reconcileChildren(
  parent: HTMLElement | ShadowRoot,
  children: readonly VNodeChild[],
  styleElement?: HTMLStyleElement,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): void {
  const nextChildren = flattenChildren(children);

  if (styleElement) {
    styleElement.setAttribute("data-relement-styles", "");
    styleElement.textContent = [
      ...getGlobalStyles(),
      ...collectCSSModuleStyles(nextChildren),
    ].join("\n");

    if (styleElement.textContent) {
      nextChildren.push(styleElement);
    }
  }

  const previous = Array.from(parent.childNodes);
  const previousNodes = new Set<Node>(previous);
  const usedNodes = new Set<Node>();
  const keys = new Set<VNodeKey>();

  for (const child of nextChildren) {
    const key = getChildKey(child);

    if (key === undefined) continue;
    if (keys.has(key)) {
      throw new Error(`Duplicate key "${key}" among siblings.`);
    }

    keys.add(key);
  }

  for (let index = 0; index < nextChildren.length; index += 1) {
    const child = nextChildren[index];
    const key = getChildKey(child);

    const current =
      key === undefined
        ? previous[index] &&
          !usedNodes.has(previous[index]) &&
          !nodeKeys.has(previous[index])
          ? previous[index]
          : undefined
        : previous.find(
            (node) => !usedNodes.has(node) && nodeKeys.get(node) === key,
          );

    const next = reconcileChild(
      current,
      child,
      suspenseBoundary,
      errorBoundary,
    );

    if (previousNodes.has(next)) {
      usedNodes.add(next);
    }

    if (key === undefined) {
      nodeKeys.delete(next);
    } else {
      nodeKeys.set(next, key);
    }

    const position = parent.childNodes.item(index);

    if (next !== position) {
      parent.insertBefore(next, position);
    }
  }

  for (const node of previous) {
    if (
      !usedNodes.has(node) &&
      node.parentNode === parent &&
      !(node instanceof HTMLElement && portalContainers.has(node))
    ) {
      disposePortals(node);
      parent.removeChild(node);
    }
  }
}

function ensureComponentHost(component: FunctionComponent): string {
  const tag = getComponentTag(component);

  if (customElements.get(tag)) {
    if (!componentHostTags.has(tag)) {
      throw new Error(`Custom element "${tag}" is already registered`);
    }

    return tag;
  }

  class RelementFunctionComponent extends HTMLElement {
    #component: FunctionComponent | undefined;
    #renderComponent: (() => VNodeChild) | undefined;
    #shadowRoot: ShadowRoot;
    #hooks: HookRuntime;
    #styleElement = document.createElement("style");
    #unsubscribeHotUpdate: (() => void) | undefined;
    #parentSuspenseBoundary: SuspenseBoundary | undefined;
    #suspenseBoundary: SuspenseBoundary | undefined;
    #parentErrorBoundary: ErrorBoundaryContext | undefined;
    #errorBoundary: ErrorBoundaryContext | undefined;
    #pendingPromises = new Set<PromiseLike<unknown>>();
    #showFallback = false;
    #capturedError: unknown;
    #hasCapturedError = false;
    #props: Readonly<Record<string, unknown>> = {};

    constructor() {
      super();
      this.#shadowRoot = this.attachShadow({ mode: "open" });
      this.#hooks = new HookRuntime(
        () => this.update(),
        () => this.isConnected,
      );
    }

    connectedCallback(): void {
      const currentComponent = this.#component;
      const hotId = currentComponent
        ? getHotComponentId(currentComponent)
        : undefined;

      if (hotId && !this.#unsubscribeHotUpdate) {
        this.#unsubscribeHotUpdate = subscribeToHotComponent(hotId, () =>
          this.update(),
        );
      }

      this.update();
    }

    disconnectedCallback(): void {
      this.#unsubscribeHotUpdate?.();
      this.#unsubscribeHotUpdate = undefined;
      this.#hooks.disconnect();
    }

    matchesComponent(candidate: FunctionComponent): boolean {
      return this.#component === candidate;
    }

    updateComponent(
      nextComponent: FunctionComponent,
      renderComponent: () => VNodeChild,
      suspenseBoundary?: SuspenseBoundary,
      errorBoundary?: ErrorBoundaryContext,
      props?: Readonly<Record<string, unknown>>,
    ): void {
      this.#component = nextComponent;
      this.#renderComponent = renderComponent;
      this.#parentSuspenseBoundary = suspenseBoundary;
      this.#suspenseBoundary =
        nextComponent === Suspense
          ? { suspend: (promise) => this.suspend(promise) }
          : suspenseBoundary;
      this.#parentErrorBoundary = errorBoundary;
      this.#errorBoundary =
        nextComponent === ErrorBoundary
          ? { capture: (error) => this.capture(error) }
          : errorBoundary;
      this.#props = props ?? {};

      if (this.isConnected) {
        this.update();
      }
    }

    private suspend(promise: PromiseLike<unknown>): void {
      if (this.#pendingPromises.has(promise)) return;

      this.#pendingPromises.add(promise);
      this.#showFallback = true;

      queueMicrotask(() => {
        if (this.isConnected) this.update();
      });

      void Promise.resolve(promise).then(
        () => this.retry(promise),
        () => this.retry(promise),
      );
    }

    private retry(promise: PromiseLike<unknown>): void {
      this.#pendingPromises.delete(promise);

      if (this.#pendingPromises.size > 0) return;

      this.#showFallback = false;
      if (this.isConnected) this.update();
    }

    private capture(error: unknown): void {
      if (this.#hasCapturedError) return;

      this.#capturedError = error;
      this.#hasCapturedError = true;

      queueMicrotask(() => {
        if (this.isConnected) this.update();
      });
    }

    private update(): void {
      const currentComponent = this.#component;

      if (!currentComponent) {
        throw new Error("Function component host has not been initialized.");
      }

      const renderComponent = this.#renderComponent;

      if (!renderComponent) {
        throw new Error("Function component host has no render function.");
      }

      const isSuspenseBoundary = currentComponent === Suspense;
      const isErrorBoundary = currentComponent === ErrorBoundary;
      const showingErrorFallback = isErrorBoundary && this.#hasCapturedError;
      const errorBoundaryForView = showingErrorFallback
        ? this.#parentErrorBoundary
        : this.#errorBoundary;

      const childSuspenseBoundary =
        isSuspenseBoundary && this.#showFallback
          ? this.#parentSuspenseBoundary
          : this.#suspenseBoundary;
      const childErrorBoundary = showingErrorFallback
        ? this.#parentErrorBoundary
        : this.#errorBoundary;

      try {
        let view: VNodeChild;

        if (showingErrorFallback) {
          const fallback = this.#props.fallback;

          if (!isErrorFallback(fallback)) {
            throw new TypeError("ErrorBoundary requires a fallback function.");
          }

          view = fallback(this.#capturedError);
        } else if (isSuspenseBoundary && this.#showFallback) {
          view = this.#props.fallback as VNodeChild;
        } else {
          view = this.#hooks.render(renderComponent);
        }

        reconcileChildren(
          this.#shadowRoot,
          [view],
          this.#styleElement,
          childSuspenseBoundary,
          childErrorBoundary,
        );
        this.#hooks.commitEffects();
      } catch (error) {
        if (isPromiseLike(error)) {
          if (this.#parentSuspenseBoundary) {
            this.#parentSuspenseBoundary.suspend(error);
            return;
          }

          throw error;
        }

        if (errorBoundaryForView) {
          errorBoundaryForView.capture(error);
          return;
        }

        throw error;
      }
    }
  }

  customElements.define(tag, RelementFunctionComponent);
  componentHostTags.add(tag);

  return tag;
}
