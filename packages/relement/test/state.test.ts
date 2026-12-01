import { Window } from "happy-dom";
import assert from "node:assert/strict";
import test from "node:test";
import {
  Portal,
  useLayoutEffect,
  useMemo,
  useTransition,
} from "../src/index.js";
import { HookRuntime } from "../src/hooks/runtime.js";
import { createElement } from "../src/jsx/jsx.js";
import {
  TransitionScope,
  getCurrentUpdatePriority,
  withUpdatePriority,
} from "../src/core/update-priority.js";

const dom = new Window();

Object.assign(globalThis, {
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  customElements: dom.customElements,
  Node: dom.Node,
});

const {
  defineElement,
  startTransition,
  useState,
  useEffect,
  useRef,
} = await import("../src/index.js");
const { reconcileChildren } = await import("../src/core/renderer.js");

const noop = (): void => {};

const flushEffects = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const flushUpdates = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

test("keeps state separate between element instances", async () => {
  defineElement("x-counter-test", () => {
    const [count, setCount] = useState(0);
    const button = document.createElement("button");

    button.textContent = String(count);
    button.addEventListener("click", () => setCount(count + 1));

    return button;
  });

  const first = document.createElement("x-counter-test");
  const second = document.createElement("x-counter-test");
  document.body.replaceChildren(first, second);

  assert.equal(first.shadowRoot?.textContent, "0");
  assert.equal(second.shadowRoot?.textContent, "0");

  const button = first.shadowRoot?.querySelector("button");
  assert.ok(button);
  button.click();
  await flushUpdates();
  assert.equal(first.shadowRoot?.textContent, "1");
  assert.equal(second.shadowRoot?.textContent, "0");
});

test("throws when the hook count changes between renders", () => {
  const runtime = new HookRuntime(noop, () => true);
  let revealExtraState = false;
  const render = (): HTMLElement => {
    useState(false);

    if (revealExtraState) {
      useState(0);
    }

    return document.createElement("span");
  };

  runtime.render(render);
  revealExtraState = true;

  assert.throws(() => runtime.render(render), /number of hooks changed/);
});

test("keeps hook count validation after a hookless initial render", () => {
  const runtime = new HookRuntime(noop, () => true);
  let addStateHook = false;
  const render = (): HTMLElement => {
    if (addStateHook) {
      useState(false);
    }

    return document.createElement("span");
  };

  runtime.render(render);
  runtime.commitStateUpdates();
  addStateHook = true;

  assert.throws(() => runtime.render(render), /number of hooks changed/);
});

test("runs effects when dependencies change and cleans up on disconnect", async () => {
  const events: string[] = [];
  let setCount: (value: number) => void = noop;
  let setUnrelated: (value: number) => void = noop;

  defineElement("x-effect-test", () => {
    const [count, updateCount] = useState(0);
    setCount = updateCount;

    const [unrelated, updateUnrelated] = useState(0);
    setUnrelated = updateUnrelated;

    useEffect(() => {
      events.push(`effect:${count}`);

      return () => {
        events.push(`cleanup:${count}`);
      };
    }, [count]);

    const span = document.createElement("span");
    span.textContent = String(unrelated);
    return span;
  });

  const element = document.createElement("x-effect-test");
  document.body.replaceChildren(element);

  assert.deepEqual(events, []);
  await flushEffects();
  assert.deepEqual(events, ["effect:0"]);

  setUnrelated(1);
  assert.deepEqual(events, ["effect:0"]);

  setCount(1);
  assert.deepEqual(events, ["effect:0"]);
  await flushUpdates();
  await flushEffects();
  assert.deepEqual(events, ["effect:0", "cleanup:0", "effect:1"]);

  document.body.removeChild(element);
  assert.deepEqual(events, ["effect:0", "cleanup:0", "effect:1", "cleanup:1"]);

  document.body.appendChild(element);
  assert.deepEqual(events, ["effect:0", "cleanup:0", "effect:1", "cleanup:1"]);
  await flushEffects();
  assert.deepEqual(events, [
    "effect:0",
    "cleanup:0",
    "effect:1",
    "cleanup:1",
    "effect:1",
  ]);
});

