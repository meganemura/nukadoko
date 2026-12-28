# nukadoko for TypeScript

[![npm version](https://img.shields.io/npm/v/nukadoko?logo=npm)](https://www.npmjs.com/package/nukadoko)

The TypeScript engine of [nukadoko](https://github.com/meganemura/nukadoko#readme): typed step contracts for Gherkin, written in TypeScript, so a scenario can be told wrong before it runs. It reads the same feature files as the Ruby engine and must judge them the same way; the cases in [`conformance/`](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) hold it to that. Shared concepts (features, claims, runs, step records, and verdicts) are documented once in the [project README](https://github.com/meganemura/nukadoko#readme) and the [documentation site](https://meganemura.github.io/nukadoko/). This page covers what only the TypeScript engine needs.

Passes every scenario under `conformance/engine/` and every case under `conformance/cases/`. For the full command, finding-code, and loop summary, see [llms.txt](https://github.com/meganemura/nukadoko/blob/main/llms.txt).

## Install

Node 24 or later (`engines.node` is `">=24"`). Node 24 runs a `.ts` file without a flag; nukadoko loads the config and step files with Node's type stripping, so it installs no TypeScript loader of its own.

```sh
npm install -D -E nukadoko
```

It installs no browser. Playwright is an optional peer dependency, needed only by a step that uses `page` or `request`:

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

The peer range is `^1.61.1`, so a project already on a later Playwright 1.x keeps its own version. Without it, `nuka check` names that step and this install command before anything runs, and every other command works, `tsc` included: the types of `page` and `request` are `any` until Playwright is installed.

Run `npx nuka init` to write `nukadoko.config.ts`, the empty `features/steps/`, and the `.gitignore` entries for `.nukadoko/` and `.env` files.

## A step

One step per file under `features/steps/`. The file name is the step name (`an-item-exists.ts` is `an-item-exists`).

```ts
import { defineStep, z } from "nukadoko";
import assert from "node:assert/strict";

export default defineStep({
  description: "Create an item through the API so a later step can read it",
  pattern: "an item named {name:string} exists",
  args: z.object({ name: z.string().describe("The item's name") }),
  returns: z.object({
    id: z.number().describe("The id the API assigned"),
    body: z.object({ id: z.number(), name: z.string() }).describe("The item as the API answered it"),
  }),
  async run({ baseURL }, { name }) {
    const res = await fetch(`${baseURL}/items`, { method: "POST", body: JSON.stringify({ name }) });
    assert.equal(res.status, 201, `creating "${name}": status`);
    const item = (await res.json()) as { id: number; name: string };
    return { id: item.id, body: item };
  },
});
```

- `args` and `returns` are zod objects; `z` is re-exported from `nukadoko`, so a project needs no zod of its own.
- The first argument of `run` (or `observe`, in a Then step) is destructured, and the names it takes are the fixtures the step needs. `nuka check` reads them without calling the body.
- `from: { body: [createItem, "body"] }` fills an args key from what an earlier step returned; the step is imported, so a rename is a type error.
- A Then step declares `claims` and an `observe` that reads the system. nukadoko judges the claims.
- `defineFixtures` in `nukadoko.config.ts` adds a project fixture, and `use()` marks where its teardown starts.

For the full TypeScript contract and config reference, see [docs/typescript/reference.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/reference.md). For moving a cucumber-js suite across, see [docs/typescript/migration.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/migration.md). For upgrading between nukadoko releases, see [docs/typescript/upgrading.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/upgrading.md).

## Commands

The commands and their flags match the Ruby engine's, except `nuka sig`, which only the gem has. See the [table in the project README](https://github.com/meganemura/nukadoko#install) and [docs/commands.md](https://github.com/meganemura/nukadoko/blob/main/docs/commands.md).

## Development

The engine lives in `typescript/` of the repository. See [CONTRIBUTING.md](https://github.com/meganemura/nukadoko/blob/main/CONTRIBUTING.md) for setup and commands.

---

[Japanese](README.ja.md)
