import { defineStep, z } from "nukadoko";
import openASession from "./open-a-session.ts";

export default defineStep({
  description: "Read the profile with the session key in the authorization header and the query string, and print it",
  pattern: "the profile is read with the session key",
  args: z.object({ token: openASession.returns.shape.key }),
  from: { token: [openASession, "key"] },
  returns: z.object({ authorization: z.string().describe("The authorization header the program got") }),
  // Reads only.
  mutates: false,
  async run({ request }, { token }) {
    const response = await request.get(`/profile?t=${token}`, { headers: { authorization: `Bearer ${token}` } });
    console.log(`read the profile with ${token}`);
    return { authorization: ((await response.json()) as { authorization: string }).authorization };
  },
});
