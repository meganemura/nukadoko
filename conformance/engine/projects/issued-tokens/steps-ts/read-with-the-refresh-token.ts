import { defineStep, z } from "nukadoko";
import fetchTokens from "./fetch-tokens.ts";

export default defineStep({
  description: "Read the profile with the refresh token in the authorization header and the query string, and print it",
  pattern: "the profile is read with the refresh token",
  args: z.object({ token: fetchTokens.returns.shape.refresh }),
  from: { token: [fetchTokens, "refresh"] },
  returns: z.object({ authorization: z.string().describe("The authorization header the program got") }),
  // Reads only.
  mutates: false,
  async run({ request }, { token }) {
    const response = await request.get(`/profile?t=${token}`, { headers: { authorization: `Bearer ${token}` } });
    console.log(`read the profile with ${token}`);
    return { authorization: ((await response.json()) as { authorization: string }).authorization };
  },
});
