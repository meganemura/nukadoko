import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Read a counter that never reaches its target",
  pattern: "the counter shows {n:int}",
  args: z.object({ n: z.number().describe("The expected count") }),
  timeout: 1000,
  poll: { timeout_ms: 10000 },
  claims: [{ actual: "count", compare: "equal", expected: "n" }],
  observe({ initial }) {
    return { count: initial };
  },
});
