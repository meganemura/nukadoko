import { defineStep, z } from "nukadoko";
import path from "node:path";
import { filesHolding } from "./lib/files-holding.ts";
import theProject from "./the-project.ts";
import theProjectInGit from "./the-project-in-a-git-repository.ts";

export default defineStep({
  description: "Exactly one file of this name under a directory of the project, at any depth, holds the text",
  pattern: "one file named {name:string} under {where:string} holds {text:string}",
  args: z.object({
    name: z.string().describe("The file's name, without its directory"),
    where: z.string().describe("The directory, relative to the project"),
    text: z.string().describe("The text the file holds"),
    dir: theProject.returns.shape.dir,
  }),
  from: { dir: [[theProject, "dir"], [theProjectInGit, "dir"]] },
  observe({}, { name, where, text, dir }) {
    return { holding: filesHolding(dir, where, text).filter((file) => path.basename(file) === name).length };
  },
  claims: [{ actual: "holding", compare: "equal", expected: { literal: 1 } }],
});
