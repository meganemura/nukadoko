import { defineStep, z } from "nukadoko";
import makeItem from "./make-item.ts";

export default defineStep({
  description: "Read the first colour, all colours and a known sibling through at",
  pattern: "each listed colour is a string",
  args: z.object({ made: z.unknown().describe("The catalog") }),
  from: { made: [makeItem, "catalog"] },
  claims: [
    { actual: "made", at: "entries.0.colour", compare: "is-a", expected: { literal: "string" } },
    { actual: "made", at: "entries", each: { claims: [{ at: "colour", compare: "is-a", expected: { literal: "string" } }] } },
    { actual: "made", at: "entries.0.name", compare: "is-a", expected: { literal: "string" } },
    { actual: "made.entries.0.name", view: "json", at: "colour", compare: "is-a", expected: { literal: "string" } },
  ],
});
