# @jgluhov/relement-vite

Vite plugin for Relement projects. It configures Relement's automatic JSX
runtime, exposes `RELEMENT_` environment variables, and registers CSS Modules
for use inside Shadow DOM.

```js
import { defineConfig } from "vite";
import { relementVitePlugin } from "@jgluhov/relement-vite";

export default defineConfig({
  plugins: [relementVitePlugin()],
});
```

The project must also depend on `@jgluhov/relement` and Vite.
