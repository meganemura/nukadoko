import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Ask the primary service, shop, to relay to billing",
  pattern: "I ask shop to relay",
  args: z.object({}),
  returns: z.object({ peer: z.string().describe("The service that answered shop") }),
  // Reads only.
  mutates: false,
  async run({ request }) {
    const response = await request.get("/relay");
    return { peer: ((await response.json()) as { peer: string }).peer };
  },
});
