import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "A refused claim",
  pattern: "the note fits what was read",
  args: z.object({  }),
  observe() {
    return {};
  },
  claims: [{ actual: "note", compare: "fits-text", expected: { observe: "other" } }],
});
