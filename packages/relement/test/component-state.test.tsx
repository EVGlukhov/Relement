import { Window } from "happy-dom";
import assert from "node:assert/strict";
import test from "node:test";
import { createMount, queryAllDeep, queryDeep } from "./helpers/dom.js";
import { withUpdatePriority } from "../src/core/update-priority.js";

const dom = new Window();

Object.assign(globalThis, {
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  Node: dom.Node,
  customElements: dom.customElements,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
});

const { createRoot, useState, useActionState, useLayoutEffect } =
  await import("../src/index.js");

const mount = createMount(createRoot);

const flushUpdates = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

function RollbackCounter({ label }: { label: string }) {
  const [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount((value) => value + 1)}>
      {label}: {count}
    </button>
  );
}

function RollbackApp({ label, invalid }: { label: string; invalid: boolean }) {
  return (
    <main>
      <RollbackCounter label={label} />
      {invalid && <input type="file" value="not allowed" />}
    </main>
  );
}

test("gives each function component its own state", async () => {
  function Counter() {
    const [count, setCount] = useState(0);

    return (
      <button onClick={() => setCount((value) => value + 1)}>{count}</button>
    );
  }

  function TwoCountersApp() {
    return (
      <main>
        <Counter />
        <Counter />
      </main>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);
  root.render(<TwoCountersApp />);

  const buttons = queryAllDeep<HTMLButtonElement>(host, "button");

  assert.equal(buttons.length, 2);
  assert.equal(buttons[0].textContent, "0");
  assert.equal(buttons[1].textContent, "0");

  buttons[0].click();
  await flushUpdates();

  const updatedButtons = queryAllDeep<HTMLButtonElement>(host, "button");

  assert.equal(updatedButtons[0].textContent, "1");
  assert.equal(updatedButtons[1].textContent, "0");
});

test("preserves child state when its parent rerenders", async () => {
  let rerenderParent = (): void => {};

  function Counter() {
    const [count, setCount] = useState(0);

    return (
      <button onClick={() => setCount((value) => value + 1)}>{count}</button>
    );
  }

  function Parent() {
    const [version, setVersion] = useState(0);
    rerenderParent = () => setVersion((value) => value + 1);

    return (
      <main>
        <p>Parent version: {version}</p>
        <Counter />
      </main>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<Parent />);

  queryDeep<HTMLButtonElement>(host, "button")?.click();
  rerenderParent();
  await flushUpdates();

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Parent version: 1",
  );
  assert.equal(queryDeep<HTMLButtonElement>(host, "button")?.textContent, "1");
  const button = queryDeep<HTMLButtonElement>(host, "button");
  assert.equal(button?.parentElement?.tagName, "MAIN");
  assert.equal(queryDeep(host, "r-counter"), undefined);
});

test("restores component props when a parent render aborts", async () => {
  const { host, root } = mount(<RollbackApp label="old" invalid={false} />);

  assert.throws(
    () => root.render(<RollbackApp label="new" invalid={true} />),
    /Cannot set a non-empty "value" on an <input type="file">/,
  );

  queryDeep<HTMLButtonElement>(host, "button")?.click();
  await flushUpdates();

  assert.equal(queryDeep<HTMLButtonElement>(host, "button")?.textContent, "old: 1");
});

test("preserves keyed component state when siblings reorder", async () => {
  function KeyedCounter({ id }: { id: string }) {
    const [count, setCount] = useState(0);

    return (
      <button data-counter={id} onClick={() => setCount((value) => value + 1)}>
        {id}: {count}
      </button>
    );
  }

  function KeyedCountersApp() {
    const [reversed, setReversed] = useState(false);
    const ids = reversed ? ["b", "a"] : ["a", "b"];

    return (
      <main>
        <button onClick={() => setReversed((value) => !value)}>Reverse</button>
        {ids.map((id) => (
          <KeyedCounter key={id} id={id} />
        ))}
      </main>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<KeyedCountersApp />);

  const counters = queryAllDeep<HTMLButtonElement>(host, "[data-counter]");
  counters[0].click();
  counters[1].click();
  counters[1].click();

  queryDeep<HTMLButtonElement>(host, "main > button")?.click();
  await flushUpdates();

  assert.equal(
    queryDeep<HTMLButtonElement>(host, '[data-counter="a"]')?.textContent,
    "a: 1",
  );
  assert.equal(
    queryDeep<HTMLButtonElement>(host, '[data-counter="b"]')?.textContent,
    "b: 2",
  );
});

test("preserves keyed component state when appending a sibling", async () => {
  function KeyedCounter({ id }: { id: string }) {
    const [count, setCount] = useState(0);

    return (
      <button data-counter={id} onClick={() => setCount((value) => value + 1)}>
        {id}: {count}
      </button>
    );
  }

  function KeyedCountersApp() {
    const [ids, setIds] = useState(["a"]);

    return (
      <main>
        <button onClick={() => setIds((current) => [...current, "b"])}>
          Append
        </button>
        {ids.map((id) => (
          <KeyedCounter key={id} id={id} />
        ))}
      </main>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<KeyedCountersApp />);

  queryDeep<HTMLButtonElement>(host, '[data-counter="a"]')?.click();
  await flushUpdates();
  queryDeep<HTMLButtonElement>(host, "main > button")?.click();
  await flushUpdates();

  assert.equal(
    queryDeep<HTMLButtonElement>(host, '[data-counter="a"]')?.textContent,
    "a: 1",
  );
  assert.equal(
    queryDeep<HTMLButtonElement>(host, '[data-counter="b"]')?.textContent,
    "b: 0",
  );
});

test("tracks pending state and result for an async form action", async () => {
  let resolveAction: ((value: string) => void) | undefined;
  const actionResult = new Promise<string>((resolve) => {
    resolveAction = resolve;
  });

  function ActionForm() {
    const [message, formAction, isPending] = useActionState(
      async (previousMessage: string, formData: FormData) => {
        const result = await actionResult;
        return `${previousMessage} ${formData.get("name")} ${result}`;
      },
      "Ready",
    );

    return (
      <>
        <p>{isPending ? "Saving..." : message}</p>
        <form action={formAction}>
          <input name="name" value="Ada" />
        </form>
      </>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ActionForm />);

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Ready",
  );

  const form = queryDeep<HTMLFormElement>(host, "form");
  assert.ok(form);

  assert.equal(form.checkValidity(), true);
  let defaultPrevented = false;
  form.addEventListener("submit", (event) => {
    defaultPrevented = event.defaultPrevented;
  });

  form.requestSubmit();

  assert.equal(defaultPrevented, true);
  await flushUpdates();

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Saving...",
  );

  assert.ok(resolveAction);
  resolveAction("saved");
  await actionResult;
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  await flushUpdates();

  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "p")?.textContent,
    "Ready Ada saved",
  );

  host.remove();
});

