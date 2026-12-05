import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Ask the program for the todos with API_KEY in the query string, as a client of an API that takes its key there does",
  pattern: "I ask for the todos with the key",
  args: z.object({}),
  returns: z.object({ status: z.number().describe("The status the program answered") }),
  // Reads only.
  mutates: false,
  async run({ request, requireEnv }) {
    const response = await request.get(`/todos?api_key=${requireEnv("API_KEY")}`);
    return { status: response.status() };
  },
});
