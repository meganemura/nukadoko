import { defineConfig, defineFixtures } from "nukadoko";

export default defineConfig({
  stepTimeout: 300,
  fixtures: defineFixtures({
    // Setup takes longer than the poll's reserve, before observation begins.
    initial: async ({}, use) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      await use(0);
    },
  }),
});

declare module "nukadoko" {
  interface StepFixtures {
    initial: number;
  }
}
