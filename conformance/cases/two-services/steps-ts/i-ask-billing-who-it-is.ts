import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Ask billing, a service other than the primary, for its name, at the URL the services fixture gives",
  pattern: "I ask billing who it is",
  args: z.object({}),
  returns: z.object({ name: z.string().describe("The name billing answered with") }),
  // Reads only.
  mutates: false,
  async run({ request, services }) {
    const response = await request.get(`${services.billing!.url}/whoami`);
    return { name: ((await response.json()) as { name: string }).name };
  },
});
