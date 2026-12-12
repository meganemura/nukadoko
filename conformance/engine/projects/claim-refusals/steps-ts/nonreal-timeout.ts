import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "A refused claim",
  pattern: "the signal is {text:string}",
  args: z.object({ text: z.string().describe("The text") }),
  observe() {
    return {};
  },
  claims: [{ actual: "badge", compare: "equal", expected: "text" }],
  // The Ruby step writes the complex number whose JSON spelling is this string.
  poll: { timeout_ms: "1+2i" },
});
