import { Window } from "happy-dom";
import assert from "node:assert/strict";
import test from "node:test";
import moduleStyles from "./fixtures/component.module.css";
import { ErrorBoundary, use, useLayoutEffect } from "../src/index.js";

const dom = new Window();

Object.assign(globalThis, {
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  Node: dom.Node,
  customElements: dom.customElements,
});

const {
  createRoot,
  defineElement,
  registerGlobalStyles,
  Suspense,
  Portal,
  memo,
  useState,
} = await import("../src/index.js");

function queryAllDeep<T extends Element>(
  root: ParentNode,
  selector: string,
): T[] {
  const results = Array.from(root.querySelectorAll<T>(selector));

  for (const element of root.querySelectorAll<HTMLElement>("*")) {
    if (element.shadowRoot) {
      results.push(...queryAllDeep<T>(element.shadowRoot, selector));
    }
  }

  return results;
}

function queryDeep<T extends Element>(
  root: ParentNode,
  selector: string,
): T | undefined {
  return queryAllDeep<T>(root, selector)[0];
}

test("passes props and children to function components", () => {
  function PropsPanel({
    title,
    children,
  }: {
    title: string;
    children: string;
  }) {
    return (
      <article>
        <h1>{title}</h1>
        <p>{children}</p>
      </article>
    );
  }

  function PropsApp() {
    return <PropsPanel title="Welcome">Panel content</PropsPanel>;
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<PropsApp />);

  assert.equal(
    queryDeep<HTMLHeadingElement>(host, "h1")?.textContent,
    "Welcome",
  );
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Panel content",
  );
});

test("renders fragments without adding a wrapper", () => {
  function FragmentApp() {
    return (
      <>
        <span>First</span>
        <span>Second</span>
      </>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<FragmentApp />);

  assert.deepEqual(
    Array.from(host.children, (element) => element.tagName),
    ["SPAN", "SPAN"],
  );
});

test("applies className and object styles to HTML elements", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(
    <p
      className="greeting"
      style={{ color: "red", backgroundColor: "lightblue" }}
    >
      Hello
    </p>,
  );

  const paragraph = queryDeep<HTMLParagraphElement>(host, "p");
  assert.ok(paragraph);

  assert.equal(paragraph.className, "greeting");
  assert.equal(paragraph.style.color, "red");
  assert.equal(paragraph.style.backgroundColor, "lightblue");
});

test("renders function component output directly into its parent tree", () => {
  function ShadowApp() {
    return <p>Inside</p>;
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ShadowApp />);

  const paragraph = host.querySelector("p");
  assert.equal(paragraph?.textContent, "Inside");
  assert.equal(paragraph?.parentElement, host);
  assert.equal(host.querySelector("r-shadow-app"), null);
});

