import { defineConfig, defineFixtures, runCommand } from "nukadoko";

declare const Client: new () => { connect(transport: unknown): Promise<void>; listTools(): Promise<string[]> };
declare const StdioClientTransport: new (options: { command: string }) => unknown;

export default defineConfig({
  program: () => ({ url: "http://localhost:9", stepsReach: "url" }),
  fixtures: defineFixtures({
    client: async ({}, use) => {
      await runCommand("notes", ["init"]);
      const client = new Client();
      await client.connect(new StdioClientTransport({ command: "notes" }));
      await use(client);
    },
    notes: async ({ client }, use) => {
      await use(await client.listTools());
    },
  }),
});

// This helper belongs to neither fixture.
async function anotherClient() {
  await runCommand("other", ["init"]);
  const client = new Client();
  await client.connect(new StdioClientTransport({ command: "other" }));
  return client;
}

declare module "nukadoko" {
  interface StepFixtures {
    client: InstanceType<typeof Client>;
    notes: string[];
  }
}
