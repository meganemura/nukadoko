# The program in TypeScript

What the program is, how a system starts it, and every field are in
`../program.md`. This page is how `nukadoko.config.ts` writes it.

## The program

`program` is a function that returns how the program starts. A command
is an argv array, or a string split on whitespace.

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: ["npm run build"],              // once per run, in the tree's root
    prepare: ["node dist/migrate.js"],     // once per system, with env below
    serve: { command: "node dist/server.js", ready: "/health" },
    env: { PORT: "{port}", DATABASE_PATH: "{dir}/app.sqlite3" },
  }),
});
```

## Several services

Each service is an entry of `services`, with its own fields and `root`,
and `primary` names the one the steps reach. An environment moves a
service to a URL under its own `services`, so the same steps run there:

```ts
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
      staging: { services: { shop: { url: "https://shop.staging.acme.example" }, billing: { url: "https://billing.staging.acme.example" } } },
    },
    defaultEnvironments: ["local"],
  }),
});
```

A step destructures `services` and reads a service by name; a name the
program does not write throws `UnknownServiceError`:

```ts
async run({ request, services }) {
  const response = await request.get(`${services.billing!.url}/whoami`);
  return { name: ((await response.json()) as { name: string }).name };
},
```

## Steps reach

`stepsReach: "url"` makes a service URL the only way into the program, so
`runCommand` throws `CommandRefusedError` there instead of starting a
process. The program's own test API, called by `setup`, is what seeds the
system then, and every step reads what `setup` returned as `setupResult`:

```ts
export default defineConfig({
  program: () => ({
    stepsReach: "url",
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    setup: async ({ url, conditions }) => {
      const answer = await fetch(`${url}/test/tenants`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ flags: conditions }),
      });
      return { tenant: ((await answer.json()) as { tenant: string }).tenant };
    },
    environments: { scratch: { stepsReach: "any" }, staging: { url: "https://staging.acme.example" } },
  }),
});
```

The value's shape is the project's own, declared once, so every step that
reads it is checked against it:

```ts
declare module "nukadoko" {
  interface SetupResult {
    tenant: string;
  }
}
```

## Environments

An entry of `environments` overrides any field of the program, and
`env` merges by key:

```ts
env: { CHECKOUT_V2: "{condition.checkout_v2}" },
environments: {
  "checkout-v1": { conditions: { checkout_v2: false } },
  "checkout-v2": { conditions: { checkout_v2: true } },
},
```
