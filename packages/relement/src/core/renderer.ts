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
import { updateScheduler } from "./scheduler.js";
import {
  getCurrentUpdatePriority,
  withUpdatePriority,
} from "./update-priority.js";
import { definedElementPropReceivers } from "./defined-element-props.js";
import { getMemoOptions, shallowEqualProps } from "./memo.js";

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
    plan?: RenderPlan,
  ): RenderPreparation<void>;
}

interface ErrorBoundaryContext {
  capture(error: unknown): void;
}

type PlannedMutation = {
  apply: () => void;
  rollback: () => void;
};

type RenderPlan = {
  mutations: PlannedMutation[];
  afterMutations: Array<() => void>;
  aborts: Array<() => void>;
};

type RenderPreparation<T = void> = Generator<void, T, void>;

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

function runPreparationToCompletion<T>(preparation: RenderPreparation<T>): T {
  let result = preparation.next();

  while (!result.done) {
    result = preparation.next();
  }

  return result.value;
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
  validateInlineStyles(value);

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

function validateInlineStyles(value: unknown): void {
  if (value !== null && value !== undefined && !isStyleObject(value)) {
    throw new TypeError("The style prop must be an object");
  }

  const next = isStyleObject(value) ? value : {};

  for (const [name, styleValue] of Object.entries(next)) {
    if (
      styleValue !== undefined &&
      styleValue !== null &&
      styleValue !== "" &&
      typeof styleValue !== "string"
    ) {
      throw new TypeError(`The style value for "${name}" must be a string.`);
    }
  }
}

function updateElementProps(
  element: HTMLElement,
  props: Readonly<Record<string, unknown>>,
): void {
  const previous = elementProps.get(element) ?? {};
  const propReceiver = definedElementPropReceivers.get(element);
  const jsxProps: Record<string, unknown> = {};

  if (propReceiver) {
    for (const [name, value] of Object.entries(props)) {
      const isCompleteValue =
        value !== null &&
        (typeof value === "object" || typeof value === "function");

      if (
        name !== "children" &&
        (!propReceiver.observedAttributes.has(name) || isCompleteValue)
      ) {
        jsxProps[name] = value;
      }
    }
  }

  const names = new Set([...Object.keys(previous), ...Object.keys(props)]);

  for (const name of names) {
    const oldValue = previous[name];
    const value = props[name];

    if (propReceiver && name === "children") continue;

    const shouldUsePropChannel =
      propReceiver !== undefined &&
      (!propReceiver.observedAttributes.has(name) ||
        (value !== null &&
          (typeof value === "object" || typeof value === "function")));

    if (Object.is(oldValue, value)) continue;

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
    } else if (!shouldUsePropChannel) {
      const attributeName = name === "className" ? "class" : name;

      if (value === false || value === null || value === undefined) {
        element.removeAttribute(attributeName);
      } else {
        element.setAttribute(attributeName, String(value));
      }
    }
  }

  propReceiver?.setProps(jsxProps);
  elementProps.set(element, props);
}

function* reconcilePortal(
  current: ChildNode | undefined,
  vnode: VNode,
  plan: RenderPlan,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): RenderPreparation<Comment> {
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
    const newAnchor = document.createComment("relement-portal");
    const container = document.createElement("div");
    const newState: PortalState = { target, container };

    container.setAttribute("data-relement-portal", "");
    container.style.display = "contents";

    anchor = newAnchor;
    state = newState;

    plan.mutations.push({
      apply: () => {
        portalContainers.add(container);
        portalStates.set(newAnchor, newState);
        target.appendChild(container);
      },
      rollback: () => {
        container.remove();
        portalContainers.delete(container);
        portalStates.delete(newAnchor);
      },
    });
  }

  if (state.target !== target) {
    const previousTarget = state.target;
    const previousParent = state.container.parentNode;
    const previousNextSibling = state.container.nextSibling;

    plan.mutations.push({
      apply: () => {
        target.appendChild(state.container);
        state.target = target;
      },
      rollback: () => {
        if (previousParent) {
          const reference =
            previousNextSibling?.parentNode === previousParent
              ? previousNextSibling
              : null;

          previousParent.insertBefore(state.container, reference);
        }

        state.target = previousTarget;
      },
    });
  }

  yield* prepareChildren(
    state.container,
    vnode.children,
    plan,
    undefined,
    suspenseBoundary,
    errorBoundary,
  );

  return anchor;
}

