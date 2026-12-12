import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Return a non-real number where the schema requires an integer",
  pattern: "a non-real result is returned",
  args: z.object({}),
  returns: z.object({ count: z.number().int().describe("The count") }),
  mutates: false,
  run() {
    // Ruby writes its complex number as this string in JSON.
    return { count: "2+3i" } as never;
  },
});
