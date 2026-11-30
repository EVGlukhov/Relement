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

- [ ] **Add prioritized and interruptible rendering**
  - Start with a priority queue that processes urgent updates first and can
    discard obsolete pending render attempts; preserve queued state updates and
    do not interrupt a render already in progress in this phase.
  - Queue state updates and render them against work-in-progress hook state
    without mutating the currently committed state.
  - Separate rendering from DOM commit so incomplete or canceled work can be
    discarded and only a completed render is committed.
  - Split rendering into resumable work units that yield to the browser and
    check for newer urgent updates before continuing.
  - Add tests for priority ordering, superseded and canceled work, state
    rebasing, and ensuring canceled renders do not mutate the DOM or run effects.
  - Build `useTransition` on top of the scheduler and document its guarantees
    and limitations.

- [ ] **Add a declarative `ViewTransition` component**
  - Start with enter and exit animations for conditionally rendered content.
  - Expand to use the browser View Transition API for updates and shared-element
    transitions.
  - Respect `prefers-reduced-motion`, handle unsupported browsers, and clean up
    correctly if a transition is interrupted or its parent is disconnected.
  - Add tests for enter, exit, updates, interrupted transitions, and reduced
    motion.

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
