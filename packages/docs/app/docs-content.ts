export type DocTopic = {
  id: string;
  group: string;
  title: string;
  lead: string;
  example?: string;
  notes?: readonly string[];
};

export const topics: readonly DocTopic[] = [
  {
    id: "overview",
    group: "Start",
    title: "Build interfaces close to the platform.",
    lead: "Relement is a lightweight TypeScript UI framework with transparent function components, hooks, and native Custom Elements with Shadow DOM.",
    notes: [
      "Write function components in TSX with checked component props.",
      "Keep local state with useState, synchronize effects with useEffect, memoize pure calculations with useMemo, and store mutable values with useRef.",
      "Function components render directly into their parent DOM; use defineElement when you need a Custom Element and Shadow DOM boundary.",
    ],
  },
  {
    id: "quick-start",
    group: "Start",
    title: "Quick start",
    lead: "Create a starter project with the Relement CLI, install its dependencies, and start the development server.",
    example: String.raw`npx @jgluhov/relement-cli create my-app
cd my-app
npm install
npm run dev`,
    notes: [
      "To add Relement to an existing project, install it with npm install @jgluhov/relement.",
      "The scaffold includes TypeScript, the automatic JSX runtime, a starter component, and a Relement CLI config.",
    ],
  },
  {
    id: "typescript",
    group: "Start",
    title: "Configure TypeScript for TSX",
    lead: "Relement uses TypeScript's automatic JSX runtime. Configure the runtime once and use JSX without importing a factory in each TSX module.",
    example: String.raw`{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "@jgluhov/relement"
  }
}`,
    notes: [
      "The automatic runtime imports jsx/jsxs and Fragment from @jgluhov/relement/jsx-runtime.",
    ],
  },
  {
    id: "components",
    group: "Build interfaces",
    title: "Function components",
    lead: "A function component receives one props object and returns a renderable child such as JSX, a fragment, text, a DOM node, or null.",
    example: String.raw`type GreetingProps = {
  name: string;
};

function Greeting({ name }: GreetingProps) {
  return <p>Hello, {name}</p>;
}

function App() {
  return <Greeting name="Ada" />;
}`,
    notes: [
      "Function components do not create element hosts: their returned nodes render directly in the parent tree, including native table rows. Internal comment anchors preserve component ranges.",
      "State belongs to a component instance, so separate instances keep independent state.",
      "Use defineElement() when a component needs a native Custom Element and an open Shadow Root.",
    ],
  },
  {
    id: "props-children",
    group: "Build interfaces",
    title: "Props and children",
    lead: "Declare props with a TypeScript type or interface. JSX and createElement() calls check required props and value types.",
    example: String.raw`import type { VNodeChild } from "@jgluhov/relement";

type PanelProps = {
  title: string;
  children: VNodeChild;
};

function Panel({ title, children }: PanelProps) {
  return (
    <section>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  );
}

const panel = (
  <Panel title="Status">
    <strong>Ready</strong>
  </Panel>
);`,
    notes: [
      "Use children?: VNodeChild when children are optional.",
      "The special key attribute is accepted separately and is not passed as a component prop.",
    ],
  },
  {
    id: "rendering",
    group: "Build interfaces",
    title: "Rendering and fragments",
    lead: "createRoot(host).render(child) mounts a renderable child into an existing element. Arrays and fragments are flattened without wrapper elements.",
    example: String.raw`import { createRoot } from "@jgluhov/relement";

function Labels() {
  return (
    <>
      <span>First</span>
      <span>Second</span>
    </>
  );
}

createRoot(host).render(<Labels />);`,
    notes: [
      "The automatic JSX runtime handles fragments without importing Fragment.",
    ],
  },
  {
    id: "create-element",
    group: "Build interfaces",
    title: "Create elements without JSX",
    lead: "createElement(type, props, ...children) constructs a typed VNode directly. Use it when building a tree programmatically or writing without JSX.",
    example: String.raw`import { createElement } from "@jgluhov/relement";

type BadgeProps = {
  label: string;
};

function Badge({ label }: BadgeProps) {
  return createElement("span", { className: "badge" }, label);
}

const readyBadge = createElement(Badge, { label: "Ready" });`,
    notes: [
      "Props for function components are type-checked, including required properties.",
      "For ordinary TSX, prefer JSX. The automatic JSX runtime does not call createElement.",
    ],
  },
  {
    id: "state",
    group: "Build interfaces",
    title: "State with useState",
    lead: "useState(initialValue) returns the current value and a setter. Pass a value or an updater function based on the previous state.",
    example: String.raw`import { useState } from "@jgluhov/relement";

function Counter() {
  const [count, setCount] = useState(0);

  return (
    <button onClick={() => setCount((previous) => previous + 1)}>
      Count: {count}
    </button>
  );
}`,
    notes: [
      "Calling the setter with a value equal to the current value according to Object.is does not request another render.",
    ],
  },
  {
    id: "transitions",
    group: "Build interfaces",
    title: "Non-urgent updates",
    lead: "Use transitions for updates that may render in the background while keeping urgent interactions, such as typing, responsive.",
    example: String.raw`import { useState, useTransition } from "@jgluhov/relement";

function Search({ items }: { items: readonly string[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [isPending, startTransition] = useTransition();
  const results = items.filter((item) =>
    item.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <>
      <input
        value={query}
        onInput={(event: Event) => {
          const nextQuery = (event.currentTarget as HTMLInputElement).value;
          setQuery(nextQuery);
          startTransition(() => setFilter(nextQuery));
        }}
      />
      {isPending && <p>Updating results...</p>}
      <ul>{results.map((item) => <li key={item}>{item}</li>)}</ul>
    </>
  );
}`,
    notes: [
      "useTransition() returns [isPending, startTransition]. The pending flag stays true until all updates in the transition commit.",
      "startTransition(callback) is also exported from the package root when a pending flag is not needed.",
      "The callback runs synchronously. Updates scheduled after an await are not part of that transition; wrap those updates in another transition.",
    ],
  },
  {
    id: "suspense",
    group: "Build interfaces",
    title: "Async resources with Suspense",
    lead: "Read a stable PromiseLike with use(resource). Suspense shows its fallback while the promise is pending and retries the component after it settles.",
    example: String.raw`import { Suspense, use } from "@jgluhov/relement";

type Profile = {
  name: string;
};

const profilePromise: Promise<Profile> = fetch("/api/profile").then(
  async (response) => {
    if (!response.ok) {
      throw new Error("Could not load the profile.");
    }

    return (await response.json()) as Profile;
  },
);

function ProfileName() {
  const profile = use(profilePromise);
  return <h2>{profile.name}</h2>;
}

function ProfilePanel() {
  return (
    <Suspense fallback={<p>Loading profile...</p>}>
      <ProfileName />
    </Suspense>
  );
}`,
    notes: [
      "Create or retain the promise outside the rendering component. Reusing the same promise lets Relement keep its pending or fulfilled result.",
      "A rejected promise is thrown during the retry. Put an ErrorBoundary above Suspense to show an error fallback.",
    ],
  },
  {
    id: "error-boundaries",
    group: "Build interfaces",
    title: "Recover from rendering errors",
    lead: "Wrap a subtree in ErrorBoundary to render a fallback when a descendant throws while rendering.",
    example: String.raw`import { ErrorBoundary } from "@jgluhov/relement";

function AccountPanel() {
  throw new Error("Account data is unavailable.");
}

function AccountPage() {
  return (
    <ErrorBoundary
      fallback={(error) => (
        <p role="alert">
          {error instanceof Error ? error.message : "Something went wrong."}
        </p>
      )}
    >
      <AccountPanel />
    </ErrorBoundary>
  );
}`,
    notes: [
      "The fallback receives the thrown value as unknown; narrow it before reading error-specific properties.",
      "ErrorBoundary handles descendant rendering errors. Handle errors from event handlers and other asynchronous work in those paths.",
    ],
  },
  {
    id: "portals",
    group: "Build interfaces",
    title: "Render with a portal",
    lead: "Portal renders children into a separate HTMLElement or ShadowRoot while preserving the component tree that created them.",
    example: String.raw`import {
  createRoot,
  Portal,
  type PortalTarget,
} from "@jgluhov/relement";

function Dialog({ target }: { target: PortalTarget }) {
  return (
    <Portal target={target}>
      <section role="dialog" aria-modal="true">
        <h2>Settings</h2>
        <p>Dialog content</p>
      </section>
    </Portal>
  );
}

const host = document.querySelector<HTMLElement>("#app");
const overlay = document.querySelector<HTMLElement>("#overlay");
if (host && overlay) {
  createRoot(host).render(<Dialog target={overlay} />);
}`,
    notes: [
      "The target must be an HTMLElement or ShadowRoot that is already available.",
      "Portal content is removed from the target when the component unmounts or changes its target.",
    ],
  },
  {
    id: "effects",
    group: "Build interfaces",
    title: "Effects with useEffect",
    lead: "useEffect is deferred until the browser has had an opportunity to paint. Return a cleanup function to release resources before an effect runs again or when its component disconnects.",
    example: String.raw`useEffect(() => {
  const timer = window.setInterval(() => {
    setSeconds((value) => value + 1);
  }, 1000);

  return () => window.clearInterval(timer);
}, []);`,
    notes: [
      "An empty dependency list runs the effect once per connection.",
      "A dependency list reruns the effect when a dependency changes according to Object.is.",
      "Omitting the dependency list runs the effect after every render.",
      "useLayoutEffect runs synchronously after the DOM is updated and before paint. Use it for layout measurement or adjustment; it runs before useEffect.",
    ],
  },
  {
    id: "memoization",
    group: "Build interfaces",
    title: "Memoized calculations with useMemo",
    lead: "useMemo caches the result of a pure calculation until one of its required dependencies changes according to Object.is.",
    example: String.raw`import { useMemo } from "@jgluhov/relement";

type Item = {
  id: string;
  title: string;
};

function SearchResults({ items, query }: {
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
}`,
    notes: [
      "The dependencies array is required and compared item-by-item using Object.is.",
      "The factory runs during rendering, so keep it pure and do not use it for side effects.",
      "useMemo skips recalculating the value when dependencies are unchanged; it does not skip rendering the component.",
    ],
  },
  {
    id: "memo-components",
    group: "Build interfaces",
    title: "Skipping component renders with memo",
    lead: "memo(Component, arePropsEqual?) skips a parent-driven render when the component props are equal.",
    example: String.raw`import { memo } from "@jgluhov/relement";

type ProfileProps = {
  name: string;
  online: boolean;
};

const Profile = memo(({ name, online }: ProfileProps) => (
  <p>{name}: {online ? "online" : "offline"}</p>
));

// Return true when the new props can reuse the previous render.
const MemoizedProfile = memo(
  Profile,
  (previous, next) =>
    previous.name === next.name &&
    previous.online === next.online,
);`,
    notes: [
      "By default, memo compares each own prop using Object.is.",
      "The optional comparator returns true when the component render can be skipped.",
      "memo skips parent-driven renders; updates from the component's own state still render.",
      "Use memo when avoiding a render is useful. It is an optimization, not a requirement for correctness.",
    ],
  },
  {
    id: "refs",
    group: "Build interfaces",
    title: "Mutable values with useRef",
    lead: "useRef(initialValue) returns the same { current } object for the lifetime of a component instance. Changing current does not request a render.",
    example: String.raw`function ClickCounter() {
  const clicks = useRef(0);
  const [visibleCount, setVisibleCount] = useState(0);

  return (
    <button
      onClick={() => {
        clicks.current += 1;
        setVisibleCount(clicks.current);
      }}
    >
      Clicks: {visibleCount}
    </button>
  );
}`,
    notes: [
      "useRef is a mutable value container; it is not automatically attached to DOM elements.",
    ],
  },
  {
    id: "keys",
    group: "Build interfaces",
    title: "Keys and reconciliation",
    lead: "Relement reuses compatible sibling nodes by position. Add stable keys to dynamic lists so component instances keep their state when siblings move.",
    example: String.raw`{items.map((item) => (
  <TodoItem key={item.id} item={item} />
))}`,
    notes: [
      "Duplicate keys among siblings throw an error.",
      "Keys identify a sibling within its parent and are not passed as component props.",
    ],
  },
  {
    id: "dom-props",
    group: "Browser platform",
    title: "DOM props and events",
    lead: "Intrinsic elements support className, object-valued style props, event-handler props, and DOM properties such as value and checked.",
    example: String.raw`<input
  value={query}
  checked={enabled}
  onInput={(event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    setQuery(input.value);
  }}
/>

<button
  className="save-button"
  style={{ backgroundColor: "teal", color: "white" }}
  onClick={save}
>
  Save
</button>`,
    notes: [
      "Style values must be strings. Invalid style objects or non-string style values throw a TypeError.",
      "Changing a DOM event handler removes the previous listener before adding the new one.",
    ],
  },
  {
    id: "native-first-forms",
    group: "Browser platform",
    title: "Native-first forms",
    lead: "Use native form controls, browser constraint validation, and FormData. Relement adds function-valued form actions and an optional async action-state and validation hook.",
    example: String.raw`import { useActionState } from "@jgluhov/relement";

function SignupForm() {
  const [message, action, isPending, errors, validation] = useActionState(
    async (_previousMessage, formData) => {
      const email = formData.get("email");
      return "Saved " + String(email ?? "");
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
}`,
    notes: [
      "A function passed to form action receives the form's native FormData. The browser runs constraint validation, such as required and type=email, before dispatching submit.",
      "useActionState(action, initialState, validator?) returns [state, formAction, isPending, errors, validationHandlers]. The action receives (previousState, formData) and may return a value or a promise.",
      "The optional validator receives FormData and returns { fields: Record<string, string[]>, form: string[] }, synchronously or asynchronously. Any non-empty error list prevents the action from running.",
      "validationHandlers.onInput, onChange, and onBlur each validate the current form data. validationHandlers.isValidating reports whether that validation is pending.",
      "Use value and checked for controlled controls; use defaultValue and defaultChecked for native initial and reset values. A single select takes a scalar value; a multiple select takes an array.",
      "A non-empty value or defaultValue on input type=file throws a TypeError. Client-side validation is for user experience and does not replace server-side validation.",
    ],
  },
  {
    id: "shadow-dom",
    group: "Browser platform",
    title: "Shadow DOM boundaries",
    lead: "Function components render directly into their parent DOM. Use defineElement() to create a native Custom Element with an open Shadow Root when you need an explicit boundary.",
    example: String.raw`const app = document.querySelector("r-app");
const heading = app?.shadowRoot?.querySelector("h1");`,
    notes: [
      "The element passed to createRoot is the mount point. Nested function components do not create hosts or Shadow Roots of their own.",
      "CSS Modules used by transparent components are injected into the document style root; styles rendered inside defineElement() are injected into that element's Shadow Root.",
    ],
  },
  {
    id: "css-modules",
    group: "Browser platform",
    title: "CSS Modules",
    lead: "Import a .module.css file and use its class map with className. The Relement CLI transforms CSS Modules, generates scoped class names, and registers styles in the current DOM style scope.",
    example: String.raw`import styles from "./counter.module.css";

function Counter() {
  return <button className={styles.button}>Count</button>;
}`,
    notes: [
      "The CLI handles CSS Modules during both relement dev and relement build.",
      "Styles used by transparent function components are injected into the document; styles rendered inside defineElement() are injected into its Shadow Root.",
      "If you use another bundler, configure it to transform .module.css files and register their styles with Relement.",
    ],
  },
  {
    id: "global-styles",
    group: "Browser platform",
    title: "Register global styles",
    lead: "Register CSS that should be available in the document and in component Shadow Roots.",
    example: String.raw`import { registerGlobalStyles } from "@jgluhov/relement";

registerGlobalStyles(
  "app/base.css",
  "button { font-family: system-ui, sans-serif; }",
);`,
    notes: [
      "Each registration needs a non-empty ID. Registering the same ID again replaces its CSS.",
      "Use CSS Modules for styles scoped to a component; use global styles for shared rules.",
    ],
  },
  {
    id: "custom-elements",
    group: "Browser platform",
    title: "Native Custom Elements",
    lead: "Use defineElement when a public HTML tag is useful. Observed attributes arrive as strings or null; other JSX props preserve their JavaScript values, and children are projected through the native default slot.",
    example: String.raw`import { defineElement } from "@jgluhov/relement";

const options = new Map([["theme", "dark"]]);

defineElement<{ name: string | null; options: Map<string, string> }>(
  "x-greeting",
  ({ name, options, children }) => (
    <article>
      <h2>Hello, {name ?? "there"}</h2>
      <p>Theme: {options.get("theme")}</p>
      <div>{children}</div>
    </article>
  ),
  ["name"],
);

<x-greeting name="Ada" options={options}>
  <strong>Welcome to Relement</strong>
</x-greeting>`,
    notes: [
      "The registered element uses an open Shadow Root and supports Relement hooks inside its render callback.",
      "Observed attributes remain native string attributes. Other JSX props, such as options={options}, are passed through an internal channel without serialization; literal HTML attributes are always strings.",
      "children is a native <slot> placeholder; the browser keeps light-DOM children in place and updates their distribution automatically. Use named <slot> elements explicitly when needed.",
    ],
  },
  {
    id: "cli",
    group: "Tooling",
    title: "CLI commands",
    lead: "The relement executable scaffolds projects and uses Vite for development, production builds, and preview.",
    example: String.raw`relement --help
relement create my-app
cd my-app
npm install
npm run dev
npm run build
npm run preview`,
    notes: [
      "create <project-name> accepts lowercase letters, numbers, and hyphens.",
      "dev starts Vite's development server with hot module replacement.",
      "build writes optimized assets and index.html to dist/.",
      "preview requires a production build and starts Vite's preview server, which has no HMR.",
      "The generated project provides npm run dev, npm run build, and npm run preview scripts.",
    ],
  },
  {
    id: "cli-config",
    group: "Tooling",
    title: "Configure Vite",
    lead: "The CLI loads vite.config.js from the current project directory. Configure the project with standard Vite options and the Relement plugin.",
    example: String.raw`import { defineConfig } from "vite";
import { relementVitePlugin } from "@jgluhov/relement-vite";

export default defineConfig({
  plugins: [relementVitePlugin()],
  base: "/",
  server: { port: 3000 },
});`,
    notes: [
      "Use Vite's standard configuration options, including root, base, server, build, and preview.",
      "The Relement plugin configures JSX, the RELEMENT_ environment prefix, and CSS Modules for document and Shadow DOM style scopes.",
      "Vite's default development and preview ports are 5173 and 4173; Vite selects another port if one is occupied unless strictPort is enabled.",
    ],
  },
  {
    id: "api",
    group: "Reference",
    title: "Public API",
    lead: "The package root is the supported application API. The jsx-runtime subpath is used by the automatic JSX transform; internal/css-modules is reserved for Relement tooling.",
    notes: [
      "createRoot(host) — mount and render a child.",
      "defineElement(name, render, attributes?) — register a native Custom Element.",
      "createElement(type, props, ...children) — create a typed JSX-compatible VNode.",
      "Fragment — group children without a DOM wrapper.",
      "registerGlobalStyles(id, cssText) — register styles for the document and component Shadow Roots.",
      "Suspense({ fallback, children }) — render a fallback while a child suspends.",
      "ErrorBoundary({ fallback, children }) — render a fallback for errors thrown by descendants.",
      "Portal({ target, children }) — render children into another DOM target.",
      "use(resource) — read a supported asynchronous resource during render.",
      "useState(initialValue) — store state per component instance.",
      "useEffect(effect, dependencies?) — run deferred effects and optional cleanup.",
      "useLayoutEffect(effect, dependencies?) — run synchronously after DOM updates and before paint.",
      "useMemo(factory, dependencies) — cache a pure calculation while its dependencies remain equal.",
      "memo(Component, arePropsEqual?) — skip parent-driven renders when props are equal.",
      "useRef(initialValue) — keep a stable mutable value.",
      "useTransition() — return [isPending, startTransition] for non-urgent state updates.",
      "startTransition(callback) — mark state updates in the synchronous callback as non-urgent.",
      "useActionState(action, initialState, validator?) — manage form action state, pending status, validation errors, and live validation handlers.",
      "Root, VNodeChild, RefObject, StateSetter, StateUpdate, Effect, and EffectCleanup — public rendering and hook types.",
      "MemoPropsComparator<Props> — type for the optional memo props comparator.",
      "SuspenseProps, ErrorBoundaryProps, PortalProps, and PortalTarget — types for built-in rendering components.",
      "FormAction, FormActionFn, FormValidator, FormValidationErrors, and FormValidationHandlers — types for native-first form actions and validation.",
      "useTransition pending state clears after all tracked updates commit. Updates scheduled after an await are not part of the synchronous transition callback.",
    ],
  },
  {
    id: "scope",
    group: "Reference",
    title: "1.0 support policy",
    lead: "Relement 1.0 targets modern browser engines and TypeScript 7.x projects. Its CLI and build tooling require Node.js 22 or later.",
    notes: [
      "The browser runtime targets the latest stable Chromium, Firefox, and WebKit engines. Playwright CI verifies all three.",
      "The browser runtime does not require Node.js.",
      "Relement 1.0 focuses on native Custom Elements, Shadow DOM, function components, hooks, forms, transitions, and memoization. Context, reducers, routing, server-side rendering, and automatic DOM refs are outside the 1.0 scope.",
    ],
  },
];

export const groups = [
  "Start",
  "Build interfaces",
  "Browser platform",
  "Tooling",
  "Reference",
] as const;