test("runs effects after every render when dependencies are omitted", async () => {
  const events: string[] = [];
  let increment = noop;

  defineElement("x-effect-every-render-test", () => {
    const [count, setCount] = useState(0);
    increment = () => setCount((value) => value + 1);

    useEffect(() => {
      events.push(`effect:${count}`);

      return () => {
        events.push(`cleanup:${count}`);
      };
    });

    return document.createElement("span");
  });

  const element = document.createElement("x-effect-every-render-test");
  document.body.appendChild(element);

  assert.deepEqual(events, []);
  await flushEffects();
  assert.deepEqual(events, ["effect:0"]);

  increment();
  assert.deepEqual(events, ["effect:0"]);
  await flushUpdates();
  await flushEffects();
  assert.deepEqual(events, ["effect:0", "cleanup:0", "effect:1"]);
});

test("preserves a ref between renders without rerendering on mutation", async () => {
  let savedRef: { current: number } | undefined;
  let forceRender = noop;

  defineElement("x-ref-test", () => {
    const ref = useRef(0);
    savedRef = ref;

    const [count, setCount] = useState(0);
    forceRender = () => setCount((value) => value + 1);

    const span = document.createElement("span");
    span.textContent = `${count}:${ref.current}`;
    return span;
  });

  const element = document.createElement("x-ref-test");
  document.body.appendChild(element);

  const firstRef = savedRef;
  assert.ok(firstRef);
  assert.equal(element.shadowRoot?.textContent, "0:0");

  firstRef.current = 5;

  assert.equal(element.shadowRoot?.textContent, "0:0");

  forceRender();
  await flushUpdates();

  assert.equal(element.shadowRoot?.textContent, "1:5");
  assert.strictEqual(savedRef, firstRef);
});

test("throws when hook type changes at the same position", () => {
  const runtime = new HookRuntime(noop, () => true);
  let changeHookType = false;
  const render = (): HTMLElement => {
    useState(true);

    if (changeHookType) {
      useRef(0);
    } else {
      useState(0);
    }

    return document.createElement("span");
  };

  runtime.render(render);
  changeHookType = true;

  assert.throws(
    () => runtime.render(render),
    /Hook type changed at this position/,
  );
});

test("renders defineElement inside an open shadow root", () => {
  defineElement("x-shadow-test", () => {
    const paragraph = document.createElement("p");
    paragraph.textContent = "Inside";
    return paragraph;
  });

  const element = document.createElement("x-shadow-test");
  document.body.replaceChildren(element);

  assert.ok(element.shadowRoot);
  assert.equal(element.shadowRoot.querySelector("p")?.textContent, "Inside");
  assert.equal(element.querySelector("p"), null);
});

test("runs layout effects after DOM updates and before effects", async () => {
  const events: string[] = [];
  let setCount: (value: number) => void = noop;
  let element: HTMLElement | undefined;

  defineElement("x-layout-effect-test", () => {
    const [count, updateCount] = useState(0);
    setCount = updateCount;

    useLayoutEffect(() => {
      events.push(`layout:${element?.shadowRoot?.textContent}`);

      return () => {
        events.push(`layout-cleanup:${count}`);
      };
    }, [count]);

    useEffect(() => {
      events.push(`effect:${element?.shadowRoot?.textContent}`);

      return () => {
        events.push(`effect-cleanup:${count}`);
      };
    }, [count]);

    const span = document.createElement("span");
    span.textContent = String(count);
    return span;
  });

  element = document.createElement("x-layout-effect-test");
  document.body.appendChild(element);

  assert.deepEqual(events, ["layout:0"]);
  await flushEffects();
  assert.deepEqual(events, ["layout:0", "effect:0"]);

  setCount(1);
  await flushUpdates();
  assert.deepEqual(events, [
    "layout:0",
    "effect:0",
    "layout-cleanup:0",
    "layout:1",
  ]);
  await flushEffects();
  assert.deepEqual(events, [
    "layout:0",
    "effect:0",
    "layout-cleanup:0",
    "layout:1",
    "effect-cleanup:0",
    "effect:1",
  ]);

  document.body.removeChild(element);

  assert.deepEqual(events.slice(-2), ["layout-cleanup:1", "effect-cleanup:1"]);
});

