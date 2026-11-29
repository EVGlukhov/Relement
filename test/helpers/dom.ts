import type { Root } from "../../src/core/root.js";
import type { VNodeChild } from "../../src/core/vdom.js";

export function queryAllDeep<T extends Element>(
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

export function queryDeep<T extends Element>(
  root: ParentNode,
  selector: string,
): T | undefined {
  return queryAllDeep<T>(root, selector)[0];
}

export function createMount(createRoot: (host: HTMLElement) => Root) {
  return (node: VNodeChild) => {
    const host = document.createElement("div");
    document.body.appendChild(host);

    const root = createRoot(host);
    root.render(node);

    return { host, root };
  };
}
