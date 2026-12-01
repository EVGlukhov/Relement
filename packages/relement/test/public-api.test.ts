import assert from "node:assert/strict";
import test from "node:test";
import * as Relement from "../src/index.js";

const expectedRuntimeExports = [
  "ErrorBoundary",
  "Fragment",
  "Portal",
  "Suspense",
  "createElement",
  "createRoot",
  "defineElement",
  "registerGlobalStyles",
  "startTransition",
  "use",
  "useActionState",
  "useEffect",
  "useLayoutEffect",
  "useMemo",
  "useRef",
  "useState",
  "useTransition",
  "memo",
];

test("exports the supported runtime API from the package entry point", () => {
  assert.deepEqual(
    new Set(Object.keys(Relement)),
    new Set(expectedRuntimeExports),
  );
});
