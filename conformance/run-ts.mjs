// Runs every conformance case under the TypeScript engine and prints, or
// compares against expected.json, the part of the result both engines must
// agree on. A step is named by its step name, never its file, because the
// two engines spell step files differently (add-todo.ts, add_todo.rb).
import { execFile } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, symlinkSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
// The TypeScript engine is the package under typescript/.
const engine = path.join(root, "typescript");
const cli = path.join(engine, "dist", "cli.js");
const write = process.argv.includes("--write");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));

const run = promisify(execFile);

// describe prints JSON already and refuses --json.
async function nuka(dir, args, json = true) {
  try {
    return JSON.parse((await run("node", [cli, ...args, ...(json ? ["--json"] : [])], { cwd: dir, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })).stdout);
  } catch (error) {
    return JSON.parse(error.stdout);
  }
}

function project(caseDir) {
  const dir = mkdtempSync(path.join(tmpdir(), "nukadoko-conformance-"));
  cpSync(path.join(caseDir, "features"), path.join(dir, "features"), { recursive: true });
  cpSync(path.join(caseDir, "steps-ts"), path.join(dir, "features", "steps"), { recursive: true });
  // Files the program under test needs, at the project root.
  if (existsSync(path.join(caseDir, "files"))) cpSync(path.join(caseDir, "files"), dir, { recursive: true });
  writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }\n');
  mkdirSync(path.join(dir, "node_modules"));
  symlinkSync(engine, path.join(dir, "node_modules", "nukadoko"), "dir");
  const browser = process.env.NUKADOKO_CHROMIUM ? `browser: { executablePath: ${JSON.stringify(process.env.NUKADOKO_CHROMIUM)} }` : "";
  const ownConfig = path.join(caseDir, "config.ts");
  // A case that declares fixtures brings its own config; the rest get one that only names the browser.
  // A program goes into the config as its program function.
  const config = existsSync(ownConfig) ? readFileSync(ownConfig, "utf8") : `import { defineConfig } from "nukadoko";\n\nexport default defineConfig({ ${browser} });\n`;
  const programFile = path.join(caseDir, "program.json");
  const program = existsSync(programFile) ? readFileSync(programFile, "utf8").replaceAll("{root}", root).trim() : null;
  writeFileSync(path.join(dir, "nukadoko.config.ts"), program === null ? config : config.replace("defineConfig({", `defineConfig({\n  program: () => (${program}),\n`));
  return dir;
}

function finding(f) {
  const inSteps = f.file?.startsWith("features/steps/");
  const step = f.step ?? (inSteps ? path.basename(f.file).replace(/\.[^.]+$/, "") : undefined);
  const file = f.file && !inSteps ? f.file : undefined;
  return { severity: f.severity, code: f.code, ...(file ? { file, line: f.line } : {}), ...(step ? { step } : {}) };
}

function sortFindings(list) {
  const key = (f) => [f.file ?? "", String(f.line ?? 0).padStart(8, "0"), f.code, f.step ?? ""].join("\u0000");
  return list.toSorted((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

// What both engines must say about each step: everything `nuka steps` prints
// except the file, and the JSON Schema of its args and returns.
function vocabulary(entry, described) {
  const { file, kind, ...rest } = entry;
  return { ...rest, ...(described.args ? { args: described.args } : {}), ...(described.returns ? { returns: described.returns } : {}) };
}

async function outcome(caseDir) {
  const dir = project(caseDir);
  try {
    const check = await nuka(dir, ["check"]);
    const result = { check: sortFindings(check.findings.map(finding)) };
    const steps = (await nuka(dir, ["steps"])).steps.toSorted((a, b) => (a.name < b.name ? -1 : 1));
    result.vocabulary = await Promise.all(steps.map(async (entry) => vocabulary(entry, await nuka(dir, ["describe", entry.name], false))));
    if (check.verdict === "passed") {
      const run = await nuka(dir, ["run", "--no-check"]);
      result.scenarios = run.scenarios.map((s) => ({
        feature: s.feature,
        line: s.line,
        environment: s.environment,
        status: s.status,
        role: s.role,
        steps: s.steps.map((step) => ({ line: step.line, step: step.step, status: step.status })),
      }));
      result.verdict = run.verdict;
      result.table = run.table.rows.map((row) => ({
        feature: row.feature,
        line: row.line,
        verdict: row.verdict,
        cells: row.cells.map((c) => ({ environment: c.environment, role: c.role, outcome: c.outcome, ...(c.line ? { line: c.line } : {}), runs: c.runs })),
      }));
    }
    return result;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The cases share nothing, so up to four run at once; each one's line is
// still printed in name order.
const names = readdirSync(path.join(here, "cases"))
  .sort()
  .filter((name) => only.length === 0 || only.includes(name));
const outcomes = new Array(names.length);
let next = 0;
async function worker() {
  while (next < names.length) {
    const index = next++;
    outcomes[index] = await outcome(path.join(here, "cases", names[index]));
  }
}
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));

let failed = 0;
for (const [index, name] of names.entries()) {
  const caseDir = path.join(here, "cases", name);
  const actual = `${JSON.stringify(outcomes[index], null, 2)}\n`;
  const expectedFile = path.join(caseDir, "expected.json");
  if (write) {
    writeFileSync(expectedFile, actual);
    console.log(`wrote ${path.relative(root, expectedFile)}`);
  } else if (readFileSync(expectedFile, "utf8") === actual) {
    console.log(`ok      ${name}`);
  } else {
    failed += 1;
    console.log(`differs ${name}\n${actual}`);
  }
}
process.exitCode = failed > 0 ? 1 : 0;