test("memoizes a value until dependencies change", async () => {
  const values: { count: number }[] = [];
  let factoryCalls = 0;
  let setCount: (value: number) => void = noop;
  let setUnrelated: (value: number) => void = noop;

  defineElement("x-memo-test", () => {
    const [count, updateCount] = useState(0);
    setCount = updateCount;

    const [unrelated, updateUnrelated] = useState(0);
    setUnrelated = updateUnrelated;

    const value = useMemo(() => {
      factoryCalls += 1;
      return { count };
    }, [count]);

    values.push(value);

    const span = document.createElement("span");
    span.textContent = `${value.count}:${unrelated}`;
    return span;
  });

  const element = document.createElement("x-memo-test");
  document.body.appendChild(element);

  assert.equal(factoryCalls, 1);

  setUnrelated(1);
  await flushUpdates();
  assert.equal(factoryCalls, 1);
  assert.equal(values[0], values[1]);
  assert.equal(element.shadowRoot?.textContent, "0:1");

  setCount(1);
  await flushUpdates();
  assert.equal(factoryCalls, 2);
  assert.notEqual(values[1], values[2]);
  assert.equal(element.shadowRoot?.textContent, "1:1");
});

test("batches multiple state updates into one render", async () => {
  let setFirst: (value: number) => void = noop;
  let setSecond: (value: number) => void = noop;
  let renders = 0;

  defineElement("x-batched-updates-test", () => {
    renders += 1;

    const [first, updateFirst] = useState(0);
    setFirst = updateFirst;

    const [second, updateSecond] = useState(0);
    setSecond = updateSecond;

    const span = document.createElement("span");
    span.textContent = `${first}:${second}`;
    return span;
  });

  const element = document.createElement("x-batched-updates-test");
  document.body.appendChild(element);

  assert.equal(renders, 1);

  setFirst(1);
  setSecond(2);

  assert.equal(renders, 1);

  await flushUpdates();

  assert.equal(renders, 2);
  assert.equal(element.shadowRoot?.textContent, "1:2");
});

test("applies functional state updates in order", async () => {
  let incrementTwice = noop;
  let renders = 0;

  defineElement("x-functional-updates-test", () => {
    renders += 1;

    const [count, setCount] = useState(0);
    incrementTwice = () => {
      setCount((value) => value + 1);
      setCount((value) => value + 1);
    };

    const span = document.createElement("span");
    span.textContent = String(count);
    return span;
  });

  const element = document.createElement("x-functional-updates-test");
  document.body.appendChild(element);

  assert.equal(renders, 1);

  incrementTwice();

  assert.equal(renders, 1);

  await flushUpdates();

  assert.equal(renders, 2);
  assert.equal(element.shadowRoot?.textContent, "2");
});

test("keeps transition state out of urgent render and rebase it", async () => {
  const renderedStates: number[] = [];
  let add = (_amount: number): void => {};

  defineElement("x-priority-state-test", () => {
    const [count, setCount] = useState(0);
    renderedStates.push(count);
    add = (amount) => setCount((value) => value + amount);

    const span = document.createElement("span");
    span.textContent = String(count);
    return span;
  });

  const element = document.createElement("x-priority-state-test");
  document.body.appendChild(element);

  withUpdatePriority("transition", () => add(1));
  add(10);

  await flushUpdates();

  assert.deepEqual(renderedStates, [0, 10, 11]);
  assert.equal(element.shadowRoot?.textContent, "11");
});

test("does not publish state from a failed transition render", () => {
  const runtime = new HookRuntime(noop, () => true);
  let setCount: (value: number) => void = noop;
  let shouldThrow = false;

  const render = (): number => {
    const [count, updateCount] = useState(0);
    setCount = updateCount;

    if (shouldThrow && count === 1) {
      throw new Error("render failed");
    }

    return count;
  };

  assert.equal(runtime.render(render), 0);

  withUpdatePriority("transition", () => setCount(1));
  shouldThrow = true;

  assert.throws(
    () => withUpdatePriority("transition", () => runtime.render(render)),
    /render failed/,
  );

  shouldThrow = false;
  assert.equal(
    withUpdatePriority("urgent", () => runtime.render(render)),
    0,
  );

  runtime.disconnect();
});

test("does not partially mutate DOM when reconciliation fails", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  parent.append(oldText);

  const styleElement = document.createElement("style");
  styleElement.textContent = "previous styles";

  assert.throws(
    () =>
      reconcileChildren(
        parent,
        ["new", createElement("input", { type: "file", value: "not-empty" })],
        styleElement,
      ),
    /Cannot set a non-empty "value"/,
  );

  assert.equal(styleElement.textContent, "previous styles");
  assert.equal(parent.textContent, "old");
  assert.equal(parent.firstChild, oldText);
});

