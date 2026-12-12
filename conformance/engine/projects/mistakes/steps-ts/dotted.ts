import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "A pattern with a dot in the capture key",
  pattern: "I read {item.id:int}",
  args: z.object({}),
  run() {
    return {};
  },
});
