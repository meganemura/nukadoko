// Runs the scenarios under conformance/engine/features with the TypeScript
// engine. Each scenario runs once in the system `typescript` and once in the
// system `ruby`, and drives that engine's own `nuka` in a project of its own,
// so a behavior those scenarios describe holds only when both engines show it.
// Arguments go to `nuka run` as they are (`--env typescript`, a feature file).
// Without a --concurrency of their own, the feature files run on up to four
// workers: every scenario builds its project in a directory of its own, and
// one worker took 7 minutes where four took under 3 on a 4-core machine.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const project = path.join(here, "engine");
const engine = path.join(root, "typescript");
const link = path.join(project, "node_modules", "nukadoko");
if (!existsSync(link)) {
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(engine, link, "dir");
}
const args = process.argv.slice(2);
if (!args.some((arg) => arg === "--concurrency" || arg.startsWith("--concurrency="))) {
  args.push("--concurrency", String(Math.min(4, availableParallelism())));
}
const result = spawnSync(process.execPath, [path.join(engine, "dist", "cli.js"), "run", ...args], { cwd: project, stdio: "inherit" });
process.exit(result.status ?? 1);
