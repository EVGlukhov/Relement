import { expect, test } from "@playwright/test";

test("form.reset restores multiple select defaults", async ({ page }) => {
  await page.goto("/test/browser/index.html");

  const selectedValues = await page.evaluate(async () => {
    const indexUrl = new URL("/src/index.ts", window.location.origin).href;
    const jsxRuntimeUrl = new URL(
      "/src/jsx/jsx-runtime.ts",
      window.location.origin,
    ).href;

    const { createRoot } = await import(indexUrl);
    const { jsx } = await import(jsxRuntimeUrl);

    const host = document.createElement("div");
    document.body.append(host);

    const options = ["first", "second", "third"].map((value) =>
      jsx("option", { value, children: value }),
    );

    const select = jsx("select", {
      id: "multiple",
      multiple: true,
      defaultValue: ["first", "third"],
      children: options,
    });

    createRoot(host).render(jsx("form", { children: [select] }));

    const form = host.querySelector("form");
    const selectElement = host.querySelector("select");

    if (!form || !selectElement) {
      throw new Error("Form or select was not rendered");
    }

    for (const option of selectElement.options) {
      option.selected = option.value === "second";
    }

    form.reset();

    const selected = Array.from(selectElement.options)
      .filter((option) => option.selected)
      .map((option) => option.value);

    host.remove();
    return selected;
  });

  expect(selectedValues).toEqual(["first", "third"]);
});

test("rejects non-empty values for file inputs", async ({ page }) => {
  await page.goto("/test/browser/index.html");

  const errorNames = await page.evaluate(async () => {
    const indexUrl = new URL("/src/index.ts", window.location.origin).href;
    const jsxRuntimeUrl = new URL(
      "/src/jsx/jsx-runtime.ts",
      window.location.origin,
    ).href;

    const { createRoot } = await import(indexUrl);
    const { jsx } = await import(jsxRuntimeUrl);
    const errors = [];

    for (const props of [
      { type: "file", value: "file.txt" },
      { type: "file", defaultValue: "file.txt" },
    ]) {
      const host = document.createElement("div");
      document.body.appendChild(host);

      try {
        createRoot(host).render(jsx("input", props));
        errors.push("no error");
      } catch (error) {
        errors.push(error instanceof Error ? error.name : "unknown error");
      } finally {
        host.remove();
      }
    }

    return errors;
  });

  expect(errorNames).toEqual(["TypeError", "TypeError"]);
});
