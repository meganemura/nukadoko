import { defineStep, secret, z } from "nukadoko";

export default defineStep({
  description: "Open a session and register the key the program answers as a secret",
  pattern: "a session is opened",
  args: z.object({}),
  returns: z.object({ key: z.string().describe("The session key the program issued") }),
  // Opens a session on the program.
  mutates: true,
  async run({ request }) {
    const body = (await (await request.post("/session")).json()) as { session: { key: string } };
    return { key: secret("SESSION_KEY", body.session.key) };
  },
});
