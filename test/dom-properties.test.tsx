import { Window } from "happy-dom";
import assert from "node:assert/strict";
import test from "node:test";
import { createMount } from "./helpers/dom.js";

const dom = new Window();

Object.assign(globalThis, {
  document: dom.document,
  HTMLElement: dom.HTMLElement,
  Node: dom.Node,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
  customElements: dom.customElements,
});

const { createRoot } = await import("../src/index.js");
const mount = createMount(createRoot);

test("updates input value and checked DOM properties", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);

  const root = createRoot(host);
  root.render(<input value="first" checked={false} />);

  const input = host.querySelector<HTMLInputElement>("input");
  assert.ok(input);
  assert.equal(input.value, "first");
  assert.equal(input.checked, false);

  root.render(<input value="second" checked={true} />);
  assert.equal(input.value, "second");
  assert.equal(input.checked, true);

  root.render(<input />);
  assert.equal(input.value, "");
  assert.equal(input.checked, false);
});

test("calls a function form action with native FormData", () => {
  const host = document.createElement("div");
  document.body.appendChild(host);

  let submittedData: FormData | undefined;

  const action = (formData: FormData) => {
    submittedData = formData;
  };

  createRoot(host).render(
    <form action={action}>
      <input name="email" value="person@example.test" />
    </form>,
  );

  const form = host.querySelector("form");
  assert.ok(form);

  const event = new Event("submit", {
    bubbles: true,
    cancelable: true,
  });

  form.dispatchEvent(event);

  assert.equal(event.defaultPrevented, true);
  assert.equal(submittedData?.get("email"), "person@example.test");

  host.remove();
});

test("sets defaultValue for uncontrolled inputs and textareas", () => {
  const { host } = mount(
    <>
      <input defaultValue="Initial input" />
      <textarea defaultValue="Initial textarea" />
    </>,
  );

  const input = host.querySelector("input");
  const textarea = host.querySelector("textarea");
  assert.ok(input);
  assert.ok(textarea);

  assert.equal(input.defaultValue, "Initial input");
  assert.equal(input.value, "Initial input");

  assert.equal(textarea.defaultValue, "Initial textarea");
  assert.equal(textarea.value, "Initial textarea");

  host.remove();
});

test("sets defaultChecked for uncontrolled checkbox and radio inputs", () => {
  const { host, root } = mount(
    <>
      <input type="checkbox" defaultChecked={true} />
      <input type="radio" name="choice" defaultChecked={true} />
    </>,
  );

  const inputs = host.querySelectorAll<HTMLInputElement>("input");
  const checkbox = inputs[0];
  const radio = inputs[1];
  assert.ok(checkbox);
  assert.ok(radio);

  assert.equal(checkbox.defaultChecked, true);
  assert.equal(checkbox.checked, true);
  assert.equal(radio.defaultChecked, true);
  assert.equal(radio.checked, true);

  checkbox.checked = false;

  root.render(
    <>
      <input type="checkbox" defaultChecked={true} />
      <input type="radio" name="choice" defaultChecked={true} />
    </>,
  );

  assert.equal(checkbox.checked, false);

  host.remove();
});

test("sets defaultValue for a single select", () => {
  const { host } = mount(
    <select defaultValue="second">
      <option value="first">First</option>
      <option value="second">Second</option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);

  const options = select.querySelectorAll("option");
  assert.equal(select.value, "second");
  assert.equal(options[0]?.defaultSelected, false);
  assert.equal(options[1]?.defaultSelected, true);

  host.remove();
});

test("sets defaultValue for a multiple select", () => {
  const { host } = mount(
    <select multiple defaultValue={["first", "third"]}>
      <option value="first">First</option>
      <option value="second">Second</option>
      <option value="third">Third</option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);

  const options = select.querySelectorAll("option");
  assert.deepEqual(
    Array.from(select.selectedOptions, (option) => option.value),
    ["first", "third"],
  );
  assert.equal(options[0]?.defaultSelected, true);
  assert.equal(options[1]?.defaultSelected, false);
  assert.equal(options[2]?.defaultSelected, true);

  host.remove();
});