function* reconcileChild(
  current: ChildNode | undefined,
  child: VNodeChild,
  plan: RenderPlan,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): RenderPreparation<Node> {
  if (typeof child === "string" || typeof child === "number") {
    const text = String(child);

    if (current?.nodeType === Node.TEXT_NODE) {
      const textNode = current;
      const previousText = textNode.textContent;

      plan.mutations.push({
        apply: () => {
          textNode.textContent = text;
        },
        rollback: () => {
          textNode.textContent = previousText;
        },
      });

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
    return yield* reconcilePortal(
      current,
      vnode,
      plan,
      suspenseBoundary,
      errorBoundary,
    );
  }

  if (typeof vnode.type !== "string") {
    const component = vnode.type;
    const renderComponent = vnode.renderComponent;

    if (!renderComponent) {
      throw new Error("Function component VNode has no render function.");
    }

    const tag = ensureComponentHost(component);

    if (isFunctionComponentHost(current)) {
      if (current.matchesComponent(component)) {
        yield* current.updateComponent(
          component,
          renderComponent,
          suspenseBoundary,
          errorBoundary,
          vnode.componentProps ?? vnode.props,
          plan,
        );

        return current;
      }
    }

    const host = document.createElement(tag) as FunctionComponentHost;

    yield* host.updateComponent(
      component,
      renderComponent,
      suspenseBoundary,
      errorBoundary,
      vnode.componentProps ?? vnode.props,
      plan,
    );

    return host;
  }

  const element =
    current instanceof HTMLElement &&
    current.localName === vnode.type.toLowerCase()
      ? current
      : document.createElement(vnode.type);

  validateInlineStyles(vnode.props.style);

  if (element.localName === "select") {
    const multiple =
      typeof vnode.props.multiple === "boolean"
        ? vnode.props.multiple
        : (element as HTMLSelectElement).multiple;

    for (const name of ["value", "defaultValue"]) {
      const value = vnode.props[name];

      if (value !== null && value !== undefined) {
        const isArray = Array.isArray(value);

        if (multiple !== isArray) {
          throw new TypeError(
            multiple
              ? `A multiple select requires an array ${name}.`
              : `A single select requires a scalar ${name}.`,
          );
        }
      }
    }
  }

  if (
    element.localName === "input" &&
    String(vnode.props.type ?? "").toLowerCase() === "file"
  ) {
    for (const name of ["value", "defaultValue"]) {
      const value = vnode.props[name];

      if (value !== null && value !== undefined && String(value) !== "") {
        throw new TypeError(
          `Cannot set a non-empty "${name}" on an <input type="file">.`,
        );
      }
    }
  }

  if (element === current) {
    let previousProps: Readonly<Record<string, unknown>> = {};

    plan.mutations.push({
      apply: () => {
        previousProps = elementProps.get(element) ?? {};
        updateElementProps(element, vnode.props);
      },
      rollback: () => {
        updateElementProps(element, previousProps);
      },
    });
  } else {
    updateElementProps(element, vnode.props);
  }

  const children =
    element.localName === "textarea" &&
    vnode.children.length === 0 &&
    vnode.props.defaultValue !== null &&
    vnode.props.defaultValue !== undefined
      ? [String(vnode.props.defaultValue)]
      : vnode.children;

  yield* prepareChildren(
    element,
    children,
    plan,
    undefined,
    suspenseBoundary,
    errorBoundary,
  );

  if (element.localName === "select") {
    const select = element as HTMLSelectElement;
    const defaultValue = vnode.props.defaultValue;
    const value = vnode.props.value;

    let previousOptions: Array<{
      option: HTMLOptionElement;
      selected: boolean;
      defaultSelected: boolean;
      hasSelectedAttribute: boolean;
    }> = [];
    let previousDefaultValues: ReadonlySet<string> | undefined;

    plan.mutations.push({
      apply: () => {
        previousOptions = Array.from(select.options).map((option) => ({
          option,
          selected: option.selected,
          defaultSelected: option.defaultSelected,
          hasSelectedAttribute: option.hasAttribute("selected"),
        }));
        previousDefaultValues = selectDefaultValues.get(select);

        if (defaultValue !== null && defaultValue !== undefined) {
          updateSelectDefaultValue(select, defaultValue);
        }

        if (value !== null && value !== undefined) {
          updateSelectValue(select, value);
        }
      },
      rollback: () => {
        for (const snapshot of previousOptions) {
          if (snapshot.hasSelectedAttribute) {
            snapshot.option.setAttribute("selected", "");
          } else {
            snapshot.option.removeAttribute("selected");
          }

          snapshot.option.defaultSelected = snapshot.defaultSelected;
          snapshot.option.selected = snapshot.selected;
        }

        if (previousDefaultValues) {
          selectDefaultValues.set(select, previousDefaultValues);
        } else {
          selectDefaultValues.delete(select);
        }
      },
    });
  }

  return element;
}

function commitRenderPlan(plan: RenderPlan): void {
  const attempted: PlannedMutation[] = [];

  try {
    for (const mutation of plan.mutations) {
      attempted.push(mutation);
      mutation.apply();
    }
  } catch (error) {
    const cleanupErrors: unknown[] = [];

    for (const mutation of attempted.reverse()) {
      try {
        mutation.rollback();
      } catch (rollbackError) {
        cleanupErrors.push(rollbackError);
      }
    }

    for (const abort of plan.aborts) {
      try {
        abort();
      } catch (abortError) {
        cleanupErrors.push(abortError);
      }
    }

    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        cleanupErrors,
        "Render commit failed and cleanup was incomplete",
        { cause: error },
      );
    }

    throw error;
  }

  for (const afterMutation of plan.afterMutations) {
    afterMutation();
  }
}

