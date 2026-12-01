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
const componentInstances = new WeakMap<Comment, FunctionComponentInstance>();
const styleScopesByRoot = new WeakMap<Node, StyleScope>();
const styleScopesByElement = new WeakMap<HTMLStyleElement, StyleScope>();
const selectDefaultValues = new WeakMap<
  HTMLSelectElement,
  ReadonlySet<string>
>();

interface PortalState {
  target: PortalTarget;
  container: HTMLElement;
}

function getStyleScope(
  parent: HTMLElement | ShadowRoot,
  styleElement?: HTMLStyleElement,
): StyleScope {
  const treeRoot = parent.getRootNode();
  const root =
    isShadowRoot(parent)
      ? parent
      : isShadowRoot(treeRoot)
        ? treeRoot
        : (parent.ownerDocument.head ?? parent.ownerDocument.documentElement);

  if (styleElement) {
    const existing = styleScopesByElement.get(styleElement);
    if (existing) return existing;

    const scope: StyleScope = {
      root,
      element: styleElement,
      styles: new Set(),
    };
    styleScopesByElement.set(styleElement, scope);
    return scope;
  }

  const existing = styleScopesByRoot.get(root);
  if (existing) return existing;

  const element = document.createElement("style");
  const scope: StyleScope = { root, element, styles: new Set() };
  styleScopesByRoot.set(root, scope);
  styleScopesByElement.set(element, scope);
  return scope;
}

function getChildUnits(
  parent: HTMLElement | ShadowRoot,
  range?: ChildRange,
): ChildUnit[] {
  const units: ChildUnit[] = [];
  let node = range ? range.start.nextSibling : parent.firstChild;

  while (node && node !== range?.end) {
    const component =
      node.nodeType === Node.COMMENT_NODE
        ? componentInstances.get(node as Comment)
        : undefined;

    if (component && component.parent === parent) {
      const nodes: Node[] = [];
      let current: Node | null = node;

      while (current) {
        nodes.push(current);
        if (current === component.end) break;
        current = current.nextSibling;
      }

      if (nodes.at(-1) !== component.end) {
        throw new Error("Function component range is incomplete.");
      }

      units.push({
        nodes,
        key: nodeKeys.get(component.start),
        component,
      });
      node = component.end.nextSibling;
      continue;
    }

    units.push({ nodes: [node], key: nodeKeys.get(node) });
    node = node.nextSibling;
  }

  return units;
}

function getUnitNodes(parent: HTMLElement | ShadowRoot, range?: ChildRange): Node[] {
  return getChildUnits(parent, range).flatMap((unit) => unit.nodes);
}

function addStyleUpdates(
  plan: RenderPlan,
  scope: StyleScope,
  children: readonly VNodeChild[],
): void {
  let styles = plan.styleUpdates.get(scope);

  if (!styles) {
    styles = new Set();
    plan.styleUpdates.set(scope, styles);
  }

  for (const css of collectCSSModuleStyles(children)) {
    styles.add(css);
  }
}

function prepareStyleMutations(plan: RenderPlan): void {
  for (const [scope, additions] of plan.styleUpdates) {
    const previousStyles = new Set(scope.styles);
    const nextStyles = new Set([...scope.styles, ...additions]);
    const globalStyles = isShadowRoot(scope.root) ? getGlobalStyles() : [];

    if (
      nextStyles.size === 0 &&
      globalStyles.length === 0 &&
      !scope.element.parentNode &&
      !scope.element.textContent
    ) {
      continue;
    }

    let previousParent: Node | null = null;
    let previousNextSibling: Node | null = null;
    let previousAttribute: string | null = null;
    let previousText = "";

    plan.mutations.push({
      apply: () => {
        previousParent = scope.element.parentNode;
        previousNextSibling = scope.element.nextSibling;
        previousAttribute = scope.element.getAttribute("data-relement-styles");
        previousText = scope.element.textContent ?? "";
        scope.styles = nextStyles;
        scope.element.setAttribute("data-relement-styles", "");
        scope.element.textContent = [
          ...globalStyles,
          ...scope.styles,
        ].join("\n");

        if (!scope.element.isConnected) {
          scope.root.appendChild(scope.element);
        }
      },
      rollback: () => {
        scope.styles = previousStyles;

        if (previousAttribute === null) {
          scope.element.removeAttribute("data-relement-styles");
        } else {
          scope.element.setAttribute("data-relement-styles", previousAttribute);
        }

        scope.element.textContent = previousText;

        if (previousParent && scope.element.parentNode !== previousParent) {
          const reference =
            previousNextSibling?.parentNode === previousParent
              ? previousNextSibling
              : null;
          previousParent.insertBefore(scope.element, reference);
        } else if (!previousParent) {
          scope.element.remove();
        }
      },
    });
  }
}
interface SuspenseBoundary {
  suspend(promise: PromiseLike<unknown>): void;
}

