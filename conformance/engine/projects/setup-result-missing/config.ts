import { defineConfig } from "nukadoko";

// A program with no setup at all: a step that reads setupResult can only
// throw in its system, which nuka check says before anything runs.
export default defineConfig({
  program: () => ({ url: "http://127.0.0.1:9" }),
});