test("does not partially update existing element props when reconciliation fails", () => {
  const parent = document.createElement("div");
  const existing = document.createElement("span");
  existing.setAttribute("title", "before");
  existing.textContent = "old";
  parent.append(existing);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        createElement("span", { title: "after" }, "new"),
        createElement("input", { type: "file", value: "not-empty" }),
      ]),
    /Cannot set a non-empty "value"/,
  );

  assert.equal(existing.getAttribute("title"), "before");
  assert.equal(existing.textContent, "old");
});

test("does not commit earlier mutations if existing props are invalid", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  const existing = document.createElement("span");
  parent.append(oldText, existing);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement("span", { style: { color: 123 } }),
      ]),
    /style value.*must be a string/i,
  );

  assert.equal(oldText.textContent, "old");
});

test("does not partially commit when existing file input props are invalid", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  const input = document.createElement("input");
  input.type = "file";
  parent.append(oldText, input);

  reconcileChildren(parent, [
    "old",
    createElement("input", { type: "file", value: "" }),
  ]);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement("input", { type: "file", value: "not-empty" }),
      ]),
    /Cannot set a non-empty "value"/,
  );

  assert.equal(oldText.textContent, "old");
});

test("does not partially commit when existing select props are invalid", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  const select = document.createElement("select");

  parent.append(oldText, select);

  reconcileChildren(parent, [
    "old",
    createElement("select", { multiple: false }),
  ]);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement("select", { multiple: false, value: ["first", "third"] }),
      ]),
    /scalar value/,
  );

  assert.equal(oldText.textContent, "old");
});

test("does not attach a portal if reconciliation fails", () => {
  const parent = document.createElement("div");
  const target = document.createElement("div");

  assert.throws(
    () =>
      reconcileChildren(parent, [
        createElement(Portal, { target }, "portal content"),
        createElement("input", { type: "file", value: "non-empty" }),
      ]),
    /Cannot set a non-empty "value"/,
  );

  assert.equal(target.childElementCount, 0);
});

test("does not move an existing portal if reconciliation fails", () => {
  const parent = document.createElement("div");
  const firstTarget = document.createElement("div");
  const secondTarget = document.createElement("div");

  reconcileChildren(parent, [
    createElement(Portal, { target: firstTarget }, "portal content"),
  ]);

  assert.equal(firstTarget.childElementCount, 1);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        createElement(Portal, { target: secondTarget }, "portal content"),
        createElement("input", { type: "file", value: "non-empty" }),
      ]),
    /Cannot set a non-empty "value"/,
  );

  assert.equal(firstTarget.childElementCount, 1);
  assert.equal(secondTarget.childElementCount, 0);
});

test("does not partially commit if an existing function component render fails", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  parent.append(oldText);
  document.body.append(parent);

  const ThrowingComponent = ({ shouldThrow }: { shouldThrow: boolean }) => {
    if (shouldThrow) {
      throw new Error("component render failed");
    }

    return "component content";
  };

  reconcileChildren(parent, [
    "old",
    createElement(ThrowingComponent, { shouldThrow: false }),
  ]);

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement(ThrowingComponent, { shouldThrow: true }),
      ]),
    /component render failed/,
  );

  assert.equal(oldText.textContent, "old");
  parent.remove();
});

test("does not partially commit if a new function component render fails", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  parent.append(oldText);
  document.body.append(parent);

  const ThrowingComponent = ({ shouldThrow }: { shouldThrow: boolean }) => {
    if (shouldThrow) {
      throw new Error("component render failed");
    }

    return "component content";
  };

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement(ThrowingComponent, { shouldThrow: true }),
      ]),
    /component render failed/,
  );

  assert.equal(oldText.textContent, "old");
  assert.equal(parent.firstChild, oldText);
  parent.remove();
});

test("renders a new function component once without creating a host element", () => {
  const parent = document.createElement("div");
  document.body.append(parent);

  let renders = 0;

  const CountedComponent = ({ label }: { label: string }) => {
    renders += 1;
    return label;
  };

  reconcileChildren(parent, [
    createElement(CountedComponent, { label: "mounted" }),
  ]);

  assert.equal(renders, 1);
  assert.equal(parent.childElementCount, 0);
  assert.equal(parent.textContent, "mounted");
  parent.remove();
});

