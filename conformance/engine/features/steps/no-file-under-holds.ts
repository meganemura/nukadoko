import { defineStep, z } from "nukadoko";
import { filesHolding } from "./lib/files-holding.ts";
import theProject from "./the-project.ts";
import theProjectInGit from "./the-project-in-a-git-repository.ts";

export default defineStep({
  description: "No file under a directory of the project, at any depth, holds the text, as grep -rl finds it",
  pattern: "no file under {where:string} holds {text:string}",
  args: z.object({
    where: z.string().describe("The directory, relative to the project"),
    text: z.string().describe("The text no file may hold"),
    dir: theProject.returns.shape.dir,
  }),
  from: { dir: [[theProject, "dir"], [theProjectInGit, "dir"]] },
  observe({}, { where, text, dir }) {
    return { files: filesHolding(dir, where, text) };
  },
  claims: [{ actual: "files", compare: "equal", expected: { literal: [] } }],
});
