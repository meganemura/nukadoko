import { defineConfig } from "nukadoko";
import { writeFileSync } from "node:fs";

export default defineConfig({
  program: () => ({
    setup: (system) => writeFileSync("setup.txt", `set up ${system.name} ${system.tree}\n`),
    environments: {
      default: { version: () => "1.2.3" },
      remote: { url: (system) => `http://localhost:9/${system.name}` },
      failing: {
        setup: () => {
          throw new Error("no seed data");
        },
      },
      lost: {
        version: () => {
          throw new Error("no version endpoint");
        },
      },
    },
  }),
});
