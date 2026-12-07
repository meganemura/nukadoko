// Builds a project from projects/<name> for the engine this system targets,
// and runs that engine's `nuka` in it. The engine is the system's
// NUKA_ENGINE: "typescript" or "ruby".
import { cpSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCommand } from "nukadoko";

const here = path.dirname(fileURLToPath(import.meta.url));
const engineRoot = path.resolve(here, "../../..");
const root = path.resolve(engineRoot, "../..");

export function engine(): "typescript" | "ruby" {
  const name = process.env.NUKA_ENGINE;
  if (name !== "typescript" && name !== "ruby") throw new Error(`NUKA_ENGINE is ${JSON.stringify(name)}, not typescript or ruby`);
  return name;
}

// Copies projects/<name>/beside/<checkout> into dir: code of the project's
// that sits outside its repository, the way a team keeps another
// service's clone next to its own.
export function buildBeside(name: string, checkout: string, dir: string): void {
  const source = path.join(engineRoot, "projects", name, "beside", checkout);
  if (!existsSync(source)) throw new Error(`no checkout ${checkout} beside project ${name} under conformance/engine/projects`);
  cpSync(source, dir, { recursive: true });
}

// Copies the project's features and the steps written for this engine into dir.
export function buildProject(name: string, dir: string): void {
  const source = path.join(engineRoot, "projects", name);
  if (!existsSync(source)) throw new Error(`no project ${name} under conformance/engine/projects`);
  // A project for nuka init has no features, no steps, and no config file.
  const bare = existsSync(path.join(source, "bare"));
  if (existsSync(path.join(source, "features"))) cpSync(path.join(source, "features"), path.join(dir, "features"), { recursive: true });
  const lang = engine() === "typescript" ? "ts" : "rb";
  if (existsSync(path.join(source, `steps-${lang}`))) cpSync(path.join(source, `steps-${lang}`), path.join(dir, "features", "steps"), { recursive: true });
  const files = path.join(source, "files");
  if (existsSync(files)) cpSync(files, dir, { recursive: true });
  const program = path.join(source, "program.json");
  if (engine() === "typescript") {
    writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }\n');
    mkdirSync(path.join(dir, "node_modules"));
    symlinkSync(path.join(root, "typescript"), path.join(dir, "node_modules", "nukadoko"), "dir");
    // A project that declares fixtures brings its own config file, one per
    // engine, and a program goes into the config as its program function.
    const own = path.join(source, "config.ts");
    const config = existsSync(own) ? readFileSync(own, "utf8") : 'import { defineConfig } from "nukadoko";\n\nexport default defineConfig({});\n';
    const withProgram = existsSync(program) ? config.replace("defineConfig({", `defineConfig({\n  program: () => (${readFileSync(program, "utf8").trim()}),\n`) : config;
    if (!bare || existsSync(own)) writeFileSync(path.join(dir, "nukadoko.config.ts"), withProgram);
  } else {
    const own = path.join(source, "config.rb");
    const config = existsSync(own) ? readFileSync(own, "utf8") : "";
    // The program is the JSON itself, read with its keys as symbols.
    const programLine = existsSync(program)
      ? `require "json"\nNukadoko.config(program: -> { JSON.parse(${JSON.stringify(readFileSync(program, "utf8"))}, symbolize_names: true) })\n`
      : "";
    if (config !== "" || programLine !== "") writeFileSync(path.join(dir, "nukadoko.config.rb"), config + programLine);
  }
}

export type Ran = { exitCode: number | null; stdout: string; stderr: string };

// The engine's own CLI, as a user of that engine runs it. `timeout` (ms)
// ends one that would otherwise wait for good, such as a walk whose
// scenario failed before it answered every pause. `env` sets variables
// over this process's own, for a behavior that reads one, such as the
// display `--headed` needs.
export async function nuka(dir: string, argv: string[], timeout?: number, env: Readonly<Record<string, string>> = {}): Promise<Ran> {
  const limit = timeout === undefined ? {} : { timeout };
  if (engine() === "typescript") {
    return await runCommand(process.execPath, [path.join(root, "typescript", "dist", "cli.js"), ...argv], { cwd: dir, env: { ...process.env, ...env }, ...limit });
  }
  return await runCommand("bundle", ["exec", "ruby", path.join(root, "ruby", "exe", "nuka"), ...argv], {
    cwd: dir,
    // The Ruby engine drives Chromium through a Playwright driver it starts as
    // `npx playwright` unless PLAYWRIGHT_CLI names one. From a scratch project
    // with no node_modules, npx fetches the newest Playwright, whose browser
    // build CI never installed; the TypeScript engine's own copy is the one
    // whose browser `npx playwright install` put there, as run-rb.rb uses.
    env: {
      ...process.env,
      BUNDLE_GEMFILE: path.join(root, "ruby", "Gemfile"),
      PLAYWRIGHT_CLI: path.join(root, "typescript", "node_modules", ".bin", "playwright"),
      ...env,
    },
    ...limit,
  });
}

// A step file the scenario names by its step name as `features/steps/<name>.*`:
// the TypeScript engine names the file after the step, and the Ruby engine
// after its snake_case form.
export function stepFile(file: string): string {
  const named = /^features\/steps\/([a-z0-9-]+)\.\*$/.exec(file);
  if (named === null) return file;
  return engine() === "typescript" ? `features/steps/${named[1]}.ts` : `features/steps/${named[1]!.replaceAll("-", "_")}.rb`;
}

// The text nuka printed with each step file written as `features/steps/<name>.*`,
// so both engines' output reads the same.
export function sameStepFiles(text: string): string {
  return text.replace(/features\/steps\/([a-z0-9_-]+)\.(ts|rb)\b/g, (_whole, name: string) => `features/steps/${name.replaceAll("_", "-")}.*`);
}

// A program the scenario names as `<path>.*`, outside features/steps: the
// file each engine's `--command` step runs, `.mjs` under node for the
// TypeScript engine and `.rb` under ruby for the Ruby one.
export function programFile(word: string): string {
  if (word.startsWith("features/steps/") || !/^[\w./-]+\.\*$/.test(word)) return word;
  return `${word.slice(0, -2)}.${engine() === "typescript" ? "mjs" : "rb"}`;
}
