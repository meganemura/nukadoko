import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

const cli = resolve("src/greet.ts");

export default defineStep({
  description: "Run greet in an empty scratch directory, with name split on whitespace into its arguments",
  pattern: "I run greet with {name:string}",
  args: z.object({
    name: z.string().describe("The arguments after `greet`, separated by spaces"),
  }),
  returns: z.object({
    exitCode: z.number().nullable().describe("The process exit code"),
    stdout: z.string().describe("Everything greet wrote to stdout"),
    stderr: z.string().describe("Everything greet wrote to stderr"),
  }),
  mutates: false,
  async run({ scratch }, { name }) {
    return await runCommand(process.execPath, [cli, ...name.split(/\s+/).filter((part) => part !== "")], { cwd: scratch.dir() });
  },
});
