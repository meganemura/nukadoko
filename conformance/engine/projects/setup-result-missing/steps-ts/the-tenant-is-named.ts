import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Reads the name of the tenant the system's setup made",
  pattern: "the tenant is named",
  args: z.object({}),
  returns: z.object({ tenant: z.string().describe("The tenant the system runs against") }),
  // Reads only.
  mutates: false,
  async run({ setupResult }) {
    return { tenant: (setupResult as { tenant: string }).tenant };
  },
});
