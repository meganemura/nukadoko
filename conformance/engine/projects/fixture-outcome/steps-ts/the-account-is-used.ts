import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Use the process-scope account fixture and nothing else",
  pattern: "the account is used",
  args: z.object({}),
  mutates: false,
  async run({ account }) {
    void account;
  },
});