test("keeps a function component row directly under tbody", () => {
  function Row({ id }: { id: number }) {
    return (
      <tr data-row-id={id}>
        <td>{id}</td>
      </tr>
    );
  }

  function Table() {
    return (
      <table>
        <tbody>
          <Row key={1} id={1} />
        </tbody>
      </table>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<Table />);

  const row = host.querySelector("tbody > tr");
  assert.equal(row?.getAttribute("data-row-id"), "1");
  assert.equal(host.querySelector("tbody > r-row"), null);
});

test("injects registered module styles into a defined element shadow root", () => {
  function StyledDemo() {
    return <div className={moduleStyles.box}>Styled</div>;
  }

  defineElement("x-styled-demo", StyledDemo);

  const host = document.createElement("div");
  document.body.appendChild(host);
  const component = document.createElement("x-styled-demo");
  host.append(component);

  assert.ok(component?.shadowRoot);

  const injectedCSS = component.shadowRoot.querySelector(
    "style[data-relement-styles]",
  )?.textContent;

  assert.match(injectedCSS ?? "", /color:\s*red/);
  assert.equal(
    component.shadowRoot.querySelector(`.${moduleStyles.box}`)?.textContent,
    "Styled",
  );
});

test("injects module styles for transparent components into the document", () => {
  function StyledDemo() {
    return <div className={moduleStyles.box}>Styled</div>;
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<StyledDemo />);

  const element = host.querySelector(`.${moduleStyles.box}`);
  const injectedCSS = document.head.querySelector(
    "style[data-relement-styles]",
  )?.textContent;

  assert.equal(element?.parentElement, host);
  assert.match(injectedCSS ?? "", /color:\s*red/);
});

test("injects registered global styles into the document and defined element shadow root", () => {
  function GlobalStylesDemo() {
    return <div className="global-style-test">Styled globally</div>;
  }

  const css = ".global-style-test { color: rebeccapurple; }";
  registerGlobalStyles("test/global.css", css);
  defineElement("x-global-styles-demo", GlobalStylesDemo);

  const host = document.createElement("div");
  document.body.appendChild(host);
  const component = document.createElement("x-global-styles-demo");
  host.append(component);
  assert.ok(component?.shadowRoot);

  const shadowStyles = component.shadowRoot.querySelector(
    "style[data-relement-styles]",
  );
  assert.match(shadowStyles?.textContent ?? "", /color:\s*rebeccapurple/);

  const documentStyles = document.head.querySelector(
    "style[data-relement-global-styles]",
  );
  assert.match(documentStyles?.textContent ?? "", /color:\s*rebeccapurple/);
});

test("shows fallback when a child suspends", async () => {
  function AsyncText({ promise }: { promise: PromiseLike<string> }) {
    return <p>{use(promise)}</p>;
  }

  function SuspenseDemo({ promise }: { promise: PromiseLike<string> }) {
    return (
      <Suspense fallback={<p>Loading profile...</p>}>
        <AsyncText promise={promise} />
      </Suspense>
    );
  }

  let resolveProfile: ((value: string) => void) | undefined;
  const profilePromise = new Promise<string>((resolve) => {
    resolveProfile = resolve;
  });
  const host = document.createElement("div");
  document.body.appendChild(host);

  createRoot(host).render(<SuspenseDemo promise={profilePromise} />);

  await new Promise<void>((resolve) => queueMicrotask(resolve));
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Loading profile...",
  );

  assert.ok(resolveProfile);
  resolveProfile("Profile loaded");
  await profilePromise;

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Profile loaded",
  );
});

test("shows an error fallback when a nested child throws during render", async () => {
  function BrokenPanel(): never {
    throw new Error("render failed");
  }

  function ErrorBoundaryDemo() {
    return (
      <ErrorBoundary
        fallback={(error) => (
          <p role="alert">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
        )}
      >
        <section>
          <BrokenPanel />
        </section>
      </ErrorBoundary>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ErrorBoundaryDemo />);

  await new Promise<void>((resolve) => queueMicrotask(resolve));

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, '[role="alert"]')?.textContent,
    "render failed",
  );
});

test("catches a rejected promise inside Suspense", async () => {
  const failure = new Error("profile load failed");
  const profilePromise = Promise.reject<string>(failure);

  function AsyncText() {
    return <p>{use(profilePromise)}</p>;
  }

  function ErrorBoundaryDemo() {
    return (
      <ErrorBoundary
        fallback={(error) => (
          <p role="alert">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
        )}
      >
        <Suspense fallback={<p>Loading profile...</p>}>
          <AsyncText />
        </Suspense>
      </ErrorBoundary>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ErrorBoundaryDemo />);

  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, '[role="alert"]')?.textContent,
    "profile load failed",
  );
});

test("passes errors from an error fallback to its parent boundary", async () => {
  function BrokenPanel(): never {
    throw new Error("render failed");
  }

  function BrokenFallback(): never {
    throw new Error("fallback failed");
  }

  function ErrorBoundaryDemo() {
    return (
      <ErrorBoundary
        fallback={(error) => (
          <p role="alert">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
        )}
      >
        <ErrorBoundary fallback={() => <BrokenFallback />}>
          <BrokenPanel />
        </ErrorBoundary>
      </ErrorBoundary>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ErrorBoundaryDemo />);

  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, '[role="alert"]')?.textContent,
    "fallback failed",
  );
});

