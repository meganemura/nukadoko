import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineConfig, defineFixtures } from "nukadoko";

export default defineConfig({
  fixtures: defineFixtures({
    tenant: async ({}, use) => {
      const tenant = mkdtempSync(path.join(tmpdir(), "tenant"));
      const outcome = await use(tenant); // "passed" | "failed"
      appendFileSync("outcomes.txt", `${outcome}\n`);
      if (outcome === "passed") rmSync(tenant, { recursive: true });
      if (outcome === "failed") throw new Error("kept the tenant\nfor a look");
    },
    // The second use raises, so the line after it never runs.
    twice: async ({}, use) => {
      await use("first");
      await use("second");
      writeFileSync("after-second-use.txt", "ran\n");
    },
  }),
});

declare module "nukadoko" {
  interface StepFixtures {
    tenant: string;
    twice: string;
  }
}
