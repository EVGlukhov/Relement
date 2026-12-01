#!/usr/bin/env node
import { createLogger } from "vite";
import { runCli } from "../scripts/cli/index.mjs";

const logger = createLogger(undefined, { prefix: "relement" });

try {
  await runCli(process.argv.slice(2));
} catch (error) {
  if (error instanceof Error) {
    logger.error("Command failed", { error });
  } else {
    logger.error(`Command failed: ${String(error)}`);
  }
  process.exitCode = 1;
}
