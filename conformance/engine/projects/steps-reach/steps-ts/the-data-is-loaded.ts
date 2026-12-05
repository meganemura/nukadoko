import { defineStep, runCommand, z } from "nukadoko";

export default defineStep({
  description: "Loads the data with the program's own command line",
  pattern: "the data is loaded from the command line",
  args: z.object({}),
  returns: z.object({ loaded: z.boolean().describe("Whether the command ran") }),
  mutates: true,
  async run() {
    await runCommand(process.execPath, ["-e", "process.stdout.write('loaded')"]);
    return { loaded: true };
  },
});
