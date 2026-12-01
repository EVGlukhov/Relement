export interface DefinedElementPropReceiver {
  observedAttributes: ReadonlySet<string>;
  setProps(props: Readonly<Record<string, unknown>>): void;
}

export const definedElementPropReceivers = new WeakMap<
  HTMLElement,
  DefinedElementPropReceiver
>();
