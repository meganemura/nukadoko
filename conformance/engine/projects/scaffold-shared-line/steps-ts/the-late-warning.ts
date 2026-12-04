import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "A step that binds one line as written",
  pattern: 'the warning mentions "late"',
  args: z.object({}),
  mutates: false,
  async run() {},
});
