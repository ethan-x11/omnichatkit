import { execSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

function runCommand(command, cwd, capture = false) {
  const env = { ...process.env };
  if (command.startsWith("npm ")) {
    // pnpm injects settings that npm does not recognize.
    delete env.npm_config_npm_globalconfig;
    delete env.npm_config_verify_deps_before_run;
    delete env.npm_config__jsr_registry;
  }
  return execSync(command, {
    cwd,
    env,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    timeout: 180_000,
  });
}

function manifest(dir) {
  return JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
}

export function linkPreview(root, run = runCommand) {
  const project = realpathSync(root);
  const preview = join(project, "temp/preview-project/frontend-modules-test");
  const store = join(preview, ".yalc");
  const local = join(store, "omnichatkit");
  const modules = join(preview, "node_modules");
  const installed = join(modules, "omnichatkit");
  // yalc synchronizes files in place. Never follow a redirected preview into the legacy tree.
  for (const dir of [preview, store, local, modules]) {
    if (existsSync(dir) && realpathSync(dir) !== dir) throw new Error(`Refusing redirected path: ${dir}`);
  }
  const pkg = manifest(project);
  const app = manifest(preview);
  if (pkg.name !== "omnichatkit" || typeof pkg.version !== "string" ||
      !/^\d+\.\d+\.\d+(?:-[\da-z.-]+)?(?:\+[\da-z.-]+)?$/i.test(pkg.version)) {
    throw new Error("Expected an omnichatkit package with a valid release version");
  }
  if (app.name !== "omnichatkit-preview" || app.dependencies?.omnichatkit !== "file:.yalc/omnichatkit") {
    throw new Error("Expected the Next.js preview with a file:.yalc/omnichatkit dependency");
  }

  run("pnpm run build", project);
  const [pack] = JSON.parse(run("npm pack --dry-run --ignore-scripts --json", project, true));
  if (!pack.files.some(file => file.path.startsWith("dist/"))) throw new Error("No dist files in npm package");
  run("yalc publish --no-scripts", project);
  // Pure add handles first use and refreshes, even when another version is in the store.
  run(`yalc add omnichatkit@${pkg.version} --pure --no-scripts`, preview);

  const copy = manifest(local);
  for (const key of ["name", "version", "exports", "dependencies", "peerDependencies", "peerDependenciesMeta"]) {
    if (!isDeepStrictEqual(copy[key], pkg[key])) throw new Error(`Stale yalc manifest field: ${key}`);
  }
  for (const { path } of pack.files) {
    // yalc adds its own signature to package.json.
    if (path !== "package.json" && !readFileSync(join(project, path)).equals(readFileSync(join(local, path)))) {
      throw new Error(`Stale yalc file: ${path}`);
    }
  }
  if (!existsSync(installed)) {
    run("npm install --no-save --ignore-scripts --no-install-links --no-audit --no-fund", preview);
  }
  if (realpathSync(installed) !== local) throw new Error(`Expected ${installed} to link to ${local}`);
  run("npm run verify:rsc", preview);
  console.log(`Linked omnichatkit@${pkg.version} into ${preview} (${pack.files.length} package files verified).`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  linkPreview(fileURLToPath(new URL("../", import.meta.url)));
}
