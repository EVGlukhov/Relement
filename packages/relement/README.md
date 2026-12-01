# Relement

Build UI with function components, JSX, and hooks. Function components render
directly into their parent DOM tree without adding host elements. Use
`defineElement` when you want to expose a component as a native Custom Element
with its own Shadow DOM.

## From component to Custom Element

Write a component with JSX and hooks, then pass it to `defineElement`:

```tsx
import { defineElement, useState } from "@jgluhov/relement";

defineElement("x-counter", () => {
  const [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount((current) => current + 1)}>
      Count: {count}
    </button>
  );
});
```

`defineElement` registers `<x-counter>` with the browser. Relement creates an
open Shadow DOM for each instance, renders the component there, and updates it
when its state changes. Use the element in regular HTML:

```html
<x-counter></x-counter>
```

For ordinary function components, returned elements remain in the parent tree.
For example, a component returning `<tr>` produces a real table row, not a
custom-element wrapper. The component model feels familiar to React developers,
while `defineElement` gives you a standards-based Web Component that works with
vanilla JavaScript and other UI frameworks.

## Install

```sh
npm install @jgluhov/relement
```

Relement supports TypeScript's automatic JSX runtime. Add these options to
`tsconfig.json` to use JSX:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@jgluhov/relement"
  }
}
```

```tsx
function Greeting({ name }: { name: string }) {
  return <p>Hello, {name}</p>;
}
```

The JSX runtime is imported automatically. You can also use the public
`createElement` API when writing without JSX.

## Documentation

- [Documentation site](https://evglukhov.github.io/Relement/)
- [Quick start](https://evglukhov.github.io/Relement/#quick-start)
- [API reference](https://evglukhov.github.io/Relement/#api)
- [GitHub repository](https://github.com/EVGlukhov/Relement)
