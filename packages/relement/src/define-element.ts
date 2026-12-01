import { HookRuntime } from "./hooks/runtime.js";
import { reconcileChildren } from "./core/renderer.js";
import type { VNodeChild } from "./core/vdom.js";
import type { ComponentRender } from "./types.js";

type DefinedElementProps<TProps extends object> = Omit<TProps, "children"> & {
  children: VNodeChild;
};

export function defineElement<TProps extends object>(
  name: string,
  render: ComponentRender<DefinedElementProps<TProps>>,
  observedAttributes: readonly (Exclude<keyof TProps, "children"> &
    string)[] = [],
): void {
  const attributes = [...observedAttributes];

  class RelementElement extends HTMLElement {
    #hooks: HookRuntime;
    #shadowRoot = this.attachShadow({ mode: "open" });
    #styleElement = document.createElement("style");
    #childrenSlot = document.createElement("slot");

    constructor() {
      super();
      this.#hooks = new HookRuntime(
        () => this.update(),
        () => this.isConnected,
      );
    }

    static get observedAttributes(): string[] {
      return attributes;
    }

    attributeChangedCallback(): void {
      this.update();
    }

    private readProps(): DefinedElementProps<TProps> {
      const props: Record<string, unknown> = {
        children: this.#childrenSlot,
      };

      for (const attribute of attributes) {
        props[attribute] = this.getAttribute(attribute);
      }

      return props as DefinedElementProps<TProps>;
    }

    connectedCallback(): void {
      this.update();
    }

    disconnectedCallback(): void {
      this.#hooks.disconnect();
    }

    private update(): void {
      try {
        const view = this.#hooks.render(() => render(this.readProps()));
        reconcileChildren(this.#shadowRoot, [view], this.#styleElement);
        this.#hooks.commitStateUpdates();
        this.#hooks.commitEffects();
      } catch (error) {
        this.#hooks.abortStateUpdates();
        throw error;
      }
    }
  }

  customElements.define(name, RelementElement);
}
