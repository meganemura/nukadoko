# Project layout

This page lists the files of a nukadoko project in each engine, and says what to write in each file.
The examples come from two projects, one for each engine.
Each project tests two programs: `greet`, a command line program, and a todo server.

## The tree

You start a project with `nuka init`.
The command has a launcher in front of it, and the launcher is different in each engine:

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

In the rest of this page, `nuka` stands for the command with the launcher of your engine in front of it.

`nuka init` writes the config file and the `features/steps/` directory.
It also adds lines to `.gitignore`: `.nukadoko/`, `.env`, `.env.*`, and `!.env.example`.
It also changes one project file in each engine:

| Engine | What `nuka init` also changes |
| --- | --- |
| Ruby | When the project has a `Rakefile`, `init` adds a `scenarios` task that runs `nuka run`. A project with no `Rakefile` gets no task. |
| TypeScript | `init` adds the `test:scenarios` script (`nuka run`) to `package.json`. When the project has a `tsconfig.json`, `init` adds `features/**/*` and the config file to `include`. It also sets `rewriteRelativeImportExtensions` in `compilerOptions`, unless the file or its `extends` chain already chose that option or `allowImportingTsExtensions`. |

In a TypeScript project, `package.json` can say `"type": "commonjs"`, or have no `type`.
Then `init` writes `nukadoko.config.mts`, and `nuka scaffold` writes `.mts` step files.