test("does not call a form action when native validation fails", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);

  let actionCalled = false;

  createRoot(host).render(
    <form
      action={() => {
        actionCalled = true;
      }}
    >
      <input name="email" required value="" />
    </form>,
  );

  const form = host.querySelector("form");
  assert.ok(form);

  assert.equal(form.checkValidity(), false);
  form.requestSubmit();

  assert.equal(actionCalled, false);
  host.remove();
});

test("shows validation errors and skips the action when validation fails", async () => {
  let actionCalled = false;
  const validationResolvers: (() => void)[] = [];
  const validationResult = new Promise<void>((resolve) => {
    validationResolvers.push(resolve);
  });

  function ValidatedForm() {
    const [state, formAction, isPending, errors] = useActionState(
      (_previousState: string, _formData: FormData) => {
        actionCalled = true;
        return "Submitted";
      },
      "Ready",
      async () => {
        await validationResult;
        return {
          fields: {
            email: ["Enter a valid email", "This email is already used"],
          },
          form: ["Please fix the highlighted fields"],
        };
      },
    );

    return (
      <>
        <p data-state>{state}</p>
        <p data-pending>{isPending ? "yes" : "no"}</p>
        <p data-field-errors>{errors.fields.email?.join(" | ")}</p>
        <p data-form-errors>{errors.form.join(" | ")}</p>

        <form action={formAction}>
          <input name="email" value="not-an-email" />
        </form>
      </>
    );
  }

  const host = document.createElement("div");
  document.body.appendChild(host);
  createRoot(host).render(<ValidatedForm />);

  const form = queryDeep<HTMLFormElement>(host, "form");
  assert.ok(form);

  form.requestSubmit();
  await flushUpdates();

  const resolveValidation = validationResolvers.pop();
  assert.ok(resolveValidation);
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "[data-pending]")?.textContent,
    "yes",
  );

  resolveValidation();
  await flushUpdates();

  assert.equal(actionCalled, false);
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "[data-state]")?.textContent,
    "Ready",
  );
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "[data-pending]")?.textContent,
    "no",
  );
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "[data-field-errors]")?.textContent,
    "Enter a valid email | This email is already used",
  );
  assert.equal(
    queryDeep<HTMLParagraphElement>(host, "[data-form-errors]")?.textContent,
    "Please fix the highlighted fields",
  );

  host.remove();
});

