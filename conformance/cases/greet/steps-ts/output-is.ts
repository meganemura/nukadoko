import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "What the greet run wrote to stdout is exactly this text",
  pattern: "the output is {text:string}",
  args: z.object({
    text: z.string().describe("The expected stdout, without its final newline"),
    stdout: runGreet.returns.shape.stdout,
  }),
  from: {
    stdout: [runGreet, "stdout"],
  },
  // The program ends its output with a newline that the feature line does not show.
  claims: [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }],
});
