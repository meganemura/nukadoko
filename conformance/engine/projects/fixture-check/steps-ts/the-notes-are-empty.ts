import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "The notes read by the client have no entries",
  pattern: "there are {total:int} notes",
  args: z.object({ total: z.number().int().describe("The number of notes") }),
  claims: [{ actual: "count", compare: "equal", expected: "total" }],
  observe({ notes }) {
    return { count: notes.length };
  },
});
