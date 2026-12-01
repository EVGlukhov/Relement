# Future work

- [x] **Add native-first form actions**
  - Support function actions on `<form>` and a `useActionState`-style hook that
    exposes the action, pending state, and returned form state.
  - Read values from native `FormData`; keep standard form attributes and avoid
    requiring field registration, prop spreading, or manual submit handlers.
  - Make custom schemas optional: native forms and browser constraint validation
    work without one. Support live custom validation, multiple errors per field,
    form-level errors, and async checks on blur or with debounce.
  - Always validate submitted data on the server.
  - Add tests for successful and invalid submissions, async pending state,
    native validation behavior, live validation, and multiple errors per field.

- [x] **Support `children` in `defineElement`**
  - Pass a native default-slot placeholder as `children` to the render callback.
  - Keep light-DOM nodes in place so the browser handles slot projection and
    subsequent child changes; keep named slots explicit.
  - Add type, rendering, browser projection, and documentation coverage.

- [ ] **Migrate the Relement CLI to Vite**
  - Keep the existing `relement dev`, `relement build`, and `relement preview`
    commands and `relement.config.js` interface.
  - Record and test the current CLI behavior before replacing its build and
    server implementation: TSX/JSX, `public/`, `base`, `RELEMENT_` environment
    variables, production output, and preview.
  - Add Vite as a CLI runtime dependency without removing the current
    esbuild-based implementation; retain the old path until Vite behavior is
    verified.
  - Route the existing CLI commands through Vite while preserving project
    configuration and build output expectations.
  - Configure Vite's JSX runtime for Relement and preserve the `RELEMENT_`
    client environment prefix; use Vite for its built-in asset, public
    directory, base-path, dev-server, build, and preview behavior.
  - Implement Relement CSS Modules integration so module styles are registered
    with the runtime and applied inside component Shadow Roots.
  - Migrate the generated project template to Vite while retaining its current
    scripts, `public/` assets, favicon, and `.env.example`.
  - Start with reliable full-page reloads for source changes; treat
    state-preserving component HMR as a later improvement.
  - Add tests for dev serving/reload, production assets and CSS Modules,
    environment filtering, base paths, and preview behavior before removing the
    legacy implementation.
  - Consider extracting the Relement Vite integration into a separately
    consumable public Vite plugin after the CLI migration is stable.

- [ ] **Add a Relement devtools indicator**
  - After the Vite CLI migration is stable, inject a development-only button
    near the bottom of the page that opens a Relement menu.
  - Implement the overlay through the Relement Vite plugin and ensure it is
    excluded from production builds.
  - Define the menu contents, interactions, and accessibility behavior before
    implementation.

- [ ] **Pass arbitrary JSX props to `defineElement`**
  - Keep the public JSX syntax unchanged while preserving object and function
    values, including Map and Set, instead of coercing them to strings.
  - Deliver these values through an internal prop channel and re-render when
    incoming props change; keep native HTML attributes string-based.
  - [x] Test reference preservation, prop updates and removal, and that objects
    are not stringified into HTML attributes.
  - [ ] Test coexistence with observed string attributes.

- [ ] **Add prioritized and interruptible rendering**
  - [x] Process urgent updates before transition work; preserve queued state
    updates and let newer work supersede pending transition renders.
  - [x] Render against work-in-progress hook state, then commit state and DOM
    only after successful preparation.
  - [x] Split transition rendering into resumable work units that yield to the
    browser and check for urgent updates before continuing.
  - [x] Test priority ordering, state rebasing, urgent work between slices, and
    transactional behavior when rendering fails.
  - [ ] Add focused coverage that canceled transition work does not run effects.
  - [x] Build `useTransition` on the scheduler and document its guarantees and
    limitations.

- [ ] **Add a declarative `ViewTransition` component**
  - Integrate the browser View Transition API with the renderer's DOM commit;
    do not wrap only the state setter.
  - Start with an opt-in named boundary whose updates are animated when caused
    by `startTransition` or `useTransition`; urgent updates remain immediate.
  - Handle unsupported browsers, overlapping or interrupted transitions, and
    `prefers-reduced-motion`; add browser tests for commits and fallbacks.
  - Add an `Activity` boundary in a later phase to hide UI while preserving its
    DOM and state, pausing effects while hidden and resuming them when visible.
    Connect visibility changes inside a transition to ViewTransition enter/exit
    animations; defer background pre-rendering.
  - Use the transition system with Portal target changes to animate moving UI
    between caller-selected targets while preserving component state. Drag and
    drop interaction is a separate follow-up, not part of the core API.

- [ ] **Support same-page anchor navigation across Shadow DOM**
  - Allow ordinary links such as `<a href="#demo">` to find and scroll to an
    element rendered inside a nested, open Relement Shadow DOM.
  - Preserve native browser behavior for document-level targets, external
    links, modified clicks, downloads, and links with a non-default target.
  - Keep the URL fragment and browser back/forward navigation in sync.
  - Respect reduced-motion preferences and define deterministic behavior when
    matching IDs exist in more than one shadow tree.
  - Add tests for nested shadow targets, native-link fallbacks, and history
    navigation. Document that closed, unmanaged Shadow Roots are out of scope.

- [ ] **Prototype compiler-generated direct DOM updates**
  - Keep the existing JSX and hooks API while compiling supported static JSX
    structures into reusable DOM templates and direct bindings for dynamic text,
    attributes, properties, and event handlers.
  - Start with static elements and primitive dynamic values; leave dynamic
    children and lists on the existing renderer initially.
  - Add behavior-equivalence tests and benchmarks for mount and repeated
    updates. Adopt the compiled path only if it shows a meaningful improvement,
    and retain the existing renderer for unsupported patterns.
  - Start with generated JavaScript; WebAssembly is not part of this prototype.
