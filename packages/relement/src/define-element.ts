import { HookRuntime } from "./hooks/runtime.js";
import { reconcileChildren } from "./core/renderer.js";
import type { VNodeChild } from "./core/vdom.js";
import type { ComponentRender } from "./types.js";
import { definedElementPropReceivers } from "./core/defined-element-props.js";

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
    #jsxProps: Readonly<Record<string, unknown>> = {};

    constructor() {
      super();
      this.#hooks = new HookRuntime(
        () => this.update(),
        () => this.isConnected,
      );
      definedElementPropReceivers.set(this, {
        observedAttributes: new Set(attributes),
        setProps: (props) => {
          this.#jsxProps = props;
          if (this.isConnected) this.update();
        },
      });
    }

    static get observedAttributes(): string[] {
      return attributes;
    }

    attributeChangedCallback(): void {
      this.update();
    }

    private readProps(): DefinedElementProps<TProps> {
      const props: Record<string, unknown> = {};

      for (const attribute of attributes) {
        props[attribute] = this.getAttribute(attribute);
      }

      Object.assign(props, this.#jsxProps);
      props.children = this.#childrenSlot;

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