test("renders portal content in its target and cleans it up on unmount", () => {
  const host = document.createElement("div");
  const target = document.createElement("div");

  document.body.append(host, target);

  function PortalApp() {
    return (
      <Portal target={target}>
        <p>Rendered elsewhere</p>
      </Portal>
    );
  }

  const root = createRoot(host);
  root.render(<PortalApp />);

  assert.equal(target.querySelector("p")?.textContent, "Rendered elsewhere");
  assert.equal(host.querySelector("p"), null);

  root.render(null);

  assert.equal(target.querySelector("p"), null);
  assert.equal(target.querySelector("[data-relement-portal]"), null);

  host.remove();
  target.remove();
});

test("preserves a portal when its target is the root host", () => {
  const host = document.createElement("div");
  document.body.append(host);

  const root = createRoot(host);

  root.render(
    <Portal target={host}>
      <p>Portal content</p>
    </Portal>,
  );

  assert.equal(host.querySelector("p")?.textContent, "Portal content");
  assert.equal(host.querySelectorAll("[data-relement-portal]").length, 1);

  root.render(
    <Portal target={host}>
      <p>Portal content updated</p>
    </Portal>,
  );

  assert.equal(host.querySelector("p")?.textContent, "Portal content updated");
  assert.equal(host.querySelectorAll("[data-relement-portal]").length, 1);

  root.render(null);

  assert.equal(host.querySelector("p"), null);
  assert.equal(host.querySelector("[data-relement-portal]"), null);

  host.remove();
});

test("shows an error fallback when a layout effect throws after commit", async () => {
  function BrokenPanel() {
    useLayoutEffect(() => {
      throw new Error("layout effect failed");
    }, []);

    return <p>content</p>;
  }

  function ErrorBoundaryDemo() {
    return (
      <ErrorBoundary
        fallback={(error) => (
          <p role="alert">
            {error instanceof Error ? error.message : "Unknown error"}
          </p>
        )}
      >
        <BrokenPanel />
      </ErrorBoundary>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);

  try {
    createRoot(host).render(<ErrorBoundaryDemo />);
    await new Promise<void>((resolve) => queueMicrotask(resolve));

    assert.equal(
      queryDeep<HTMLParagraphElement>(host, '[role="alert"]')?.textContent,
      "layout effect failed",
    );
  } finally {
    host.remove();
  }
});

test("passes object and function props to defined elements", () => {
  const values = new Map([["answer", 42]]);
  const selected = new Set(["first"]);
  const formatter = (value: number) => `answer:${value}`;

  let receivedValues: Map<string, number> | undefined;
  let receivedSelected: Set<string> | undefined;
  let receivedFormatter: typeof formatter | undefined;

  defineElement<{
    values: Map<string, number>;
    selected: Set<string>;
    formatter: (value: number) => string;
  }>(
    "x-object-props-test",
    ({
      values: propValues,
      selected: propSelected,
      formatter: propFormatter,
    }) => {
      receivedValues = propValues;
      receivedSelected = propSelected;
      receivedFormatter = propFormatter;

      const text =
        propValues instanceof Map && typeof propFormatter === "function"
          ? propFormatter(propValues.get("answer") ?? 0)
          : "missing";

      return <p>{text}</p>;
    },
  );

  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  root.render(
    <x-object-props-test
      values={values}
      selected={selected}
      formatter={formatter}
    />,
  );

  const element = host.querySelector("x-object-props-test");
  assert.ok(element);
  assert.equal(element.getAttribute("values"), null);
  assert.equal(receivedValues, values);
  assert.equal(receivedSelected, selected);
  assert.equal(receivedFormatter, formatter);
  assert.equal(
    element.shadowRoot?.querySelector("p")?.textContent,
    "answer:42",
  );

  const updatedValues = new Map([["answer", 84]]);
  const updatedSelected = new Set(["second"]);
  const updatedFormatter = (value: number) => `updated:${value}`;

  root.render(
    <x-object-props-test
      values={updatedValues}
      selected={updatedSelected}
      formatter={updatedFormatter}
    />,
  );

  assert.equal(receivedValues, updatedValues);
  assert.equal(receivedSelected, updatedSelected);
  assert.equal(receivedFormatter, updatedFormatter);
  assert.equal(
    element.shadowRoot?.querySelector("p")?.textContent,
    "updated:84",
  );

  root.render(
    <x-object-props-test
      selected={updatedSelected}
      formatter={updatedFormatter}
    />,
  );
  assert.equal(receivedValues, undefined);

  host.remove();
});

test("skips a memoized component render when props are shallow-equal", () => {
  let renderCount = 0;

  const MemoizedLabel = memo(({ value }: { value: number }) => {
    renderCount += 1;
    return <p>{value}</p>;
  });

  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);

  root.render(<MemoizedLabel value={1} />);
  assert.equal(renderCount, 1);

  root.render(<MemoizedLabel value={1} />);
  assert.equal(renderCount, 1);
  assert.equal(queryDeep(host, "p")?.textContent, "1");

  root.render(<MemoizedLabel value={2} />);
  assert.equal(renderCount, 2);
  assert.equal(queryDeep(host, "p")?.textContent, "2");

  host.remove();
});

