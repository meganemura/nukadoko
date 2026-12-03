import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "What the greet run wrote to stderr is exactly this text",
  pattern: "the error says {text:string}",
  args: z.object({
    text: z.string().describe("The expected stderr, without its final newline"),
    stderr: runGreet.returns.shape.stderr,
  }),
  from: {
    stderr: [runGreet, "stderr"],
  },
  // The program ends its output with a newline that the feature line does not show.
  claims: [{ actual: "stderr", view: "text", compare: "equal", expected: "text" }],
});