test("does not partially commit when a DOM mutation fails", () => {
  const parent = document.createElement("div");
  const oldText = document.createTextNode("old");
  parent.append(oldText);

  parent.insertBefore = () => {
    throw new Error("forced commit failure");
  };

  assert.throws(
    () =>
      reconcileChildren(parent, [
        "new",
        createElement("span", {}, "new child"),
      ]),
    /forced commit failure/,
  );

  assert.equal(oldText.textContent, "old");
  assert.equal(parent.childNodes.length, 1);
  assert.equal(parent.firstChild, oldText);
});

test("continues rolling back when a rollback fails", () => {
  const parent = document.createElement("div");
  const firstText = document.createTextNode("old first");
  const secondText = document.createTextNode("old second");
  parent.append(firstText, secondText);

  let secondTextValue: string | null = "old second";

  Object.defineProperty(secondText, "textContent", {
    configurable: true,
    get: () => secondTextValue,
    set: (value: string | null) => {
      if (value === "new second") {
        throw new Error("forced commit failure");
      }

      if (value === "old second") {
        throw new Error("forced rollback failure");
      }

      secondTextValue = value;
    },
  });

  let thrown: unknown;

  try {
    reconcileChildren(parent, ["new first", "new second"]);
  } catch (error) {
    thrown = error;
  }

  assert.ok(thrown instanceof AggregateError);
  assert.equal(thrown.errors.length, 1);
  assert.match(String(thrown.cause), /forced commit failure/);
  assert.match(String(thrown.errors[0]), /forced rollback failure/);
  assert.equal(firstText.textContent, "old first");
  assert.equal(secondText.textContent, "old second");
});

test("completes transition scope after its state update commits", async () => {
  const runtime = new HookRuntime(noop, () => true);
  let setCount: (value: number) => void = noop;

  const render = (): number => {
    const [count, updateCount] = useState(0);
    setCount = updateCount;
    return count;
  };

  assert.equal(runtime.render(render), 0);
  runtime.commitStateUpdates();

  const scope = new TransitionScope();
  withUpdatePriority("transition", () => setCount(1), scope);
  scope.finish();

  assert.equal(scope.isPending, true);

  assert.equal(
    withUpdatePriority("transition", () => runtime.render(render)),
    1,
  );
  runtime.commitStateUpdates();

  await scope.completion;
  assert.equal(scope.isPending, false);

  runtime.disconnect();
});

test("exports startTransition from the public entry point", () => {
  let priority: string | undefined;

  startTransition(() => {
    priority = getCurrentUpdatePriority();
  });

  assert.equal(priority, "transition");
  assert.equal(getCurrentUpdatePriority(), "urgent");
});

test("keeps transition scope pending when urgent render skips its update", async () => {
  const runtime = new HookRuntime(noop, () => true);
  let add = (_amount: number): void => {};

  const render = (): number => {
    const [count, setCount] = useState(0);
    add = (amount) => setCount((value) => value + amount);
    return count;
  };

  assert.equal(runtime.render(render), 0);
  runtime.commitStateUpdates();

  const scope = new TransitionScope();
  withUpdatePriority("transition", () => add(1), scope);
  scope.finish();

  withUpdatePriority("urgent", () => add(10));

  assert.equal(
    withUpdatePriority("urgent", () => runtime.render(render)),
    10,
  );
  runtime.commitStateUpdates();
  assert.equal(scope.isPending, true);

  assert.equal(
    withUpdatePriority("transition", () => runtime.render(render)),
    11,
  );
  runtime.commitStateUpdates();

  await scope.completion;
  assert.equal(scope.isPending, false);

  runtime.disconnect();
});

test("useTransition stays pending until its transition update commits", async () => {
  const runtime = new HookRuntime(noop, () => true);
  let setCount: (value: number) => void = noop;
  let start: (callback: () => void) => void = noop;

  const render = () => {
    const [isPending, startTransition] = useTransition();
    const [count, updateCount] = useState(0);

    start = startTransition;
    setCount = updateCount;

    return { count, isPending };
  };

  assert.deepEqual(runtime.render(render), { count: 0, isPending: false });
  runtime.commitStateUpdates();

  start(() => setCount(1));

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { count: 0, isPending: true },
  );
  runtime.commitStateUpdates();

  assert.deepEqual(
    withUpdatePriority("transition", () => runtime.render(render)),
    { count: 1, isPending: true },
  );
  runtime.commitStateUpdates();

  await Promise.resolve();

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { count: 1, isPending: false },
  );
  runtime.commitStateUpdates();

  runtime.disconnect();
});

