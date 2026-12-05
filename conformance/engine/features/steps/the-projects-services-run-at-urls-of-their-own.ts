import { defineStep, z } from "nukadoko";
import theProject from "./the-project.ts";

export default defineStep({
  description:
    "Start the project's shop and billing outside nuka, each on a free port and naming the other, and write their URLs to remote.json in the project, where its remote environment reads them; both stop when the scenario ends",
  pattern: "the project's services run at URLs of their own",
  args: z.object({
    dir: theProject.returns.shape.dir,
  }),
  from: { dir: [theProject, "dir"] },
  returns: z.object({
    urls: z.record(z.string(), z.string()).describe("Each service's URL, by name"),
  }),
  // Starts two processes for the scenario and writes one file inside its
  // scratch project; the fixture stops both when the scenario ends.
  mutates: false,
  async run({ relays }, { dir }) {
    return { urls: await relays.start(dir) };
  },
});
