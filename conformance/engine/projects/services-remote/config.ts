import { readFileSync } from "node:fs";
import { defineConfig } from "nukadoko";

// Two environments run the same features and steps. In local, nukadoko
// starts shop and billing; in remote, both already run, at the URLs an
// earlier step of the scenario wrote to remote.json, and nukadoko only
// reaches them, as a staging environment would.
const remote =
  (name: string) =>
  (): string =>
    (JSON.parse(readFileSync("remote.json", "utf8")) as Record<string, string>)[name]!;

export default defineConfig({
  program: () => ({
    primary: "shop",
    services: {
      shop: {
        serve: { command: "node relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "shop", PEER_URL: "{service.billing.url}" },
      },
      billing: {
        root: "billing",
        serve: { command: "node ../relay.mjs --port {port}", ready: "/whoami" },
        env: { NAME: "billing", PEER_URL: "{service.shop.url}" },
      },
    },
    environments: {
      local: {},
      remote: { services: { shop: { url: remote("shop") }, billing: { url: remote("billing") } } },
    },
    defaultEnvironments: ["local"],
  }),
});
