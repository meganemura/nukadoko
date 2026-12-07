import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Fetch an access token as JSON and a refresh token as a form, both in fields the config names",
  pattern: "tokens are fetched",
  args: z.object({}),
  returns: z.object({
    access: z.string().describe("The access token the program issued"),
    refresh: z.string().describe("The refresh token the program issued"),
  }),
  // Issues tokens on the program.
  mutates: true,
  async run({ request }) {
    const json = (await (await request.post("/token")).json()) as { access_token: string };
    const form = new URLSearchParams(await (await request.post("/form-token")).text());
    return { access: json.access_token, refresh: form.get("refresh_token") ?? "" };
  },
});
