import { defineStep, runCommand, z } from "nukadoko";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildBeside, buildProject } from "./lib/engine.ts";

// Each directory is a git repository with one commit holding every file.
async function commitAll(dir: string): Promise<void> {
  const env = { ...process.env, GIT_AUTHOR_NAME: "nukadoko", GIT_AUTHOR_EMAIL: "nukadoko@example.invalid", GIT_COMMITTER_NAME: "nukadoko", GIT_COMMITTER_EMAIL: "nukadoko@example.invalid" };
  for (const argv of [["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", path.basename(dir)]]) {
    const ran = await runCommand("git", argv, { cwd: dir, env });
    if (ran.exitCode !== 0) throw new Error(`git ${argv.join(" ")} in ${dir} exited ${ran.exitCode}: ${ran.stderr}`);
  }
}

export default defineStep({
  description:
    "Copy a project as the-project-in-a-git-repository does, into a directory named project, and beside it, outside its repository, the checkout the project keeps under beside/, a git repository of its own",
  pattern: "the project {name:string} in a git repository, beside its checkout {checkout:string}",
  args: z.object({
    name: z.string().describe("The project's directory name under conformance/engine/projects"),
    checkout: z.string().describe("The directory under the project's beside/, which goes next to the project's repository under the same name"),
  }),
  returns: z.object({
    dir: z.string().describe("The project's directory, which holds its repository; the checkout is its sibling"),
  }),
  // Writes only inside the scenario's own scratch directory, which is removed after it.
  mutates: false,
  async run({ scratch }, { name, checkout }) {
    const dir = path.join(scratch.dir(), "project");
    mkdirSync(dir);
    buildProject(name, dir);
    writeFileSync(path.join(dir, ".gitignore"), "node_modules/\n.nukadoko/\n");
    await commitAll(dir);
    const beside = path.join(path.dirname(dir), checkout);
    buildBeside(name, checkout, beside);
    await commitAll(beside);
    return { dir };
  },
});