test("stays pending while another transition scope is active", async () => {
  const firstRuntime = new HookRuntime(noop, () => true);
  const secondRuntime = new HookRuntime(noop, () => true);

  let start: (callback: () => void) => void = noop;
  let setFirst: (value: number) => void = noop;
  let setSecond: (value: number) => void = noop;

  const renderFirst = () => {
    const [isPending, startTransition] = useTransition();
    const [value, updateValue] = useState(0);
    start = startTransition;
    setFirst = updateValue;
    return { isPending, value };
  };

  const renderSecond = () => {
    const [value, updateValue] = useState(0);
    setSecond = updateValue;
    return value;
  };

  firstRuntime.render(renderFirst);
  firstRuntime.commitStateUpdates();
  secondRuntime.render(renderSecond);
  secondRuntime.commitStateUpdates();

  start(() => setFirst(1));
  start(() => setSecond(1));

  withUpdatePriority("urgent", () => firstRuntime.render(renderFirst));
  firstRuntime.commitStateUpdates();

  assert.deepEqual(
    withUpdatePriority("transition", () => firstRuntime.render(renderFirst)),
    { isPending: true, value: 1 },
  );
  firstRuntime.commitStateUpdates();

  await Promise.resolve();

  assert.deepEqual(
    withUpdatePriority("urgent", () => firstRuntime.render(renderFirst)),
    { isPending: true, value: 1 },
  );

  assert.equal(
    withUpdatePriority("transition", () => secondRuntime.render(renderSecond)),
    1,
  );
  secondRuntime.commitStateUpdates();

  await Promise.resolve();

  assert.deepEqual(
    withUpdatePriority("urgent", () => firstRuntime.render(renderFirst)),
    { isPending: false, value: 1 },
  );
  firstRuntime.commitStateUpdates();

  firstRuntime.disconnect();
  secondRuntime.disconnect();
});

test("stays pending while another transition scope is active", async () => {
  const runtime = new HookRuntime(noop, () => true);
  let start: (callback: () => void) => void = noop;
  let setCount: (value: number) => void = noop;
  let shouldThrow = false;

  const render = () => {
    const [isPending, startTransition] = useTransition();
    const [count, updateCount] = useState(0);

    start = startTransition;
    setCount = updateCount;

    if (shouldThrow && count === 1) {
      throw new Error("render failed");
    }

    return { isPending, count };
  };

  assert.deepEqual(runtime.render(render), { count: 0, isPending: false });
  runtime.commitStateUpdates();

  start(() => setCount(1));

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { isPending: true, count: 0 },
  );
  runtime.commitStateUpdates();

  shouldThrow = true;
  assert.throws(
    () => withUpdatePriority("transition", () => runtime.render(render)),
    /render failed/,
  );

  shouldThrow = false;
  assert.deepEqual(
    withUpdatePriority("transition", () => runtime.render(render)),
    { isPending: true, count: 1 },
  );
  runtime.commitStateUpdates();

  await Promise.resolve();

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { isPending: false, count: 1 },
  );
  runtime.commitStateUpdates();
  runtime.disconnect();
});

test("keeps useTransition pending across disconnect until its update commits", async () => {
  let connected = true;
  const runtime = new HookRuntime(noop, () => connected);
  let setCount: (value: number) => void = noop;
  let start: (callback: () => void) => void = noop;

  const render = () => {
    const [isPending, startTransition] = useTransition();
    const [count, updateCount] = useState(0);

    start = startTransition;
    setCount = updateCount;

    return { count, isPending };
  };

  assert.deepEqual(runtime.render(render), { count: 0, isPending: false });
  runtime.commitStateUpdates();

  start(() => setCount(1));
  connected = false;
  runtime.disconnect();

  connected = true;

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { count: 0, isPending: true },
  );
  runtime.commitStateUpdates();

  assert.deepEqual(
    withUpdatePriority("transition", () => runtime.render(render)),
    { count: 1, isPending: true },
  );
  runtime.commitStateUpdates();

  await Promise.resolve();

  assert.deepEqual(
    withUpdatePriority("urgent", () => runtime.render(render)),
    { count: 1, isPending: false },
  );
  runtime.commitStateUpdates();
  runtime.disconnect();
});
