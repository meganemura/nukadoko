import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Compare a label with its full text",
  pattern: "the label \\{value:int} reads {value:}",
  args: z.object({ value: z.string().describe("The expected text") }),
  claims: [{ actual: "label", compare: "equal", expected: "value" }],
  poll: false,
  observe() {
    return { label: "Room Seven" };
  },
});
