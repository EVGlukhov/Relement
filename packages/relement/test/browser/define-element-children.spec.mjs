import { expect, test } from "@playwright/test";

test("projects and updates defined element children through a default slot", async ({
  page,
}) => {
  await page.goto("/test/browser/index.html");

  const result = await page.evaluate(async () => {
    const indexUrl = new URL("/src/index.ts", location.origin).href;
    const jsxRuntimeUrl = new URL("/src/jsx/jsx-runtime.ts", location.origin)
      .href;

    /** @type {typeof import("../../src/index.js").defineElement} */
    const defineElement = (await import(indexUrl)).defineElement;
    const { jsx } = await import(jsxRuntimeUrl);

    defineElement("x-slot-projection-test", ({ children }) =>
      jsx("section", { children }),
    );

    const host = document.createElement("x-slot-projection-test");
    const first = document.createElement("strong");
    first.textContent = "First";
    host.append(first);
    document.body.append(host);

    const slot = host.shadowRoot?.querySelector("slot");
    if (!slot) throw new Error("Default slot was not rendered");

    const initial = slot
      .assignedElements()
      .map((element) => element.textContent);

    const second = document.createElement("span");
    second.textContent = "Second";
    host.append(second);

    const afterAppend = slot
      .assignedElements()
      .map((element) => element.textContent);

    const childrenStayInLightDom = first.parentElement === host;
    host.remove();

    return { initial, afterAppend, childrenStayInLightDom };
  });

  expect(result).toEqual({
    initial: ["First"],
    afterAppend: ["First", "Second"],
    childrenStayInLightDom: true,
  });
});
