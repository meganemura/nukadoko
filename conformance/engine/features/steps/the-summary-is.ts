import { defineStep, z } from "nukadoko";
import { steadySummary } from "./lib/summary.ts";
import nukaRuns from "./nuka-runs.ts";
import theProject from "./the-project.ts";
import theProjectInGit from "./the-project-in-a-git-repository.ts";
import theProjectBeside from "./the-project-in-a-git-repository-beside-its-checkout.ts";

export default defineStep({
  description: "The summary.md nuka wrote beside run.json is exactly the docstring, with ids, times, the duration, the version, the browser's version, and a short commit hash written as <id>, <time>, <duration>, <version>, chromium <version>, and <commit>, and with no note of how late a page was captured",
  pattern: "the summary is",
  args: z.object({
    expected: z.string().describe("The whole summary, without its last newline"),
    dir: theProject.returns.shape.dir,
    runDir: nukaRuns.returns.shape.runDir,
  }),
  from: { dir: [[theProject, "dir"], [theProjectInGit, "dir"], [theProjectBeside, "dir"]], runDir: [nukaRuns, "runDir"] },
  observe({}, { dir, runDir }) {
    return { text: steadySummary(dir, runDir) };
  },
  claims: [{ actual: "text", compare: "equal", expected: "expected" }],
});
