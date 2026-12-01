import { runBuild } from "./build.mjs";
import { runDev } from "./dev.mjs";
import { createProject } from "./create.mjs";
import { runPreview } from "./preview.mjs";
import { printHelp } from "./help.mjs";

/** @param {string[]} commandArgs */
export async function runCli(commandArgs) {
  const [command, ...args] = commandArgs;

  switch (command) {
    case undefined:
    case "--help":
    case "-h":
      printHelp();
      return;

    case "create":
      if (args.length !== 1) {
        throw new Error("Usage: relement create <project-name>");
      }
      await createProject(args[0]);
      return;

    case "dev": {
      if (args.length > 0) {
        throw new Error("Usage: relement dev");
      }
      await runDev(process.cwd());
      return;
    }

    case "build": {
      if (args.length > 0) {
        throw new Error("Usage: relement build");
      }
      await runBuild(process.cwd());
      return;
    }

    case "preview": {
      if (args.length > 0) {
        throw new Error("Usage: relement preview");
      }
      await runPreview(process.cwd());
      return;
    }

    default:
      throw new Error(`Unknown command: ${command}`);
  }
}
