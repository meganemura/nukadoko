import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Use the fixture that calls use twice",
  pattern: "the twice fixture is used",
  args: z.object({}),
  mutates: false,
  async run({ twice }) {
    void twice;
  },
});