test("sets defaultSelected for an option", () => {
  const { host, root } = mount(
    <select>
      <option value="first">First</option>
      <option value="second" defaultSelected={true}>
        Second
      </option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);

  const options = select.querySelectorAll("option");
  assert.equal(options[1]?.hasAttribute("selected"), true);
  assert.equal(options[1]?.selected, true);
  assert.equal(select.value, "second");

  select.value = "first";

  root.render(
    <select>
      <option value="first">First</option>
      <option value="second" defaultSelected={true}>
        Second
      </option>
    </select>,
  );

  assert.equal(select.value, "first");

  host.remove();
});

test("updates a controlled single select after rendering options", () => {
  const { host, root } = mount(
    <select value="second">
      <option value="first">First</option>
      <option value="second">Second</option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);
  assert.equal(select.value, "second");

  root.render(
    <select value="first">
      <option value="first">First</option>
      <option value="second">Second</option>
    </select>,
  );

  assert.equal(select.value, "first");
  host.remove();
});

test("updates a controlled multiple select", () => {
  const { host, root } = mount(
    <select multiple value={["first", "third"]}>
      <option value="first">First</option>
      <option value="second">Second</option>
      <option value="third">Third</option>
    </select>,
  );

  const select = host.querySelector("select");
  assert.ok(select);
  assert.deepEqual(
    Array.from(select.selectedOptions, (option) => option.value),
    ["first", "third"],
  );

  const selectedValues = () =>
    Array.from(select.options)
      .filter((option) => option.selected)
      .map((option) => option.value);

  assert.deepEqual(selectedValues(), ["first", "third"]);

  root.render(
    <select multiple value={["second"]}>
      <option value="first">First</option>
      <option value="second">Second</option>
      <option value="third">Third</option>
    </select>,
  );

  assert.deepEqual(selectedValues(), ["second"]);

  host.remove();
});

test("resets uncontrolled form controls to their default values", () => {
  const { host } = mount(
    <form>
      <input id="name" name="name" defaultValue="Initial name" />
      <textarea id="notes" name="notes" defaultValue="Initial notes" />

      <input id="checkbox" name="checkbox" defaultChecked={true} />
      <input id="radio-first" name="choice" type="radio" value="first" />
      <input
        id="radio-second"
        name="choice"
        type="radio"
        value="second"
        defaultChecked={true}
      />

      <select id="single" name="single" defaultValue="second">
        <option value="first">First</option>
        <option value="second">Second</option>
      </select>
    </form>,
  );

  const form = host.querySelector("form");
  const name = host.querySelector<HTMLInputElement>("#name");
  const notes = host.querySelector<HTMLTextAreaElement>("#notes");
  const checkbox = host.querySelector<HTMLInputElement>("#checkbox");
  const radioFirst = host.querySelector<HTMLInputElement>("#radio-first");
  const radioSecond = host.querySelector<HTMLInputElement>("#radio-second");
  const single = host.querySelector<HTMLSelectElement>("#single");

  assert.ok(form);
  assert.ok(name);
  assert.ok(notes);
  assert.ok(checkbox);
  assert.ok(radioFirst);
  assert.ok(radioSecond);
  assert.ok(single);

  name.value = "Changed";
  notes.value = "Changed";
  checkbox.checked = false;
  radioFirst.checked = true;
  single.value = "first";

  form.reset();

  assert.equal(name.value, "Initial name");
  assert.equal(notes.value, "Initial notes");
  assert.equal(checkbox.checked, true);
  assert.equal(radioFirst.checked, false);
  assert.equal(radioSecond.checked, true);
  assert.equal(single.value, "second");

  host.remove();
});