export function reconcileChildren(
  parent: HTMLElement | ShadowRoot,
  children: readonly VNodeChild[],
  styleElement?: HTMLStyleElement,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): void {
  const plan: RenderPlan = { mutations: [], afterMutations: [], aborts: [] };

  try {
    runPreparationToCompletion(
      prepareChildren(
        parent,
        children,
        plan,
        styleElement,
        suspenseBoundary,
        errorBoundary,
      ),
    );
  } catch (error) {
    for (const abort of plan.aborts) {
      abort();
    }

    throw error;
  }

  commitRenderPlan(plan);
}

function* prepareChildren(
  parent: HTMLElement | ShadowRoot,
  children: readonly VNodeChild[],
  plan: RenderPlan,
  styleElement?: HTMLStyleElement,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
): RenderPreparation {
  const nextChildren = flattenChildren(children);

  if (styleElement) {
    const styleText = [
      ...getGlobalStyles(),
      ...collectCSSModuleStyles(nextChildren),
    ].join("\n");

    let previousStyleAttribute: string | null = null;
    let previousStyleText = "";

    plan.mutations.push({
      apply: () => {
        previousStyleAttribute = styleElement.getAttribute(
          "data-relement-styles",
        );
        previousStyleText = styleElement.textContent ?? "";

        styleElement.setAttribute("data-relement-styles", "");
        styleElement.textContent = styleText;
      },
      rollback: () => {
        if (previousStyleAttribute === null) {
          styleElement.removeAttribute("data-relement-styles");
        } else {
          styleElement.setAttribute(
            "data-relement-styles",
            previousStyleAttribute,
          );
        }

        styleElement.textContent = previousStyleText;
      },
    });

    if (styleText) {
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

  const nextNodes: Node[] = [];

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

    const next = yield* reconcileChild(
      current,
      child,
      plan,
      suspenseBoundary,
      errorBoundary,
    );

    if (previousNodes.has(next)) {
      usedNodes.add(next);
    }

    nextNodes.push(next);

    const previousKey = nodeKeys.get(next);

    plan.mutations.push({
      apply: () => {
        if (key === undefined) {
          nodeKeys.delete(next);
        } else {
          nodeKeys.set(next, key);
        }
      },
      rollback: () => {
        if (previousKey === undefined) {
          nodeKeys.delete(next);
        } else {
          nodeKeys.set(next, previousKey);
        }
      },
    });

    yield;
  }

  const originalLocations = new Map<
    Node,
    { parent: Node | null; nextSibling: Node | null }
  >();

  for (const node of nextNodes) {
    originalLocations.set(node, {
      parent: node.parentNode,
      nextSibling: node.nextSibling,
    });
  }

  const removeNodes = previous.filter(
    (node) =>
      !usedNodes.has(node) &&
      !(node instanceof HTMLElement && portalContainers.has(node)),
  );

  plan.mutations.push({
    apply: () => {
      for (let index = 0; index < nextNodes.length; index += 1) {
        const next = nextNodes[index];
        const position = parent.childNodes.item(index);

        if (next !== position) {
          parent.insertBefore(next, position);
        }
      }

      for (const node of removeNodes) {
        if (node.parentNode === parent) {
          parent.removeChild(node);
        }
      }
    },
    rollback: () => {
      for (const node of Array.from(parent.childNodes)) {
        if (!previousNodes.has(node)) {
          parent.removeChild(node);
        }
      }

      for (const node of previous) {
        parent.appendChild(node);
      }

      for (const node of [...nextNodes].reverse()) {
        const original = originalLocations.get(node);

        if (original?.parent && original.parent !== parent) {
          const reference =
            original.nextSibling?.parentNode === original.parent
              ? original.nextSibling
              : null;

          original.parent.insertBefore(node, reference);
        }
      }
    },
  });

  plan.afterMutations.push(() => {
    for (const node of removeNodes) {
      disposePortals(node);
    }
  });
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
    #skipNextConnectedUpdate = false;
    #transitionPlan: RenderPlan | undefined;
    #transitionPreparation: RenderPreparation<void> | undefined;
    #transitionErrorBoundary: ErrorBoundaryContext | undefined;
    #transitionContinuation = (): void => this.continueTransition();
    #hasRendered = false;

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

      if (this.#skipNextConnectedUpdate) {
        this.#skipNextConnectedUpdate = false;
        return;
      }

      this.update();
    }

    disconnectedCallback(): void {
      this.#unsubscribeHotUpdate?.();
      this.#unsubscribeHotUpdate = undefined;
      this.cancelTransitionPreparation();
      this.#hooks.disconnect();
    }

    matchesComponent(candidate: FunctionComponent): boolean {
      return this.#component === candidate;
    }

    *updateComponent(
      nextComponent: FunctionComponent,
      renderComponent: () => VNodeChild,
      suspenseBoundary?: SuspenseBoundary,
      errorBoundary?: ErrorBoundaryContext,
      props?: Readonly<Record<string, unknown>>,
      plan?: RenderPlan,
    ): RenderPreparation<void> {
      const nextProps = props ?? {};
      const memoOptions = getMemoOptions(nextComponent);

      const canSkipRender =
        this.#component === nextComponent &&
        this.#hasRendered &&
        memoOptions !== undefined &&
        this.#parentSuspenseBoundary === suspenseBoundary &&
        this.#parentErrorBoundary === errorBoundary &&
        (memoOptions.arePropsEqual
          ? memoOptions.arePropsEqual(this.#props, nextProps)
          : shallowEqualProps(this.#props, nextProps));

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
      this.#props = nextProps;

      if (canSkipRender) return;

      if (plan) {
        if (!this.isConnected) {
          this.#skipNextConnectedUpdate = true;
        }

        yield* this.prepareUpdate(plan);
      } else if (this.isConnected) {
        this.update();
      }
    }

    private cancelTransitionPreparation(): void {
      updateScheduler.cancel(this.#transitionContinuation);

      const plan = this.#transitionPlan;
      this.#transitionPlan = undefined;
      this.#transitionPreparation = undefined;
      this.#transitionErrorBoundary = undefined;

      for (const abort of plan?.aborts ?? []) {
        abort();
      }
    }

    private startTransitionPreparation(): void {
      this.cancelTransitionPreparation();

      const plan: RenderPlan = {
        mutations: [],
        afterMutations: [],
        aborts: [],
      };

      this.#transitionPlan = plan;
      this.#transitionPreparation = this.prepareUpdate(plan);
      updateScheduler.schedule(this.#transitionContinuation, "transition");
    }

    private continueTransition(): void {
      const plan = this.#transitionPlan;
      const preparation = this.#transitionPreparation;

      if (!plan || !preparation) return;

      try {
        withUpdatePriority("transition", () => {
          const result = preparation.next();

          if (!result.done) {
            updateScheduler.schedule(
              this.#transitionContinuation,
              "transition",
            );
            return;
          }

          const errorBoundary = this.#transitionErrorBoundary;
          this.#transitionPlan = undefined;
          this.#transitionPreparation = undefined;
          this.#transitionErrorBoundary = undefined;

          try {
            commitRenderPlan(plan);
          } catch (error) {
            this.handleUpdateError(error, errorBoundary);
          }
        });
      } catch (error) {
        this.cancelTransitionPreparation();
        throw error;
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

    private handleUpdateError(
      error: unknown,
      errorBoundaryForView: ErrorBoundaryContext | undefined,
    ): void {
      this.#hooks.abortStateUpdates();

      if (isPromiseLike(error)) {
        const parentSuspenseBoundary = this.#parentSuspenseBoundary;

        if (parentSuspenseBoundary) {
          parentSuspenseBoundary.suspend(error);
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

    private *prepareUpdate(plan?: RenderPlan): RenderPreparation<void> {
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

      if (plan) {
        this.#transitionErrorBoundary = errorBoundaryForView;
      }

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

        if (plan) {
          plan.aborts.push(() => this.#hooks.abortStateUpdates());

          yield* prepareChildren(
            this.#shadowRoot,
            [view],
            plan,
            this.#styleElement,
            childSuspenseBoundary,
            childErrorBoundary,
          );

          plan.afterMutations.push(() => {
            this.#hasRendered = true;

            try {
              this.#hooks.commitStateUpdates();
              this.#hooks.commitEffects();
            } catch (error) {
              this.handleUpdateError(error, errorBoundaryForView);
            }
          });
        } else {
          reconcileChildren(
            this.#shadowRoot,
            [view],
            this.#styleElement,
            childSuspenseBoundary,
            childErrorBoundary,
          );

          this.#hasRendered = true;
          this.#hooks.commitStateUpdates();
          this.#hooks.commitEffects();
        }
      } catch (error) {
        this.handleUpdateError(error, errorBoundaryForView);
      }
    }

    private update(): void {
      if (getCurrentUpdatePriority() === "transition") {
        this.startTransitionPreparation();
        return;
      }
      this.cancelTransitionPreparation();
      runPreparationToCompletion(this.prepareUpdate());
    }
  }

  customElements.define(tag, RelementFunctionComponent);
  componentHostTags.add(tag);

  return tag;
}
