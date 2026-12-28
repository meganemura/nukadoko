# The TypeScript engine

How a step, a fixture, and a config are written for the npm package.
What a feature file, a claim, a run, and a record mean is the same in both
engines, and [the spec](../spec.md) says it once. The
[Ruby engine's page](../ruby/reference.md) has the same headings in the
same order, so the two can be read side by side.

## Install and command

Node 24 or later, which runs a `.ts` file without a flag. nukadoko is a devDependency, and the
project runs it with `npx nuka`:

```sh
npm install -D nukadoko
npx nuka init
```

`nuka init` sets up a CLI or API project:

- It adds `.nukadoko/` to `.gitignore` unless a line there already ignores
  it (`.nukadoko`, `/.nukadoko/`, and `.nukadoko/**` count), and always
  adds `.env`, `.env.*`, and `!.env.example` (delete those lines if the
  project commits a `.env` on purpose).
- It adds `"test:scenarios": "nuka run"` to `package.json` scripts unless
  a script by that name already exists (if it runs something else, `init`
  says so on stderr). `npm run test:scenarios` runs `featuresDir`, reports
  what `nuka check` reports for those scenarios, and stops before running
  anything on an error.
- When `tsconfig.json` has an `include` that leaves out `features/` or
  the config file, `init` appends the missing entries and keeps the rest
  of the file as it was, comments and trailing commas included. A
  `tsconfig.json` with no `include` already checks every file.
- When `compilerOptions` names neither `allowImportingTsExtensions` nor
  `rewriteRelativeImportExtensions`, `init` adds
  `"rewriteRelativeImportExtensions": true` (TypeScript 5.7 or later), so
  `tsc` accepts the `./run-greet.ts` import that `nuka scaffold --from`
  writes. That option is valid whether the project emits or not and
  changes only the output of an import naming a `.ts` file. If a file
  that `tsconfig.json` extends names the option instead, `init` leaves it
  alone; when options come only through `extends` and no file there names
  it, or `init` cannot read one, `init` says so on stderr. When
  `tsconfig.json` sets neither option to `true`, `nuka scaffold --from`
  writes `./run-greet.js` instead (accepted by `tsc` under any options
  and loaded by `nuka` as `run-greet.ts`) with a one-line `note:` on
  stderr.
- Its one flag, `--allure`, writes `allurerc.mjs` and creates the
  directory `nuka report` writes Allure results to (see
  [reports.md](../reports.md)).

Run `nuka` from the directory that holds the config (the package in a
workspace): running where there is none says so on stderr, names a config
in a parent directory if one exists, and `nuka scaffold` refuses to write.

If an existing `package.json` has no `"type": "module"`, the project uses
CommonJS, as a plain `npm init -y` does. `nuka init` still works: it
writes `nukadoko.config.mts` instead of `nukadoko.config.ts` and prints a
one-line reminder that step files also need `.mts`. nukadoko supports only
ESM. In such a project, Node first reads a plain `.ts` file as CommonJS,
then reparses it as an ES module with a warning on every load. With
`"type": "commonjs"`, it does not reparse, and the file fails to import.

<details>
<summary>No `package.json` yet (Rails, Django, and other non-Node repos)?</summary>

Create one first. Skip `npm init -y`, which copies the first line of
`README.md` into `description` and the directory name into `name`, and
write the minimum by hand:

```json
{ "private": true, "type": "module" }
```

`"type": "module"` keeps every generated file as `.ts`. Leaving it out
is still supported (see the CommonJS paragraph above), though a
hand-written `nukadoko.config.ts` loads with a warning and fails to
import under `"type": "commonjs"` (the error names the file and cause and
says to rename it to `nukadoko.config.mts`). You do not need to add
`.nukadoko/`, `.env`, `.env.*`, or `!.env.example` to `.gitignore` by
hand because `nuka init` does. Screenshots cover a loaded secret the
page shows, but traces inside the state directory are not redacted, so it
contains sensitive data.

</details>

Playwright is an optional peer dependency, needed only by a step that
uses `page` or `request`:

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

## Configuration

`nuka init` writes `nukadoko.config.ts`. Its default export is
`defineConfig({ ... })`, which checks the options and gives them types.
Each option is described with what it sets: `program` and `fixtures`
below, and `featuresDir` and `parameterTypes` under "Typed steps" in
[the spec](../spec.md#typed-steps).

## Defining a step

One step per file under `features/steps/`, named in kebab-case; the file
name is the step name. The default export is `defineStep({ ... })`:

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

`mutates: false` declares a step that changes nothing. A step file
imports another by its own file name, `.ts` included. Node runs step
files by erasing their types, so two kinds of TypeScript do not load:

- Syntax with run-time behavior (an `enum`, a `namespace`, a constructor
  parameter property) is refused, and `nuka check` reports
  `step-file-import-failed` at its line with the rewrite to make.
- A name imported without `type` that is only a type stays an import and
  fails with Node's "does not provide an export named" error. For a type
  that nukadoko itself exports, such as `IWorldOptions`, the finding says
  to write `import type`.

Setting `"erasableSyntaxOnly": true` and `"verbatimModuleSyntax": true`
in `compilerOptions` makes `tsc` report both before `nuka` runs ("Typed
steps" in [the spec](../spec.md#typed-steps)). An import that names a
`.js` file next to a `.ts` file (`./run-greet.js` for `run-greet.ts`)
still loads under `nuka`, which maps the one to the other; plain `node`
does not, which is why the scaffold writes the `.ts` name.

nukadoko ships its TypeScript source alongside `dist/`, so stack traces
point to the actual code, and an agent reading `node_modules` can see why
something works, not only its type.

A step that `nuka scaffold --command` writes runs the entry point with
`node` itself. In a project whose `.ts` files import each other with `.js`
specifiers, the entry point is the built program (for example `--command
dist/cli.js`), and `"pretest:scenarios": "npm run build"` keeps a fresh
checkout green; the scaffold refuses a `.ts` entry point that imports a
`.js` file which is absent while its `.ts` sibling is present.

## Fields and schemas

`args` and `returns` are zod objects. `z` is re-exported from `nukadoko`,
so the project needs no zod of its own. `nuka describe` publishes each
schema as JSON Schema, through `z.toJSONSchema`.

## Captures, tables, and doc strings

Each `{key:type}` in the pattern fills the args key `key`. A data table
reaches its key as `string[][]`, and a doc string as a `string`:

```ts
args: z.object({
  todos: z
    .array(z.array(z.string()))
    .describe("The data table's rows, one todo per row, the title in the first cell"),
}),
```

## Claims

A Then step declares `claims` and an `observe` that reads the system, in
place of `run`. nukadoko judges each claim ("Claims" in
[the spec](../spec.md#claims)).

## Chaining (`from`)

`from: { id: [startJob, "id"] }` fills `id` with what the step `startJob`
returned earlier in the scenario. The step is imported, so a rename is a
type error. `startJob.returns.shape.id` reuses the producer's schema for
the key.

## Parts

`parts: [createTodo, completeById]` lists the steps `run` may call, and
`await call(createTodo, { title })` runs one with its args and returns
checked ("Parts" in [the spec](../spec.md#parts)):

```ts
parts: [createTodo, completeById],
async run({ call }, args) {
  const created = await call(createTodo, { title: args.title });
  const completed = await call(completeById, { id: created.id });
  return { id: completed.id, done: completed.done };
},
```

## Fixtures

`defineFixtures` in the config adds a project fixture. The fixture
receives the fixtures it names and a `use` function; what follows
`await use(value)` is its teardown. A fixture named like a builtin
replaces it for every step:

```ts
import { defineConfig, defineFixtures } from "nukadoko";

export default defineConfig({
  fixtures: defineFixtures({
    page: async ({ page }, use) => {
      await page.addInitScript(() => {
        (window as unknown as { wrapped: string }).wrapped = "by the project";
      });
      await use(page);
    },
  }),
});
```

## Context

The first argument of `run` and `observe` is destructured, and the names
it takes are the fixtures the step needs: `page`, `context`, `pageAs`,
`request`, `env`, `requireEnv`, `baseURL`, `services`, `setupResult`,
`scratch`, `section`,
`poll`, `evidence`, `resultOf`, and `call`. `nuka check` reads the pattern without
calling the body ("Context API" in [the spec](../spec.md#context-api)).
`scratch.dir()` returns a fresh directory, removed when the scenario ends.

## Polling and waiting

`poll: { timeout_ms: 3000, settled: [...] }` on a Then step reads
`observe` again until every claim holds on two readings in a row, or the
time runs out.

## Program

The program under test is `program` in the config, a function that
returns how the program starts:

```ts
export default defineConfig({
  program: () => ({ serve: { command: "node src/server.ts", ready: "/items" }, env: { PORT: "{port}" } }),
});
```

Its fields are under "Program" in [the spec](../spec.md#program).

## Compat steps (the migration door)

A cucumber-js suite comes in with its step definitions as they are, after
one import changes to `nukadoko/compat`. A compat step is named by its
pattern, `compat: <pattern>`, has no contract, and runs with a step record
of its own; its hooks run on the scenario's World and are entries in the
scenario record's `hooks`. [doors.md](doors.md) says what the door takes,
and [migration.md](migration.md) how a suite moves across.

## Types and tooling

`tsc` checks the config and the steps. `nuka init` adds
`rewriteRelativeImportExtensions` to `tsconfig.json` when it names neither
that option nor `allowImportingTsExtensions`, so the `.ts` import names
pass. `"erasableSyntaxOnly": true` and `"verbatimModuleSyntax": true`
make `tsc` refuse what Node cannot strip. Pin packages such as
`playwright` exactly with `npm install -D -E` (as in [Install and command](#install-and-command)).
For moving between nukadoko versions, see [upgrading.md](upgrading.md).

## Not in this engine

`nuka sig` writes RBS for Steep and exists only in the Ruby engine.
