# Relement

A lightweight TypeScript UI framework built on native Custom Elements,
function components, and hooks.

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
