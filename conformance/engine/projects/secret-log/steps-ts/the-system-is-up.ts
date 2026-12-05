import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Nothing to do: the system setup made is all the scenario needs",
  pattern: "the system is up",
  args: z.object({}),
  // Does nothing.
  mutates: false,
  run() {},
});