test("runs live validation for native field events", async () => {
  let validationCount = 0;
  const validationResolvers: (() => void)[] = [];

  function LiveValidatedForm() {
    const [, formAction, isPending, errors, validation] = useActionState(
      (_previousState: string) => "Submitted",
      "Ready",
      async () => {
        validationCount++;
        await new Promise<void>((resolve) => {
          validationResolvers.push(resolve);
        });
        return {
          fields: { email: ["Invalid email"] },
          form: [],
        };
      },
    );

    return (
      <>
        <p data-validating>{validation.isValidating ? "yes" : "no"}</p>
        <p data-pending>{isPending ? "yes" : "no"}</p>
        <p data-error>{errors.fields.email?.join()}</p>
        <form action={formAction}>
          <input
            name="email"
            onBlur={validation.onBlur}
            onInput={validation.onInput}
            onChange={validation.onChange}
          />
        </form>
      </>
    );
  }

  const { host } = mount(<LiveValidatedForm />);

  const input = queryDeep<HTMLInputElement>(host, "input");
  assert.ok(input);

  for (const [index, eventName] of ["input", "change", "blur"].entries()) {
    input.dispatchEvent(
      new Event(eventName, { bubbles: true, cancelable: true }),
    );

    assert.equal(validationCount, index + 1);
    await flushUpdates();

    assert.equal(
      queryDeep<HTMLParagraphElement>(host, "[data-validating]")?.textContent,
      "yes",
    );

    assert.equal(
      queryDeep<HTMLParagraphElement>(host, "[data-pending]")?.textContent,
      "no",
    );

    const resolveValidation = validationResolvers.pop();
    assert.ok(resolveValidation);
    resolveValidation();
    await flushUpdates();

    assert.equal(
      queryDeep<HTMLParagraphElement>(host, "[data-validating]")?.textContent,
      "no",
    );

    assert.equal(
      queryDeep<HTMLParagraphElement>(host, "[data-error]")?.textContent,
      "Invalid email",
    );
  }

  assert.equal(validationCount, 3);
  host.remove();
});

test("selects a controlled value when its option is added later", () => {
  const { host, root } = mount(
    <select value="second">
      <option value="first">First</option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);

  root.render(
    <select value="second">
      <option value="first">First</option>
      <option value="second">Second</option>
    </select>,
  );

  assert.equal(select.value, "second");
  host.remove();
});

test("resets to defaultValue when its option is added later", () => {
  const { host, root } = mount(
    <form>
      <select defaultValue="second">
        <option value="first">First</option>
      </select>
    </form>,
  );

  const form = host.querySelector("form");
  const select = host.querySelector("select");
  assert.ok(form);
  assert.ok(select);

  root.render(
    <form>
      <select defaultValue="second">
        <option value="first">First</option>
        <option value="second">Second</option>
      </select>
    </form>,
  );

  select.value = "first";
  form.reset();

  assert.equal(select.value, "second");
  host.remove();
});

test("keeps controlled value and defaultValue separate for a select", () => {
  const { host, root } = mount(
    <form>
      <select value="first" defaultValue="second">
        <option value="first">First</option>
        <option value="second">Second</option>
      </select>
    </form>,
  );

  const select = host.querySelector("select");
  assert.ok(select);

  const options = select.querySelectorAll("option");
  assert.equal(select.value, "first");
  assert.equal(options[0]?.defaultSelected, false);
  assert.equal(options[1]?.defaultSelected, true);

  select.value = "second";

  root.render(
    <form>
      <select value="first" defaultValue="second">
        <option value="first">First</option>
        <option value="second">Second</option>
      </select>
    </form>,
  );

  const rerenderedSelect = host.querySelector("select");
  assert.ok(rerenderedSelect);

  const rerenderedOptions = rerenderedSelect.querySelectorAll("option");
  assert.equal(rerenderedSelect.value, "first");
  assert.equal(rerenderedOptions[1]?.defaultSelected, true);

  host.remove();
});

test("runs an urgent update between transition render slices", async () => {
  const itemCount = 40;
  const events: string[] = [];
  let hostAtUrgent: HTMLElement | undefined;
  let rowsAtUrgent = -1;
  let startTransition = (): void => {};
  let resolveCompleted = (): void => {};
  const completed = new Promise<void>((resolve) => {
    resolveCompleted = () => resolve();
  });

  function TransitionSliceRow({
    index,
    count,
  }: {
    index: number;
    count: number;
  }) {
    if (count === itemCount && index === itemCount - 1) {
      events.push("last-row");
    }

    return <li>{index}</li>;
  }

  function TransitionSliceApp() {
    const [rows, setRows] = useState<number[]>([]);
    const [urgent, setUrgent] = useState(false);

    useLayoutEffect(() => {
      if (rows.length === itemCount) {
        resolveCompleted();
      }
    });

    startTransition = () => {
      withUpdatePriority("transition", () => {
        setRows(Array.from({ length: itemCount }, (_, index) => index));
      });

      setTimeout(() => {
        if (!hostAtUrgent) {
          throw new Error("Test host is not mounted.");
        }

        rowsAtUrgent = queryAllDeep(hostAtUrgent, "li").length;
        setUrgent(true);
      }, 0);
    };

    if (urgent) events.push("urgent-render");

    return (
      <main>
        <p>Result</p>
        <ul>
          {rows.map((index) => (
            <TransitionSliceRow key={index} index={index} count={rows.length} />
          ))}
        </ul>
      </main>
    );
  }

  const { host } = mount(<TransitionSliceApp />);
  hostAtUrgent = host;

  startTransition();
  await completed;

  assert.equal(rowsAtUrgent, 0);

  const urgentIndex = events.indexOf("urgent-render");
  const lastRowIndex = events.indexOf("last-row");

  assert.notEqual(urgentIndex, -1);
  assert.ok(urgentIndex < lastRowIndex);
  assert.equal(queryAllDeep(host, "li").length, itemCount);

  host.remove();
});
