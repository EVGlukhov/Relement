import { test } from "node:test";
import { verifyViteBuild, verifyScaffold } from "./pack-consumer/build-checks.mjs";
import { createPackConsumerFixture } from "./pack-consumer/fixture.mjs";
import {
  verifyDevServer,
  verifyPreview,
} from "./pack-consumer/server-checks.mjs";
import { verifyRuntimeAndTypes } from "./pack-consumer/runtime-checks.mjs";

test("packed package consumer workflow", async (t) => {
  const fixture = createPackConsumerFixture();

  try {
    await t.test("packs packages and scaffolds an app", () => {
      verifyScaffold(fixture);
    });
    await t.test("builds with Vite and preserves env and CSS Modules", () => {
      verifyViteBuild(fixture);
    });
    await t.test("serves the production build with preview", async () => {
      await verifyPreview(fixture);
    });
    await t.test("serves the app in dev", async () => {
      await verifyDevServer(fixture);
    });
    await t.test("supports runtime and TypeScript consumers", () => {
      verifyRuntimeAndTypes(fixture);
    });
  } finally {
    fixture.cleanup();
  }
});
