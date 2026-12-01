import { cp, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createLogger } from "vite";

const templateDirectory = fileURLToPath(
  new URL("../../templates/relement/", import.meta.url),
);
const logger = createLogger(undefined, { prefix: "relement" });

/** @param {string} projectName */
export async function createProject(projectName) {
  if (!projectName || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(projectName)) {
    throw new Error(
      "Provide a project name using lowercase letters, numbers and hyphens.",
    );
  }

  const destination = resolve(process.cwd(), projectName);
  await mkdir(destination);
  await cp(templateDirectory, destination, { recursive: true });

  const packagePath = resolve(destination, "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
  packageJson.name = projectName;

  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

  const readmePath = resolve(destination, "README.md");
  const readme = await readFile(readmePath, "utf8");
  await writeFile(
    readmePath,
    readme.replaceAll("__PROJECT_NAME__", projectName),
  );

  await rename(
    resolve(destination, "gitignore"),
    resolve(destination, ".gitignore"),
  );

  logger.info(`Created project "${projectName}".`);
}
