import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/run-cli.js";
import { loadProgram } from "../src/config/load-program.js";
import { defaultEnvironmentNames } from "../src/environment/resolve-environment.js";
import { createCaptureSink, removeTempDir, repoRoot, testsDir } from "./helpers/fixtures.js";

// Responsibility: every whole config with a program the reader-facing docs
// show loads, and `nuka check` passes it for each system it can start:
// each environment, and the default system when a run without `--env`
// starts it. A default system no run starts unless `--env default` names it
// is left out: a top-level `{condition.<name>}`, the way the docs derive a
// switch from its condition, has no value there, since the default system
// declares no condition, and `--env default` refuses it by name as the spec
// says. The spec's own Environments example
// once failed `nuka check`: its staging environment swapped `serve` for a
// `url` and kept the top level's `PORT: "{port}"`, which a url system had no
// value for.
//
// A block is a whole config file with a program when it holds `export
// default defineConfig(` and `program: () =>`. A fragment (an
// `environments` entry alone) is not read.
// The block is written as it is, with `"nukadoko"` pointed at this
// checkout's `src/`; a function it calls but does not define (`seedAdmin`)
// is not called, since nothing here starts a system.

const DOCS = [
  "docs/guide.md",
  "docs/guide.ja.md",
  "docs/web-app.md",
  "docs/web-app.ja.md",
  "docs/spec.md",
  "docs/spec.ja.md",
  "docs/typescript/migration.md",
  "docs/typescript/migration.ja.md",
  "skills/nukadoko/references/program.md",
  "skills/nukadoko/references/perturbed-systems.md",
];

interface ProgramBlock {
  readonly file: string;
  readonly line: number;
  readonly body: string;
}

function programBlocks(file: string): ProgramBlock[] {
  const lines = readFileSync(path.join(repoRoot, file), "utf8").split("\n");
  const blocks: ProgramBlock[] = [];
  for (let index = 0; index < lines.length; index++) {
    const open = /^(\s*)```ts\s*$/.exec(lines[index]!);
    if (open === null) continue;
    const indent = open[1]!.length;
    const start = index;
    const body: string[] = [];
    for (index++; index < lines.length && lines[index]!.trim() !== "```"; index++) body.push(lines[index]!.slice(indent));
    const text = body.join("\n");
    if (text.includes("export default defineConfig(") && text.includes("program: () =>")) blocks.push({ file, line: start + 1, body: text });
  }
  return blocks;
}

const tempRoot = path.join(testsDir, ".tmp-fixtures");
const made: string[] = [];

afterAll(async () => {
  for (const dir of made) await removeTempDir(dir);
});

function projectFor(block: ProgramBlock): string {
  mkdirSync(tempRoot, { recursive: true });
  const outer = mkdtempSync(path.join(tempRoot, "docs-program-"));
  made.push(outer);
  // The project sits one level down, so a service whose root is a clone
  // beside it (`../shop`) lands in the temporary directory too.
  const rootDir = path.join(outer, "project");
  mkdirSync(rootDir);
  // A service's root names another repository's checkout, which no example
  // can carry, and nuka check would report it missing; every finding left
  // is still the program's.
  for (const match of block.body.matchAll(/\broot: "([^"]+)"/g)) {
    if (!path.isAbsolute(match[1]!)) mkdirSync(path.resolve(rootDir, match[1]!), { recursive: true });
  }
  // tests/.tmp-fixtures/<dir>/project/ is four levels below the repository root.
  writeFileSync(path.join(rootDir, "nukadoko-shim.ts"), 'export * from "../../../../src/index.js";\n');
  // One step and one feature that binds it, so the check has a project to
  // read and every finding left is the program's.
  mkdirSync(path.join(rootDir, "features", "steps"), { recursive: true });
  writeFileSync(
    path.join(rootDir, "features", "steps", "noop.ts"),
    [
      'import { z } from "zod";',
      'import { defineStep } from "../../nukadoko-shim.js";',
      'export default defineStep({ pattern: "nothing happens", description: "does nothing", args: z.object({}), mutates: false, async run() {} });',
      "",
    ].join("\n"),
  );
  writeFileSync(path.join(rootDir, "features", "noop.feature"), "Feature: noop\n\n  Scenario: noop\n    When nothing happens\n");
  writeFileSync(path.join(rootDir, "nukadoko.config.ts"), `${block.body.replaceAll('from "nukadoko"', 'from "./nukadoko-shim.js"')}\n`);
  return rootDir;
}

describe("the programs the docs show", () => {
  const blocks = DOCS.flatMap(programBlocks);

  it("are found in the spec and the guide", () => {
    expect(blocks.filter((block) => block.file === "docs/spec.md").length).toBeGreaterThanOrEqual(4);
    expect(blocks.some((block) => block.file === "docs/guide.md")).toBe(true);
  });

  for (const block of blocks) {
    it(`${block.file}:${block.line} loads and passes nuka check in every system it can start`, async () => {
      const rootDir = projectFor(block);
      const program = await loadProgram(rootDir);
      const envs = [...new Set([...defaultEnvironmentNames(program?.program ?? null), ...Object.keys(program?.program.environments ?? {})])];
      const stdout = createCaptureSink();
      const exitCode = await runCli(["check", "--json", ...envs.flatMap((name) => ["--env", name])], { rootDir, stdout, stderr: createCaptureSink() });
      const findings = (JSON.parse(stdout.text()) as { findings: { severity: string; code: string; message: string }[] }).findings;
      expect(findings.filter((finding) => finding.severity === "error" || finding.severity === "refused")).toEqual([]);
      expect(exitCode).toBe(0);
    });
  }
});
