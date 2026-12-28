# nukadoko

[![npm version](https://img.shields.io/npm/v/nukadoko?logo=npm)](https://www.npmjs.com/package/nukadoko)
[![Gem Version](https://img.shields.io/gem/v/nukadoko?logo=rubygems)](https://rubygems.org/gems/nukadoko)

> Implementations are generated now. What checks them cannot be. Typed step contracts checked before anything runs, step records the tool measured, and a run summary that is the evidence, between natural-language acceptance criteria and what actually ran.

nukadoko runs Gherkin scenarios under typed step contracts and writes a tool-measured step record for every execution, keeping acceptance criteria in the language of the people who set them. Every run ends in a Markdown run summary tied to its commit and conditions; with `nuka run --base <ref>`, it also classifies each criterion as new, changed, unchanged, or removed since the base, checks whether new or changed criteria failed against the base's code, and checks whether unchanged criteria still hold under their approved steps. People read the `.feature` and that summary; where approval is recorded stays outside nukadoko.

Two engines implement the same specification and read the same feature files: the Ruby gem ([ruby/README.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.md)) and the TypeScript npm package ([typescript/README.md](https://github.com/meganemura/nukadoko/blob/main/typescript/README.md)). The cases and scenarios in [conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) hold both engines to the same behavior.

[Install](#install) | [Tutorial](docs/tutorial.md) | [Documentation](docs/README.md) | [Docs site](https://meganemura.github.io/nukadoko/)

## Why nukadoko

Code is increasingly produced probabilistically from a prompt. Calling a generated implementation correct requires something fixed *before* it was generated that does not move; otherwise the thing being checked and the thing doing the checking are drawn from the same distribution.

Acceptance criteria are already that fixed thing, written in natural language by the people who decide what the software is for. nukadoko supplies the rigid mapping underneath: typed step contracts checked before execution, declarative `Then` claims that compare declared sources without assertion code, and step records written by the tool rather than reported by an agent.

Gherkin is not what nukadoko protects, only the shared format it builds on with Cucumber's own parser. It replaces untyped glue, opaque `passed` output, and meaningless keywords with contracts and evidence. For the full rationale, agent-first design, and honest limits, see [docs/concepts.md](docs/concepts.md).

## Install

Both engines run the same `nuka` CLI and pass the same conformance suite. Pick the engine matching your project.

**Ruby** (Ruby 3.4 or later). Add the gem to your `Gemfile` and install:

<!-- engine: ruby -->
```ruby
gem "nukadoko", group: :test
```

```sh
bundle install
```

See [ruby/README.md](https://github.com/meganemura/nukadoko/blob/main/ruby/README.md) for gem-specific details, including Rake integration and Rails Hyperdrive companion skill installation.

**TypeScript** (Node 24 or later; loads `.ts` files with Node's type stripping, no loader required). Install as a devDependency:

```sh
npm install -D -E nukadoko
```

Playwright is an optional peer dependency (`^1.61.1`), needed only by steps that use `page` or `request`. Without it, `nuka check` names the step and this install command before anything runs, and every other command works (`page` and `request` are typed `any` until Playwright is installed):

```sh
npm install -D -E playwright@1.63.0
npx playwright install chromium
```

See [typescript/README.md](https://github.com/meganemura/nukadoko/blob/main/typescript/README.md) for package-specific details.

The commands each engine offers, generated from [docs/engines.json](docs/engines.json) and checked against each engine's `--help` in conformance scenarios:

<!-- engines:begin -->
| Command | Ruby | TypeScript |
| --- | --- | --- |
| `nuka init` | yes | yes |
| `nuka scaffold` | yes | yes |
| `nuka check` | yes | yes |
| `nuka run` | yes | yes |
| `nuka report` | yes | yes |
| `nuka verdict` | yes | yes |
| `nuka judge` | yes | yes |
| `nuka steps` | yes | yes |
| `nuka describe` | yes | yes |
| `nuka do` | yes | yes |
| `nuka step` | yes | yes |
| `nuka clean` | yes | yes |
| `nuka skill` | yes | yes |
| `nuka sig` | yes | not in this engine |
<!-- engines:end -->

## Beside your unit tests

Unit tests check functions from the inside. A scenario checks the program from the outside, in sentences a reviewer can read on the pull request. The walkthrough below adds one scenario to a CLI that prints `Hello, <name>!` (`src/cli.rb` in Ruby, `src/cli.ts` in TypeScript). Every output block is copied from a real run.

```sh
nuka init
```

`init` writes the config (`nukadoko.config.rb` or `nukadoko.config.ts`) and `features/steps/`, and adds `.nukadoko/`, `.env`, `.env.*`, and `!.env.example` to `.gitignore`. Engine-specific setup is listed under [Ruby](docs/ruby/reference.md#install-and-command) and [TypeScript](docs/typescript/reference.md#install-and-command).

Scaffold the When step with `--command` (use `src/cli.ts` in TypeScript). It runs the program through nukadoko in a temporary scratch directory, records the process, and returns `exitCode`, `stdout`, and `stderr`:

```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/cli.rb
```

A missing path is refused; omitting the value leaves a TODO that fails until filled in. The scaffold writes:

```ruby
# features/steps/run_greet.rb
class RunGreet < Nukadoko::Step
  CLI = File.expand_path("src/cli.rb")

  description "Run the command under test in an empty scratch directory"
  pattern "I run greet with {name:string}"
  # Give each field a description: `nuka describe` shows it to whoever picks this step.
  args { string :name }
  returns do
    number :exitCode, null: true
    string :stdout
    string :stderr
  end
  # Set this to false when the program changes nothing outside a scratch directory.
  mutates true

  def run(args:, scratch:)
    Nukadoko.run_command(RbConfig.ruby, [CLI, args.name], cwd: scratch.dir)
  end
end
```

```ts
// features/steps/run-greet.ts
import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

const cli = resolve("src/cli.ts");

export default defineStep({
  description: "Run the command under test in an empty scratch directory",
  pattern: "I run greet with {name:string}",
  // Give each field a .describe(): `nuka describe` shows it to whoever picks this step.
  args: z.object({
    name: z.string(),
  }),
  returns: z.object({
    exitCode: z.number().nullable(),
    stdout: z.string(),
    stderr: z.string(),
  }),
  // Set this to false when the program changes nothing outside a scratch directory.
  mutates: true,
  async run({ scratch }, { name }) {
    return await runCommand(process.execPath, [cli, name], { cwd: scratch.dir() });
  },
});
```

Scaffold the Then step from it with `--then --from run-greet.stdout`. `--from` types the `args` field from the When step's `returns`, and `--description` avoids leaving a TODO note:

```sh
nuka scaffold output-says --pattern "the output says {text:string}" --then --from run-greet.stdout --description "The CLI printed exactly this line"
```

A Then step declares a claim instead of writing assertion code. nukadoko compares `stdout` (trimmed by `view: "text"`) against `text` from the feature line, and records both values with their sources:

```ruby
# features/steps/output_says.rb
class OutputSays < Nukadoko::Step
  description "The CLI printed exactly this line"
  pattern "the output says {text:string}"
  # Give each field a description: `nuka describe` shows it to whoever picks this step.
  args do
    string :text
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  # The program ends its output with a newline that the feature line does not show.
  claims [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }]
end
```

```ts
// features/steps/output-says.ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "The CLI printed exactly this line",
  pattern: "the output says {text:string}",
  // Give each field a .describe(): `nuka describe` shows it to whoever picks this step.
  args: z.object({
    text: z.string(),
    stdout: runGreet.returns.shape.stdout,
  }),
  from: {
    stdout: [runGreet, "stdout"],
  },
  // The program ends its output with a newline that the feature line does not show.
  claims: [{ actual: "stdout", view: "text", compare: "equal", expected: "text" }],
});
```

Write the feature:

```gherkin
# features/greet.feature
Feature: greet

  Scenario: greets by name
    When I run greet with "Ada"
    Then the output says "Hello, Ada!"
```

Run it:

```sh
nuka run
```

<details>
<summary>Passing and failing runs with the generated summary</summary>

```text
scenario 1/1  features/greet.feature:4  greets by name
  step 1/2  passed  0.1s  I run greet with "Ada"
  step 2/2  passed  0.0s  the output says "Hello, Ada!"
steps     .nukadoko/runs/run-20261016-123947-b4q6/steps/  2
summary   .nukadoko/runs/run-20261016-123947-b4q6/summary.md
run       .nukadoko/runs/run-20261016-123947-b4q6/run.json
1 scenario: 1 passed, 0 failed  (2s)
```

`nuka run` checks the selected scenarios before executing anything; `nuka check` runs the same check alone in seconds. When a claim fails (here expecting `"Hi, Ada!"`), stderr names both values, their sources, the step record, and the rerun command:

```text
scenario 1/1  features/greet.feature:4  greets by name
  step 1/2  passed  0.1s  I run greet with "Ada"
  step 2/2  failed  0.0s  the output says "Hi, Ada!"
      claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)
      record  .nukadoko/runs/run-20261024-123634-z9t2/steps/step-20261024-123634-s9j0
steps     .nukadoko/runs/run-20261024-123634-z9t2/steps/  2
summary   .nukadoko/runs/run-20261024-123634-z9t2/summary.md
run       .nukadoko/runs/run-20261024-123634-z9t2/run.json
1 scenario: 0 passed, 1 failed  (0s)
failed	scenario-failed	features/greet.feature:4	greets by name: claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)
  do: nuka run features/greet.feature:4
```

The same facts land in `summary.md` (and on the GitHub Actions job summary page automatically):

```text
<!-- nukadoko:run -->
# nukadoko run failed: 1 criterion, 0 held, 1 failed

| verdict | criterion | head default |
| --- | --- | --- |
| failed | `features/greet.feature:4` greets by name | fail@6 |

- `features/greet.feature:4` greets by name: a claim broke at line 6 in default
  - step "the output says "Hi, Ada!"": `claim broken: "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text)`; record `steps/step-20261024-123634-s9j0`

- commit: `e26cf85`
- environment: default
- browser: none launched
- selection: full
- nukadoko: 0.21.0
- run: run-20261024-123634-z9t2
- started 2026-10-24T12:36:34.018Z, finished 2026-10-24T12:36:34.449Z (0s)

## Claims

Each line is one claim of a Then: the actual value and where it came from, how it was compared, the expected value and where it came from, whether it held, and the recorded channel that holds the actual value (`measured: none` when no channel does, or when another channel holds the same number). An expected value an earlier step returned or `observe` read gets the same, as `expected measured`.

- `features/greet.feature:6` the output says "Hi, Ada!"
  - "Hello, Ada!" (from:run-greet@5.stdout as text) equal "Hi, Ada!" (sentence:text) broken; measured: observed.processes[0].stdout of step-20261024-123634-plgs
```

</details>

Commit `features/` and the config; leave `.nukadoko/` ignored. For CI workflows see [docs/ci.md](docs/ci.md), and for HTTP servers and browser apps see [docs/web-app.md](docs/web-app.md).

## How a run is judged

Every run reaches its verdict through three tool-written layers:

1. **Static check before execution.** `nuka run` runs `nuka check` first and stops on any error, such as an undefined step, an ambiguous pattern, or a `from` reading a step that has not run yet. Run `nuka check --codes` for every finding code.
2. **Declarative claims on every `Then`.** A typed `Then` executes no assertion code. nukadoko compares the declared actual value against the expected value and records both values, their sources, and the measured channel (`measured: none` when none holds the value). See [Claims](docs/spec.md#claims).
3. **A verdict table per criterion.** `run.json` and `summary.md` score each criterion across environments. A row is `failed` if a required cell did not pass, `proven` if a control cell (`@with:<switch>`) failed at the `Then` in two runs, or `held` if it passed there too. With `nuka run --base <ref>`, each criterion is also marked `new`, `changed`, `unchanged`, or `removed`: new and changed rows must fail against the base's code to be `proven` (otherwise `unproven`), and unchanged rows whose steps changed must pass under their approved steps (otherwise `moved`). See [Verdicts](docs/spec.md#verdicts).

The process exits `1` when any row is `failed`, `unproven`, or `moved`. `nuka verdict` checks whether the newest run judged the current working tree and left nothing red without starting a new run. To step through a single scenario with a person, run `nuka run <file>:<line> --step` and continue with `nuka step next` or `nuka step stop`. See [docs/running.md](docs/running.md) and [docs/concepts.md](docs/concepts.md).

## Skills for coding agents

nukadoko ships three skills following the [Agent Skills specification](https://agentskills.io/specification):

- **nukadoko**: turns a ticket's acceptance criteria into a `.feature`, steps, and a run summary ready for human review.
- **nukadoko-verification**: backs a project's verification skill with scenarios sharing its control library and reproducing bugs red first.
- **nukadoko-dev-tasks**: composes project steps into short features for chores in a running dev environment ([docs/dev-tasks.md](docs/dev-tasks.md)).

```sh
gh skill install meganemura/nukadoko --all   # all three, on any Agent Skills host
nuka skill path                              # the copy matching your installed version
```

Both the gem and the npm package also ship `llms.txt` (install facts, the loop, commands, and finding codes in one file), named at the end of `nuka --help` and `nuka init`. For agent rules (stopping after three failed repairs, confirming before mutating steps, never editing records) and how agents drive the loop, see [docs/agents.md](docs/agents.md).

## Documentation

Browse the full map in [docs/README.md](docs/README.md) or on the [docs site](https://meganemura.github.io/nukadoko/).

| Topic | Guides |
| --- | --- |
| Start | [concepts](docs/concepts.md), [tutorial](docs/tutorial.md) |
| Write and run | [writing-scenarios](docs/writing-scenarios.md), [layout](docs/layout.md), [web-app](docs/web-app.md), [running](docs/running.md), [reports](docs/reports.md), [ci](docs/ci.md), [dev-tasks](docs/dev-tasks.md), [agents](docs/agents.md), [commands](docs/commands.md) |
| Migrate | [migrating](docs/migrating.md), [ruby/migration](docs/ruby/migration.md), [typescript/doors](docs/typescript/doors.md), [typescript/migration](docs/typescript/migration.md), [typescript/migration-playwright-test](docs/typescript/migration-playwright-test.md) |
| Engines | [ruby/reference](docs/ruby/reference.md) ([README](https://github.com/meganemura/nukadoko/blob/main/ruby/README.md), [CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md)), [typescript/reference](docs/typescript/reference.md) ([README](https://github.com/meganemura/nukadoko/blob/main/typescript/README.md), [CHANGELOG](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md)), [typescript/upgrading](docs/typescript/upgrading.md), [conformance](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md) |
| Reference | [intent](docs/intent.md), [execution-events](docs/execution-events.md), [spec](docs/spec.md) |

## Status

**0.x.** The public API can change in any release until 1.0 (across the whole 0.x range, not only 0.1).

Both the Ruby and TypeScript engines read the same feature files and pass every case and scenario in [conformance/](https://github.com/meganemura/nukadoko/blob/main/conformance/README.md). Implemented today: typed steps, step records, claims and verdict tables, environments with conditions and controls, `--base`, secrets, compat migration doors, Allure and cucumber-messages output via `nuka report`, Markdown run summaries, `--step` walks, `nuka check` notes, and three agent skills. Not implemented: an AI-assisted glue converter. See the [roadmap](docs/spec.md#roadmap).

## License

[MIT](LICENSE)

---

[Japanese](README.ja.md)