interface FunctionComponentInstance {
  readonly start: Comment;
  readonly end: Comment;
  readonly parent: HTMLElement | ShadowRoot;
  readonly styleScope: StyleScope;
  matchesComponent(component: FunctionComponent): boolean;
  updateComponent(
    component: FunctionComponent,
    renderComponent: () => VNodeChild,
    suspenseBoundary?: SuspenseBoundary,
    errorBoundary?: ErrorBoundaryContext,
    props?: Readonly<Record<string, unknown>>,
    plan?: RenderPlan,
    insertionReference?: Node | null,
  ): RenderPreparation<readonly Node[]>;
  disconnect(): void;
  connect(): void;
}

interface ErrorBoundaryContext {
  capture(error: unknown): void;
}

type PlannedMutation = {
  apply: () => void;
  rollback: () => void;
};

type ChildUnit = {
  nodes: readonly Node[];
  key?: VNodeKey;
  component?: FunctionComponentInstance;
};

type ChildRange = {
  start: Comment;
  end: Comment;
};

type StyleScope = {
  root: HTMLElement | ShadowRoot;
  element: HTMLStyleElement;
  styles: Set<string>;
};

type RenderPlan = {
  mutations: PlannedMutation[];
  afterMutations: Array<() => void>;
  aborts: Array<() => void>;
  styleUpdates: Map<StyleScope, Set<string>>;
};

type RenderPreparation<T = void> = Generator<void, T, void>;

const elementProps = new WeakMap<
  HTMLElement,
  Readonly<Record<string, unknown>>
>();
const portalStates = new WeakMap<Comment, PortalState>();
const portalContainers = new WeakSet<HTMLElement>();
const formActionListeners = new WeakMap<HTMLFormElement, EventListener>();

function getChildKey(child: VNodeChild): VNodeKey | undefined {
  if (child instanceof Node || typeof child !== "object" || child === null) {
    return undefined;
  }

  return (child as VNode).key;
}

function isShadowRoot(node: Node): node is ShadowRoot {
  return node.nodeType === Node.DOCUMENT_FRAGMENT_NODE && "host" in node;
}

function createRenderPlan(): RenderPlan {
  return {
    mutations: [],
    afterMutations: [],
    aborts: [],
    styleUpdates: new Map(),
  };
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
    const component = componentInstances.get(node as Comment);

    if (component) {
      component.disconnect();
    }
  }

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
  current: Node | undefined,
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
    getStyleScope(target),
    suspenseBoundary,
    errorBoundary,
  );

  return anchor;
}

