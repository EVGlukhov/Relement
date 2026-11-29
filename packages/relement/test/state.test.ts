import { Window } from "happy-dom";
import assert from "node:assert/strict";
import test from "node:test";
import { useLayoutEffect, useMemo } from "../src/index.js";
import { HookRuntime } from "../src/hooks/runtime.js";

const dom = new Window();

Object.assign(globalThis, {
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  customElements: dom.customElements,
  Node: dom.Node,
});

const { defineElement, useState, useEffect, useRef } =
  await import("../src/index.js");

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
