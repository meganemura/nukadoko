import { defineStep, z } from "nukadoko";
import { steadySummary } from "./lib/summary.ts";
import nukaRuns from "./nuka-runs.ts";
import theProjectBeside from "./the-project-in-a-git-repository-beside-its-checkout.ts";

export default defineStep({
  description:
    "One line of the summary.md nuka wrote beside run.json is exactly the one the step states, with a short commit hash written as <commit>, for a summary whose other lines hold what a run cannot fix, such as a port",
  pattern: "the summary holds the line {line:string}",
  args: z.object({
    line: z.string().describe("The whole line, as the summary writes it"),
    dir: theProjectBeside.returns.shape.dir,
    runDir: nukaRuns.returns.shape.runDir,
  }),
  from: { dir: [theProjectBeside, "dir"], runDir: [nukaRuns, "runDir"] },
  observe({}, { dir, runDir }) {
    return { lines: steadySummary(dir, runDir).split("\n") };
  },
  claims: [{ actual: "lines", compare: "has-item", expected: "line" }],
});
