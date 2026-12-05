import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Nothing to do: the world setup made is all the scenario needs",
  pattern: "the world is up",
  args: z.object({}),
  // Does nothing.
  mutates: false,
  run() {},
});
