import { readFileSync } from "node:fs";
import { defineStep, z } from "nukadoko";

export default defineStep({
  description: "Read a link from the directory and check its spelling",
  pattern: "the {entry:word} entry is a url",
  args: z.object({ entry: z.string().describe("The directory entry") }),
  async observe({}, { entry }) {
    const links = JSON.parse(readFileSync("links.json", "utf8")) as Record<string, string>;
    return { link: links[entry] };
  },
  poll: false,
  claims: [{ actual: "link", compare: "is-a", expected: { literal: "url" } }],
});