function* reconcileChild(
  current: ChildUnit | undefined,
  child: VNodeChild,
  parent: HTMLElement | ShadowRoot,
  plan: RenderPlan,
  styleScope: StyleScope,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
  range?: ChildRange,
): RenderPreparation<ChildUnit> {
  if (typeof child === "string" || typeof child === "number") {
    const text = String(child);
    const currentNode = current?.component ? undefined : current?.nodes[0];

    if (currentNode?.nodeType === Node.TEXT_NODE) {
      const textNode = currentNode;
      const previousText = textNode.textContent;

      plan.mutations.push({
        apply: () => {
          textNode.textContent = text;
        },
        rollback: () => {
          textNode.textContent = previousText;
        },
      });

      return { nodes: [currentNode], key: current?.key };
    }

    return { nodes: [document.createTextNode(text)] };
  }

  if (child instanceof Node) {
    return { nodes: [child], key: current?.key };
  }

  const vnode = child as VNode;

  if (vnode.type === Fragment) {
    throw new Error("Fragment nodes must be flattened before reconciliation.");
  }

  if (vnode.type === Portal) {
    const anchor = yield* reconcilePortal(
      current?.component ? undefined : current?.nodes[0],
      vnode,
      plan,
      suspenseBoundary,
      errorBoundary,
    );
    return { nodes: [anchor], key: current?.key };
  }

  if (typeof vnode.type !== "string") {
    const component = vnode.type;
    const renderComponent = vnode.renderComponent;

    if (!renderComponent) {
      throw new Error("Function component VNode has no render function.");
    }

    const existing = current?.component;
    const instance =
      existing?.matchesComponent(component)
        ? existing
        : new VDOMComponentInstance(parent, styleScope, component);
    const nodes = yield* instance.updateComponent(
      component,
      renderComponent,
      suspenseBoundary,
      errorBoundary,
      vnode.componentProps ?? vnode.props,
      plan,
      range?.end ?? null,
    );

    return {
      nodes: [instance.start, ...nodes, instance.end],
      key: current?.key,
      component: instance,
    };
  }

  const currentNode = current?.component ? undefined : current?.nodes[0];
  const element =
    currentNode instanceof HTMLElement &&
    currentNode.localName === vnode.type.toLowerCase()
      ? currentNode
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

  if (element === currentNode) {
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
    styleScope,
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

  return { nodes: [element], key: current?.key };
}

function commitRenderPlan(plan: RenderPlan): void {
  prepareStyleMutations(plan);
  const attempted: PlannedMutation[] = [];

  try {
    for (const mutation of plan.mutations) {
      attempted.push(mutation);
      mutation.apply();
    }
  } catch (error) {
    const cleanupErrors: unknown[] = [];

    for (let index = attempted.length - 1; index >= 0; index -= 1) {
      try {
        attempted[index]!.rollback();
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
  const plan = createRenderPlan();
  const styleScope = getStyleScope(parent, styleElement);

  try {
    runPreparationToCompletion(
      prepareChildren(
        parent,
        children,
        plan,
        styleScope,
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
  styleScope: StyleScope,
  suspenseBoundary?: SuspenseBoundary,
  errorBoundary?: ErrorBoundaryContext,
  range?: ChildRange,
): RenderPreparation<readonly Node[]> {
  const nextChildren = flattenChildren(children);
  addStyleUpdates(plan, styleScope, nextChildren);

  const previousUnits = getChildUnits(parent, range);
  let keyedPreviousUnits: Map<VNodeKey, ChildUnit> | undefined;
  const previousNodes = previousUnits.flatMap((unit) => unit.nodes);
  const previousNodeSet = new Set(previousNodes);
  let usedUnits: Set<ChildUnit> | undefined;
  let matchedPrefixLength = 0;
  let keys: Set<VNodeKey> | undefined;

  for (const child of nextChildren) {
    const key = getChildKey(child);

    if (key === undefined) continue;
    keys ??= new Set();

    if (keys.has(key)) {
      throw new Error(`Duplicate key "${key}" among siblings.`);
    }

    keys.add(key);
  }

  const nextUnits: ChildUnit[] = [];

  for (let index = 0; index < nextChildren.length; index += 1) {
    const child = nextChildren[index];
    const key = getChildKey(child);
    const positionalUnit = previousUnits[index];
    let current: ChildUnit | undefined;

    if (positionalUnit) {
      if (
        positionalUnit.key === key &&
        !usedUnits?.has(positionalUnit)
      ) {
        current = positionalUnit;
        if (!usedUnits) matchedPrefixLength += 1;
      } else if (!usedUnits) {
        usedUnits = new Set();
        for (
          let prefixIndex = 0;
          prefixIndex < matchedPrefixLength;
          prefixIndex += 1
        ) {
          const prefixUnit = previousUnits[prefixIndex];
          if (prefixUnit) usedUnits.add(prefixUnit);
        }
      }

      if (!current && key !== undefined) {
        if (!keyedPreviousUnits) {
          keyedPreviousUnits = new Map();
          for (
            let unitIndex = matchedPrefixLength;
            unitIndex < previousUnits.length;
            unitIndex += 1
          ) {
            const unit = previousUnits[unitIndex];
            if (!unit) continue;

            if (
              unit.key !== undefined &&
              !keyedPreviousUnits.has(unit.key)
            ) {
              keyedPreviousUnits.set(unit.key, unit);
            }
          }
        }

        const keyedUnit = keyedPreviousUnits.get(key);
        if (keyedUnit && !usedUnits?.has(keyedUnit)) {
          current = keyedUnit;
        }
      }
    }

    if (current && usedUnits) {
      usedUnits.add(current);
    }

    const next = yield* reconcileChild(
      current,
      child,
      parent,
      plan,
      styleScope,
      suspenseBoundary,
      errorBoundary,
    );

    nextUnits.push(next);

    const keyNode = next.nodes[0];
    const previousKey = nodeKeys.get(keyNode);

    if (key !== previousKey) {
      plan.mutations.push({
        apply: () => {
          if (key === undefined) {
            nodeKeys.delete(keyNode);
          } else {
            nodeKeys.set(keyNode, key);
          }
        },
        rollback: () => {
          if (previousKey === undefined) {
            nodeKeys.delete(keyNode);
          } else {
            nodeKeys.set(keyNode, previousKey);
          }
        },
      });
    }

    if (getCurrentUpdatePriority() === "transition") {
      yield;
    }
  }

  const nextNodes = nextUnits.flatMap((unit) => unit.nodes);
  const usedNodes = new Set(nextNodes.filter((node) => previousNodeSet.has(node)));
  const originalLocations = new Map<
    Node,
    { parent: Node | null; nextSibling: Node | null }
  >();

  for (const node of nextNodes) {
    const originalParent = node.parentNode;
    if (originalParent && originalParent !== parent) {
      originalLocations.set(node, {
        parent: originalParent,
        nextSibling: node.nextSibling,
      });
    }
  }

  const removeNodes = previousNodes.filter(
    (node) =>
      !usedNodes.has(node) &&
      !(node instanceof HTMLElement && portalContainers.has(node)),
  );
  let nextComponentInstances: Set<FunctionComponentInstance> | undefined;
  const removedComponents: FunctionComponentInstance[] = [];
  for (const unit of previousUnits) {
    const component = unit.component;
    if (!component) continue;

    if (!nextComponentInstances) {
      nextComponentInstances = new Set();
      for (const nextUnit of nextUnits) {
        if (nextUnit.component) {
          nextComponentInstances.add(nextUnit.component);
        }
      }
    }

    if (!nextComponentInstances.has(component)) {
      removedComponents.push(component);
    }
  }

  plan.mutations.push({
    apply: () => {
      let reference: Node | null = range?.end ?? null;

      for (let index = nextNodes.length - 1; index >= 0; index -= 1) {
        const next = nextNodes[index]!;
        if (next.parentNode !== parent || next.nextSibling !== reference) {
          parent.insertBefore(next, reference);
        }
        reference = next;
      }

      for (const node of removeNodes) {
        if (node.parentNode === parent) {
          parent.removeChild(node);
        }
      }
    },
    rollback: () => {
      let current: Node | null = range
        ? range.start.nextSibling
        : parent.firstChild;

      while (current && current !== range?.end) {
        const next = current.nextSibling;
        if (!previousNodeSet.has(current)) {
          parent.removeChild(current);
        }
        current = next;
      }

      for (const node of previousNodes) {
        if (range) {
          range.end.before(node);
        } else {
          parent.appendChild(node);
        }
      }

      for (let index = nextNodes.length - 1; index >= 0; index -= 1) {
        const node = nextNodes[index]!;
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
    for (const component of removedComponents) {
      component.disconnect();
    }

    for (const node of removeNodes) {
      disposePortals(node);
    }
  });

  return nextNodes;
}

class VDOMComponentInstance implements FunctionComponentInstance {
  readonly start = document.createComment("relement-component-start");
  readonly end = document.createComment("relement-component-end");
  readonly parent: HTMLElement | ShadowRoot;
  readonly styleScope: StyleScope;
  #component: FunctionComponent;
  #renderComponent: (() => VNodeChild) | undefined;
  #hooks: HookRuntime;
  #unsubscribeHotUpdate: (() => void) | undefined;
  #parentSuspenseBoundary: SuspenseBoundary | undefined;
  #suspenseBoundary: SuspenseBoundary | undefined;
  #parentErrorBoundary: ErrorBoundaryContext | undefined;
  #errorBoundary: ErrorBoundaryContext | undefined;
  #pendingPromises: Set<PromiseLike<unknown>> | undefined;
  #showFallback = false;
  #capturedError: unknown;
  #hasCapturedError = false;
  #props: Readonly<Record<string, unknown>> = {};
  #transitionPlan: RenderPlan | undefined;
  #transitionPreparation: RenderPreparation<readonly Node[]> | undefined;
  #transitionErrorBoundary: ErrorBoundaryContext | undefined;
  #transitionContinuation = (): void => this.continueTransition();
  #hasRendered = false;
  #mounted = false;
  #disposed = false;

  constructor(
    parent: HTMLElement | ShadowRoot,
    styleScope: StyleScope,
    component: FunctionComponent,
  ) {
    this.parent = parent;
    this.styleScope = styleScope;
    this.#component = component;
    componentInstances.set(this.start, this);
    this.#hooks = new HookRuntime(
      () => this.update(),
      () => this.start.isConnected,
    );
  }

  matchesComponent(candidate: FunctionComponent): boolean {
    if (this.#component === candidate) return true;
    const currentHotId = getHotComponentId(this.#component);
    return currentHotId !== undefined && currentHotId === getHotComponentId(candidate);
  }

  *updateComponent(
    nextComponent: FunctionComponent,
    renderComponent: () => VNodeChild,
    suspenseBoundary: SuspenseBoundary | undefined,
    errorBoundary: ErrorBoundaryContext | undefined,
    props: Readonly<Record<string, unknown>> | undefined,
    plan: RenderPlan,
    insertionReference: Node | null,
  ): RenderPreparation<readonly Node[]> {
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

    const previousState = {
      component: this.#component,
      renderComponent: this.#renderComponent,
      parentSuspenseBoundary: this.#parentSuspenseBoundary,
      suspenseBoundary: this.#suspenseBoundary,
      parentErrorBoundary: this.#parentErrorBoundary,
      errorBoundary: this.#errorBoundary,
      props: this.#props,
    };
    plan.aborts.push(() => {
      this.#component = previousState.component;
      this.#renderComponent = previousState.renderComponent;
      this.#parentSuspenseBoundary = previousState.parentSuspenseBoundary;
      this.#suspenseBoundary = previousState.suspenseBoundary;
      this.#parentErrorBoundary = previousState.parentErrorBoundary;
      this.#errorBoundary = previousState.errorBoundary;
      this.#props = previousState.props;
    });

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

    if (!this.#mounted) {
      plan.mutations.push({
        apply: () => {
          this.parent.insertBefore(this.start, insertionReference);
          this.parent.insertBefore(this.end, insertionReference);
          this.#mounted = true;
        },
        rollback: () => {
          this.start.remove();
          this.end.remove();
          this.#mounted = false;
        },
      });
      plan.aborts.push(() => this.disconnect());
    }

    if (canSkipRender) {
      return getUnitNodes(this.parent, { start: this.start, end: this.end });
    }

    return yield* this.prepareUpdate(plan);
  }

  connect(): void {
    if (this.#disposed || !this.start.isConnected) return;

    const hotId = getHotComponentId(this.#component);
    if (hotId && !this.#unsubscribeHotUpdate) {
      this.#unsubscribeHotUpdate = subscribeToHotComponent(hotId, () =>
        this.update(),
      );
    }
  }

  disconnect(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unsubscribeHotUpdate?.();
    this.#unsubscribeHotUpdate = undefined;
    this.cancelTransitionPreparation();
    this.#hooks.disconnect();

    for (const unit of getChildUnits(this.parent, {
      start: this.start,
      end: this.end,
    })) {
      if (unit.component) {
        unit.component.disconnect();
      } else {
        for (const node of unit.nodes) disposePortals(node);
      }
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

    const plan = createRenderPlan();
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
          updateScheduler.schedule(this.#transitionContinuation, "transition");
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
    if (this.#pendingPromises?.has(promise)) return;

    this.#pendingPromises ??= new Set();
    this.#pendingPromises.add(promise);
    this.#showFallback = true;

    queueMicrotask(() => {
      if (this.start.isConnected) this.update();
    });

    void Promise.resolve(promise).then(
      () => this.retry(promise),
      () => this.retry(promise),
    );
  }

  private retry(promise: PromiseLike<unknown>): void {
    this.#pendingPromises?.delete(promise);
    if (this.#pendingPromises?.size) return;

    this.#showFallback = false;
    if (this.start.isConnected) this.update();
  }

  private capture(error: unknown): void {
    if (this.#hasCapturedError) return;

    this.#capturedError = error;
    this.#hasCapturedError = true;

    queueMicrotask(() => {
      if (this.start.isConnected) this.update();
    });
  }

  private handleUpdateError(
    error: unknown,
    errorBoundaryForView: ErrorBoundaryContext | undefined,
  ): void {
    this.#hooks.abortStateUpdates();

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

  private *prepareUpdate(
    plan: RenderPlan,
  ): RenderPreparation<readonly Node[]> {
    const currentComponent = this.#component;
    const renderComponent = this.#renderComponent;

    if (!renderComponent) {
      throw new Error("Function component instance has no render function.");
    }

    const isSuspenseBoundary = currentComponent === Suspense;
    const isErrorBoundary = currentComponent === ErrorBoundary;
    const showingErrorFallback = isErrorBoundary && this.#hasCapturedError;
    const errorBoundaryForView = showingErrorFallback
      ? this.#parentErrorBoundary
      : this.#errorBoundary;
    this.#transitionErrorBoundary = errorBoundaryForView;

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

      plan.aborts.push(() => this.#hooks.abortStateUpdates());
      const nodes = yield* prepareChildren(
        this.parent,
        [view],
        plan,
        this.styleScope,
        childSuspenseBoundary,
        childErrorBoundary,
        { start: this.start, end: this.end },
      );

      plan.afterMutations.push(() => {
        this.#hasRendered = true;
        this.connect();

        try {
          this.#hooks.commitStateUpdates();
          this.#hooks.commitEffects();
        } catch (error) {
          this.handleUpdateError(error, errorBoundaryForView);
        }
      });

      return nodes;
    } catch (error) {
      this.handleUpdateError(error, errorBoundaryForView);
      return getUnitNodes(this.parent, { start: this.start, end: this.end });
    }
  }

  private update(): void {
    if (this.#disposed || !this.start.isConnected) return;

    if (getCurrentUpdatePriority() === "transition") {
      this.startTransitionPreparation();
      return;
    }

    this.cancelTransitionPreparation();
    const plan = createRenderPlan();

    try {
      runPreparationToCompletion(this.prepareUpdate(plan));
    } catch (error) {
      for (const abort of plan.aborts) abort();
      throw error;
    }

    commitRenderPlan(plan);
  }
}
