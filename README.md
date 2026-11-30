# Relement

A lightweight TypeScript UI framework built on native Custom Elements, function
components, and hooks.

[Documentation](https://evglukhov.github.io/Relement/) ·
[Quick start](https://evglukhov.github.io/Relement/#quick-start) ·
[API reference](https://evglukhov.github.io/Relement/#api) ·
[GitHub](https://github.com/EVGlukhov/Relement)

## Learn Relement

- [Quick start](https://evglukhov.github.io/Relement/#quick-start)
- [TypeScript and automatic JSX](https://evglukhov.github.io/Relement/#typescript)
- [Function components](https://evglukhov.github.io/Relement/#components)
- [Props and children](https://evglukhov.github.io/Relement/#props-children)
- [Rendering and fragments](https://evglukhov.github.io/Relement/#rendering)
- [Create elements without JSX](https://evglukhov.github.io/Relement/#create-element)
- [State, effects, and refs](https://evglukhov.github.io/Relement/#state)
- [Non-urgent updates](https://evglukhov.github.io/Relement/#transitions)
- [Async resources with Suspense](https://evglukhov.github.io/Relement/#suspense)
- [Error boundaries](https://evglukhov.github.io/Relement/#error-boundaries)
- [Portals](https://evglukhov.github.io/Relement/#portals)
- [Effects](https://evglukhov.github.io/Relement/#effects)
- [Memoized calculations](https://evglukhov.github.io/Relement/#memoization)
- [Native-first forms](https://evglukhov.github.io/Relement/#native-first-forms)
- [Keys and reconciliation](https://evglukhov.github.io/Relement/#keys)
- [Custom Elements and Shadow DOM](https://evglukhov.github.io/Relement/#custom-elements)
- [CSS Modules](https://evglukhov.github.io/Relement/#css-modules)
- [Global styles](https://evglukhov.github.io/Relement/#global-styles)
- [Public API](https://evglukhov.github.io/Relement/#api)

## TypeScript and JSX

Relement supports TypeScript's automatic JSX runtime:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@jgluhov/relement"
  }
}
```

```tsx
type GreetingProps = {
  name: string;
};

function Greeting({ name }: GreetingProps) {
  return <p>Hello, {name}</p>;
}
```

The JSX runtime is imported automatically; components do not need a runtime
factory import.

## Effects

`useLayoutEffect` runs synchronously after the DOM is updated and before paint.
Use it for layout measurements or adjustments that must happen before the user
sees the frame. `useEffect` is deferred until the browser has had an opportunity
to paint. Both hooks support dependency lists and cleanup functions.

## Memoized calculations

`useMemo` caches a pure calculation while its required dependencies remain
equal according to `Object.is`:

```tsx
import { useMemo } from "@jgluhov/relement";

type Item = {
  id: string;
  title: string;
};

function SearchResults({
  items,
  query,
}: {
  items: readonly Item[];
  query: string;
}) {
  const visibleItems = useMemo(
    () => items.filter((item) => item.title.includes(query)),
    [items, query],
  );

  return (
    <ul>
      {visibleItems.map((item) => (
        <li key={item.id}>{item.title}</li>
      ))}
    </ul>
  );
}
```

The factory runs during rendering, so keep it pure. `useMemo` avoids repeating
the calculation; it does not skip rendering the component.

## Native-first forms

Form controls use native browser properties:

- `value` and `checked` control an input; `defaultValue` and `defaultChecked`
  set its initial and reset values.
- A single `<select>` takes a scalar `value` or `defaultValue`. A
  `<select multiple>` takes an array.
- A non-empty `value` or `defaultValue` on `<input type="file">` throws a
  `TypeError`. Let the user choose files through the browser instead.

A function passed to `<form action>` receives the form's native `FormData`.
The browser runs constraint validation (for example, `required` and `type`)
before dispatching the submit event. `useActionState` manages async action
state and can run an optional custom validator:

```tsx
import { useActionState } from "@jgluhov/relement";

function SignupForm() {
  const [message, action, isPending, errors, validation] = useActionState(
    async (_previousMessage, formData) => {
      const email = formData.get("email");
      return `Saved ${String(email ?? "")}`;
    },
    "",
    (formData) => {
      const email = formData.get("email");
      const fields: Record<string, string[]> = {};

      if (typeof email !== "string" || !email.includes("@")) {
        fields.email = ["Enter a valid email address."];
      }

      return { fields, form: [] };
    },
  );

  return (
    <form action={action}>
      <label>
        Email
        <input
          name="email"
          type="email"
          required
          onInput={validation.onInput}
          onBlur={validation.onBlur}
        />
      </label>
      <p>{errors.fields.email?.join(" ")}</p>
      <p>{errors.form.join(" ")}</p>
      {validation.isValidating && <p>Checking...</p>}
      <button disabled={isPending}>Submit</button>
      <output>{message}</output>
    </form>
  );
}
```

`useActionState` returns `[state, action, isPending, errors, validationHandlers]`.
The action receives `(previousState, formData)` and may return a value or a
promise. A validator may be synchronous or asynchronous and returns
`{ fields: Record<string, string[]>, form: string[] }`. Non-empty errors prevent
the action from running. The supplied `onInput`, `onChange`, and `onBlur`
handlers validate the form's current `FormData`; render errors where needed.
Custom client-side validation does not replace server-side validation.

## Create a project

```sh
npx @jgluhov/relement-cli create my-app
cd my-app
npm install
npm run dev
```

Build and preview a production version with:

```sh
npm run build
npm run preview
```

## Workspace packages

- `packages/relement` contains the public runtime package.
- `packages/cli` contains the project generator and build tooling.
- `packages/docs` contains the documentation site.

## Support policy for 1.0

- The browser runtime targets the latest stable Chromium, Firefox, and WebKit
  engines. Playwright CI verifies all three.
- Node.js 22 or later is required for the CLI and build tooling. The browser
  runtime does not require Node.js.
- TypeScript 7.x is supported for TypeScript and JSX projects.
- Relement 1.0 focuses on native Custom Elements, Shadow DOM, function
  components, hooks, forms, and transitions. Context, reducers, routing,
  server-side rendering, component memoization, and automatic DOM refs are
  outside the 1.0 scope.

## Contributing

See [the release process](docs/RELEASING.md) for versioning and npm publishing.

```sh
git clone https://github.com/EVGlukhov/Relement.git
cd Relement
npm ci
npm run lint
npm run typecheck
npm test
npm run test:browser
npm run build:docs
```

Run `npm run dev` to serve the documentation locally. The server uses port 3000
by default and tries the next available port if needed.