The two trees show each project after these actions: `init`, two feature files, eleven step files, one helper, one judgment, and one run.
A judgment is the recorded decision of a reviewer on a value that a step cannot compare by itself ([Judgments](spec.md#judgments)).
Nine of the step files are the steps of the greet and todo cases that CI runs.
The other two are `todo-count-is`, which uses the `todos` fixture of [the config file](#the-config-file), and `greeting-reads-as`, which a reviewer judges.
The comment on each line says who wrote the file.
[What to commit](#what-to-commit) says which files go into git.

<!-- engine: ruby -->
```text
.env                            you (secrets; not committed)
.gitignore                      you, and nuka init adds lines
Gemfile                         you
Gemfile.lock                    Bundler
Rakefile                        you, and nuka init adds a task
nukadoko.config.rb              nuka init, then you
app/server.ts                   the todo server under test (TypeScript; not part of nukadoko)
src/greet.rb                    greet, the program under test
features/greet.feature          you
features/todo.feature           you
features/steps/add_todo.rb      you, or nuka scaffold
features/steps/exits_with.rb
features/steps/run_greet.rb
features/steps/...              (eight more step files)
features/steps/lib/todos.rb     you (a helper, not a step)
judgments/features/greet.feature.json   nuka judge
sig/nukadoko/steps.rbs          nuka sig
.nukadoko/runs/run-20261203-230707-urk6/   nuka run
```

<!-- engine: typescript -->
```text
.env                            you (secrets; not committed)
.gitignore                      you, and nuka init adds lines
package.json                    you, and nuka init adds a script
package-lock.json               npm
nukadoko.config.ts              nuka init, then you
app/server.ts                   the todo server under test (not part of nukadoko)
src/greet.ts                    greet, the program under test
features/greet.feature          you
features/todo.feature           you
features/steps/add-todo.ts      you, or nuka scaffold
features/steps/exits-with.ts
features/steps/run-greet.ts
features/steps/...              (eight more step files)
features/steps/lib/todos.ts     you (a helper, not a step)
judgments/features/greet.feature.json   nuka judge
.nukadoko/runs/run-20261203-230451-w48l/   nuka run
```

In a TypeScript project, a step that uses `page` or `request` needs `playwright` in `devDependencies`.
Without it, `nuka check` reports `playwright-missing` and names the command that installs the correct version:

<!-- engine: typescript -->
```sh
npm install -D -E playwright@1.63.0
```

## The config file

One file holds the config and the program under test: `nukadoko.config.rb` or `nukadoko.config.ts`.
`nuka` reads it from the directory where it runs, never from a parent directory.
This config starts the todo server for each run and loads `.env`.
It also adds one project fixture, `todos`, which uses a helper from `features/steps/lib/`:

```ruby
Nukadoko.config(
  envFiles: [".env"],
  program: -> { { serve: { command: "node app/server.ts --port {port}", ready: "/todos" } } },
)

Nukadoko.fixture(:todos) do |use, request:|
  use.(Todos::Reader.new(request))
end
```

```ts
import { defineConfig, defineFixtures } from "nukadoko";
import { todoTitles } from "./features/steps/lib/todos.ts";

export default defineConfig({
  envFiles: [".env"],
  program: () => ({
    serve: { command: "node app/server.ts --port {port}", ready: "/todos" },
  }),
  fixtures: defineFixtures({
    todos: async ({ request }, use) => {
      await use({ titles: () => todoTitles(request) });
    },
  }),
});
```

This is the helper that the fixture uses.
It reads the titles of the todos from `GET /todos`:

```ruby
# Reads the todo list through the request fixture. Not a step: it defines no Nukadoko::Step class.
module Todos
  Reader = Struct.new(:request) do
    def titles = request.get("/todos").json.map { _1["title"] }
  end
end
```

```ts
// Reads the titles from GET /todos. Not a step: it has no default export.
export interface TodoReader {
  get(url: string): Promise<{ json(): Promise<unknown> }>;
}

export async function todoTitles(request: TodoReader): Promise<string[]> {
  const res = await request.get("/todos");
  const todos = (await res.json()) as Array<{ title: string }>;
  return todos.map((todo) => todo.title);
}
```

A step gets the fixture when it asks for `todos` by name ([Fixtures a step can ask for](writing-scenarios.md#fixtures-a-step-can-ask-for)).
In these projects, the step `todo-count-is` asks for it.
When no step asks for a fixture, `nuka check` reports a note.

| Key | What it holds | Works in the Ruby config |
| --- | --- | --- |
| `program` | how the program under test starts or where it runs, and its environments ([Program](spec.md#program)) | yes |
| `envFiles` | the env files that every environment loads | yes |
| `secrets` | the `public` and `redact` lists, which change how a key is redacted | yes |
| `fixtures` | project fixtures ([Fixtures](spec.md#fixtures)) | as `Nukadoko.fixture` calls |
| `parameterTypes` | custom parameter types for patterns | yes |
| `browser` | Playwright launch options | yes |
| `stepTimeout` | how long the `run` of one step can take, in ms | yes |
| `featuresDir` | the feature files and the step code (default `features`) | no, always `features` |
| `additionalFeatureDirs` | more feature directories that `nuka check` reads and `nuka run` does not run | no |
| `stateDir` | where `nuka` writes at run time (default `.nukadoko`) | no, always `.nukadoko` |
| `retention` | how many runs, and how many days of `nuka do` records, stay | no |
| `browserType` | `chromium`, `firefox`, or `webkit` | no |
| `browserContext`, `requestContext` | options for the browser context and for the `request` fixture | no |
| `showRequests` | experimental: draw each request that a step sends on a traced page | no |
| `judgedView` | keep a view of each open page after a judged reading | no |
| `worldParameters` | the `parameters` of a compat World | no |
| `fixtureTimeout` | the default setup and teardown timeout of a fixture | no |

The TypeScript config accepts every key in the table, and `nuka check` refuses a key that is not in it (`config-invalid`).
The Ruby config ignores a key that it does not read, with no message.
Thus a key marked "no" has no effect in a Ruby project, and a misspelled key has no effect either.

Each key is described in [Environments and secrets](spec.md#environments-and-secrets).
Each engine writes the config in its own way: see [the Ruby configuration](ruby/reference.md#configuration) and [the TypeScript configuration](typescript/reference.md#configuration).

## Feature files

Feature files go in `features/`, the default `featuresDir`.
A feature file holds one `Feature:`, and its scenarios are your acceptance criteria.
`nuka run` with no target runs each feature file under `featuresDir`.
It skips `node_modules` and each directory whose name starts with `.`.

A feature file is the unit that `nuka run --concurrency <n>` gives to a worker.
All the scenarios of one file run in one worker, in order.
Some files share something with other files that nukadoko cannot see, such as one test account or one queue.
Put `@nukadoko:serial` on the `Feature:` line of such a file:

```gherkin
@nukadoko:serial
Feature: Todo list
```

That file then runs while no other file runs ([Scenarios (the scripted path)](spec.md#scenarios-the-scripted-path)).

## Step files

A step file holds one step, and the file name is the step name.
`exits_with.rb` and `exits-with.ts` both define the step `exits-with`.
The Ruby file defines a class whose name is the CamelCase form of the file name: `exits_with.rb` holds `ExitsWith`.
The TypeScript file has the step as its default export.

These two files define the step `exits-with`.
They come from the greet case that CI runs.
The `from` line reads the `exitCode` result of the step `run-greet`, and the claim compares it with the number in the sentence.
[A step's contract](writing-scenarios.md#a-steps-contract) and [Claims](writing-scenarios.md#claims) explain each part.

```ruby
class ExitsWith < Nukadoko::Step
  description "The exit code of the greet run is exactly this"
  pattern "it exits with {code:int}"
  args do
    number :code, "The expected exit code"
    field :exitCode, RunGreet.returns[:exitCode]
  end
  from exitCode: [RunGreet, :exitCode]
  claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "The exit code of the greet run is exactly this",
  pattern: "it exits with {code:int}",
  args: z.object({
    code: z.number().describe("The expected exit code"),
    exitCode: runGreet.returns.shape.exitCode,
  }),
  from: {
    exitCode: [runGreet, "exitCode"],
  },
  claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
});
```

Code that is not a step, such as a client or a parser, goes in `features/steps/lib/`.
Each engine loads the files in a different way.

In the Ruby engine:

- `nuka` loads each `.rb` file under `features/`, helpers in `features/steps/lib/` too.
- A step can use another step class by name (`RunGreet`), in any file order.
- Give a helper module the CamelCase name of its file: `todos.rb` holds `Todos`. Then the config can also use the module by name.

In the TypeScript engine:

- `nuka` imports each `.ts`, `.mts`, `.js`, and `.mjs` file under `featuresDir`.
- A file that has no step as its default export is not a step. `nuka` skips it with no message, so a helper needs no mark.
- A default export that is a copy of a step (not the value that the step definition returned) is refused with a message.
- A step file or the config imports another file by its relative path, with the `.ts` extension.

`nuka scaffold` writes a new step file with the correct name.
`nuka steps` lists the steps that `nuka` found, so a step file that `nuka` skipped is missing from that list.
In the Ruby engine, `nuka sig` writes `sig/nukadoko/steps.rbs` for Steep ([Types and tooling](ruby/reference.md#types-and-tooling)).

## The state directory

`nuka` writes all run-time data in `.nukadoko/`.
`nuka run` runs the scenarios.
`nuka do` runs one step by hand, outside a run.
`nuka report` writes a report of a run, such as Allure results.
This listing is from the Ruby project after one `nuka run`, one `nuka do`, and one `nuka report --format allure`.
The TypeScript project, after the same three commands, has the same files, with other ids.

```text
.nukadoko/do/step-20261203-230708-b08b/record.json
.nukadoko/do/step-20261203-230708-b08b/process-1.stdout.txt
.nukadoko/do/step-20261203-230708-b08b/world/program.log
.nukadoko/export/allure-results/
.nukadoko/runs/run-20261203-230707-urk6/exports
.nukadoko/runs/run-20261203-230707-urk6/run.json
.nukadoko/runs/run-20261203-230707-urk6/sources.json
.nukadoko/runs/run-20261203-230707-urk6/summary.md
.nukadoko/runs/run-20261203-230707-urk6/steps/step-20261203-230707-b621/
.nukadoko/runs/run-20261203-230707-urk6/worlds/default/program.log
```

- `runs/<run_id>/` holds one run: `run.json` (the result), `summary.md` (the run summary), and `sources.json` (the text of each feature file that the run read).
- `runs/<run_id>/steps/<id>/` holds one step record: `record.json` and its evidence, such as `http.jsonl`, `program-log.txt`, a trace, or the output of a process.
- `runs/<run_id>/scenarios/<id>/` holds evidence of one scenario, such as its last screenshot. A scenario that writes no evidence of its own has no directory, so this listing has none.
- `runs/<run_id>/worlds/<environment>/program.log` is the log of the program that the run started.
- `do/<id>/` holds the record of one `nuka do` call.
- `export/` holds what `nuka report` writes. The `exports` file of a run lists those files.

The directory is in `.gitignore`, and it is not for commits.
It is sensitive: traces, and screenshots that a step saves, are not redacted.

The engines remove old data in different ways:

| Engine | After `nuka run` | `nuka clean` |
| --- | --- | --- |
| Ruby | removes nothing; runs and `do/` records stay until you remove them | removes all runs, all `do/` records, and the contents of `export/allure-results/`; keeps every other file under `export/` |
| TypeScript | keeps the newest 20 runs and `nuka do` records of the last 7 days (`retention`), and removes the rest | removes all runs, all `do/` records, the contents of `export/allure-results/`, and each file under `export/` that a run's `exports` file names |

In both engines, `nuka clean` keeps `export/allure-history.jsonl`, and `nuka clean --dry-run` shows the list first.

Judgments are not in the state directory.
`nuka judge` writes them to `judgments/<feature path>.json` at the project root, so retention and `nuka clean` never remove one ([Judgments](spec.md#judgments)).
The full description is in [The state directory](spec.md#the-state-directory).

## What to commit

| Path | Written by | Commit? |
| --- | --- | --- |
| `features/*.feature` | you | yes |
| `features/steps/*` | you, or `nuka scaffold` | yes |
| `features/steps/lib/` | you | yes |
| `nukadoko.config.rb`, `nukadoko.config.ts` | `nuka init`, then you | yes |
| `Gemfile`, `Gemfile.lock` | you and Bundler | yes |
| `package.json`, `package-lock.json` | you and npm; `nuka init` adds `test:scenarios` | yes |
| `Rakefile` | you; `nuka init` adds the `scenarios` task | yes |
| `tsconfig.json` | you; `nuka init` adds to `include` and `compilerOptions` | yes |
| `.gitignore` | you; `nuka init` adds its lines | yes |
| `judgments/` | `nuka judge` | yes, so that review records who judged |
| `sig/nukadoko/steps.rbs` | `nuka sig` | yes, when Steep checks the steps |
| `.env.example` | you | yes |
| `.env`, `.env.*` | you | no |
| `.nukadoko/` | `nuka run`, `nuka do`, `nuka report` | no |

## What goes where

| I want to ... | Write it in |
| --- | --- |
| state a new acceptance criterion | a `Scenario:` in a feature file |
| use a sentence that no step matches yet | a new step file in `features/steps/` (`nuka scaffold` writes one) |
| start my app before the scenarios | `program` in the config ([Program](spec.md#program)) |
| test an app that already runs | `url` in `program` ([A program nukadoko does not start](spec.md#a-program-nukadoko-does-not-start)) |
| read a secret | an env file in `envFiles`, read with the `requireEnv` fixture ([Environments and secrets](spec.md#environments-and-secrets)) |
| keep a secret out of git | `.env`, which is gitignored; put the key names in `.env.example` |
| share a client or a login between steps | a project fixture in the config ([Fixtures](spec.md#fixtures)) |
| share code that is not a step | a helper in `features/steps/lib/` |
| run a feature file while no other file runs | `@nukadoko:serial` on its `Feature:` line |
| keep a reviewer's decision on a value | `nuka judge`, which writes `judgments/` ([Judgments](spec.md#judgments)) |
| check the step types with a type checker | `nuka sig`, which writes `sig/nukadoko/steps.rbs` (Ruby only) |
| start the scenarios from Rake or npm | the `scenarios` task or the `test:scenarios` script that `nuka init` adds |

In the Ruby engine, the `requireEnv` fixture has the name `require_env` ([Fixtures](ruby/reference.md#fixtures)).
