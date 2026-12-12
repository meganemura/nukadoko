import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "A refused claim",
  pattern: "the note as lines is an array",
  args: z.object({  }),
  observe() {
    return {};
  },
  claims: [{ actual: "note", view: "lines", compare: "is-a", expected: { literal: "array" } }],
});