test("uses a custom comparator for memoized component props", () => {
  let renderCount = 0;

  const MemoizedLabel = memo(
    ({ label }: { label: string; metadata: { version: number } }) => {
      renderCount += 1;
      return <p>{label}</p>;
    },
    (previousProps, nextProps) => previousProps.label === nextProps.label,
  );

  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);

  root.render(<MemoizedLabel label="Hello" metadata={{ version: 1 }} />);
  assert.equal(renderCount, 1);

  root.render(<MemoizedLabel label="Hello" metadata={{ version: 2 }} />);
  assert.equal(renderCount, 1);
  assert.equal(queryDeep(host, "p")?.textContent, "Hello");

  root.render(<MemoizedLabel label="Goodbye" metadata={{ version: 3 }} />);
  assert.equal(renderCount, 2);
  assert.equal(queryDeep(host, "p")?.textContent, "Goodbye");

  host.remove();
});

test("rerenders a memoized component when children change", () => {
  let renderCount = 0;

  const MemoizedPanel = memo(({ children }: { children: string }) => {
    renderCount += 1;
    return <p>{children}</p>;
  });

  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);

  root.render(<MemoizedPanel>First</MemoizedPanel>);
  assert.equal(renderCount, 1);
  assert.equal(queryDeep(host, "p")?.textContent, "First");

  root.render(<MemoizedPanel>Second</MemoizedPanel>);
  assert.equal(renderCount, 2);
  assert.equal(queryDeep(host, "p")?.textContent, "Second");

  host.remove();
});

test("allows a memoized component to update its own state", async () => {
  let renderCount = 0;

  const MemoizedCounter = memo(({ id }: { id: string }) => {
    const [count, setCount] = useState(0);
    renderCount += 1;

    return (
      <button data-counter={id} onClick={() => setCount((value) => value + 1)}>
        {count}
      </button>
    );
  });

  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);

  root.render(<MemoizedCounter id="counter" />);
  assert.equal(renderCount, 1);

  root.render(<MemoizedCounter id="counter" />);
  assert.equal(renderCount, 1);

  queryDeep<HTMLButtonElement>(host, "button")?.click();
  await new Promise<void>((resolve) => setTimeout(resolve, 0));

  assert.equal(renderCount, 2);
  assert.equal(queryDeep(host, "button")?.textContent, "1");

  host.remove();
});
