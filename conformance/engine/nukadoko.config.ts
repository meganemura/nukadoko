import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { defineConfig, defineFixtures } from "nukadoko";

// One system per engine. Every scenario runs once against each, so a
// behavior holds only when both engines show it.

/** Starts what a scenario needs running outside the nuka it runs, and
 * stops it when the scenario ends. */
export interface Relays {
  /** Starts relay.mjs of the project in `dir` as shop and billing, each
   * on a free port and naming the other, waits until both answer, and
   * writes their URLs to remote.json there. */
  start(dir: string): Promise<Readonly<Record<string, string>>>;
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

async function answers(url: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    try {
      if ((await fetch(`${url}/whoami`)).ok) return;
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) throw new Error(`${url} did not answer within 10 s`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

export default defineConfig({
  program: () => ({
    defaultEnvironments: ["typescript", "ruby"],
    environments: {
      typescript: { env: { NUKA_ENGINE: "typescript" } },
      ruby: { env: { NUKA_ENGINE: "ruby" } },
    },
  }),
  fixtures: defineFixtures({
    relays: async ({}, use) => {
      const started: ChildProcess[] = [];
      try {
        await use({
          async start(dir) {
            const urls = { shop: `http://localhost:${await freePort()}`, billing: `http://localhost:${await freePort()}` };
            for (const [name, peer] of [["shop", urls.billing], ["billing", urls.shop]] as const) {
              const port = new URL(urls[name]).port;
              started.push(spawn(process.execPath, ["relay.mjs", "--port", port], { cwd: dir, env: { ...process.env, NAME: name, PEER_URL: peer }, stdio: "ignore" }));
            }
            await Promise.all(Object.values(urls).map(answers));
            writeFileSync(path.join(dir, "remote.json"), JSON.stringify(urls));
            return urls;
          },
        });
      } finally {
        for (const child of started) child.kill();
      }
    },
  }),
});

declare module "nukadoko" {
  interface StepFixtures {
    relays: Relays;
  }
}
