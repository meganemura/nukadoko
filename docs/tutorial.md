# Your first scenario

This tutorial starts in an empty directory and ends with a scenario that
runs green. It works for a Ruby project and for a TypeScript project. Where
the two engines differ, the tutorial shows each one under its own label.

## What you will build

You will test `greet`, a small command line program. `greet Ada` prints
`Hello, Ada!` and exits with 0. `greet` with no name prints
`greet: a name is required` to stderr and exits with 1.

You will write two scenarios, one for each case. A scenario is a list of
lines in a feature file. A step is the code behind one line. A step can
run the program, or it can make claims. A claim compares a value that the
run measured with a value that the line gives, and nukadoko checks it.

You will take the scenarios through the loop that every nukadoko project
uses:

1. `nuka init` writes the configuration.
2. You write the program and the feature file.
3. `nuka check` finds what is missing before anything runs.
4. `nuka scaffold` writes the missing steps.
5. `nuka run` runs the scenarios.
6. You read what the run left in `.nukadoko/runs/`.

You need one of these:

- Ruby 3.4 or later, with Bundler.
- Node 22.18 or later on the 22 line, or Node 23.6 or later.

Every output block below is copied from a real run in an empty directory,
with nukadoko 0.29.0 (npm) and 0.6.0 (gem). Run IDs, times, and
temporary paths differ on your machine.

## Install

Make a new, empty directory and go into it.

In a Ruby project, add nukadoko to the `test` group of a `Gemfile`, then
install it:

<!-- engine: ruby -->
```ruby
source "https://rubygems.org"

gem "nukadoko", group: :test
```

<!-- engine: ruby -->
```sh
bundle install
```

In a TypeScript project, make a `package.json` with `"type": "module"`,
then install nukadoko as a devDependency, pinned to one exact version:

<!-- engine: typescript -->
```sh
npm init -y
npm pkg set type=module
npm install -D -E nukadoko
```

In this guide, `nuka` means the launcher of your engine. Each command
`nuka <arguments>` below is one of these in a real project:

<!-- engine: ruby -->
```sh
bundle exec nuka init
```

<!-- engine: typescript -->
```sh
npx nuka init
```

The next section runs this command. If you add nukadoko to a TypeScript
project that already has code and tests, read
[Adding nukadoko to an existing project](typescript/adopting.md)
after this tutorial.

## Run nuka init

Run `nuka init` in the project directory. It writes a configuration file
and the `features/steps/` directory. It adds `.nukadoko/` and the `.env`
entries (`.env`, `.env.*`, and `!.env.example`) to `.gitignore`. The two
engines print different lines.

In a Ruby project:

<!-- engine: ruby -->
```text
next: read <gem directory>/llms.txt, written for an agent: the loop, every command, and every finding code; its Ruby section is how a Ruby step is written
nukadoko.config.rb
features/steps
.gitignore
```

The `next:` line names a file inside the installed gem. In a TypeScript
project:

<!-- engine: typescript -->
```text
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

Here `nuka init` also adds a `test:scenarios` script to `package.json`.

The configuration file holds the settings of the project, for example a
program to start before the scenarios run. It holds only a comment for
now, and this CLI project needs no settings. [Project layout](layout.md)
tells where each file goes.

## Write the program and the feature

Write the program under test first. A Ruby reader writes `src/greet.rb`,
and a TypeScript reader writes `src/greet.ts`:

```ruby
# greet: print a greeting for the name given as the first argument.
name = ARGV[0]
if name.nil? || name.empty?
  warn "greet: a name is required"
  exit 1
end
puts "Hello, #{name}!"
```

```ts
// greet: print a greeting for the name given as the first argument.
const name = process.argv[2];
if (!name) {
  process.stderr.write("greet: a name is required\n");
  process.exit(1);
}
process.stdout.write(`Hello, ${name}!\n`);
```

Then write `features/greet.feature`. This file is the same for both
engines:

```gherkin
Feature: greet says hello

  Scenario: greets by name
    When I run greet with "Ada"
    Then it exits with 0
    And the output is "Hello, Ada!"

  Scenario: no name is an error
    When I run greet with ""
    Then it exits with 1
    And the error says "greet: a name is required"
```

Each scenario has one `When` line that acts and two `Then` lines that
make claims about the result.

## Check it

Run `nuka check`. It reads the feature files and the step files, and it
runs nothing. It prints six findings, one for each step line. Both
engines print the same text. These are the first two, and the other four
have the same shape:

```text
error	undefined-step	features/greet.feature:4	No step definition matches "I run greet with "Ada""
  do: nuka scaffold --feature features/greet.feature
error	undefined-step	features/greet.feature:5	No step definition matches "it exits with 0"
  do: nuka scaffold --feature features/greet.feature
```

The command exits with 1. Each finding has a severity, a code, a place,
and a message. The `do:` line under it is a command that fixes it.

The `do:` command writes one stub for each step that the lines need: four
stubs for six lines. A stub has a pattern but no body, so you must write
each body by hand. Its `next:` lines show how to write a stub again with
more options. The next section uses those options to write complete steps.

## Scaffold the steps

Run these four commands. The first command names the program, so it is
different in each engine:

<!-- engine: ruby -->
```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/greet.rb --argv name
```

<!-- engine: typescript -->
```sh
nuka scaffold run-greet --pattern "I run greet with {name:string}" --command src/greet.ts --argv name
```

The other three commands are the same in both engines:

```sh
nuka scaffold exits-with --pattern "it exits with {code:int}" --then --from run-greet.exitCode
nuka scaffold output-is --pattern "the output is {text:string}" --then --from run-greet.stdout
nuka scaffold error-says --pattern "the error says {text:string}" --then --from run-greet.stderr
```

Each command prints the path of the file it wrote, for example
`features/steps/run_greet.rb` or `features/steps/run-greet.ts`.

- `--command <entry point>` writes a step that runs the program in a new,
  empty scratch directory and returns `exitCode`, `stdout`, and `stderr`.
- `--argv <key>` splits the capture with that name on whitespace into the
  program's arguments.
- `--then` writes a step for a `Then` line: it makes claims and runs no
  code of its own.
- `--from <step>.<key>` fills an argument from a value that an earlier step
  returned. With `--then` and one capture, the claim compares the two.

The first command writes `run-greet`, the step that runs `greet`.
[Clean up the notes](#clean-up-the-notes) shows it after you edit it.
The third command writes `output-is`, shown below. It has no code that
asserts. It declares one claim: the `stdout` of `run-greet`, read as
text, is equal to the `text` capture of the line.

```ruby
# frozen_string_literal: true

class OutputIs < Nukadoko::Step
  description "TODO: describe output-is"
  pattern "the output is {text:string}"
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
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  description: "TODO: describe output-is",
  pattern: "the output is {text:string}",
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

The `text` view removes the whitespace at the end of the value, including
the final newline. So `"Hello, Ada!\n"` is equal to `"Hello, Ada!"`. For
the full set of claim fields, read [Claims](spec.md#claims). For `from`,
read [Chaining steps](spec.md#chaining-steps).

## Run it

Run `nuka run`. It checks the steps again, then runs every scenario:

```text
scenario 1/2  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  passed  0.0s  the output is "Hello, Ada!"
scenario 2/2  features/greet.feature:8  no name is an error
  step 1/3  passed  0.1s  I run greet with ""
  step 2/3  passed  0.0s  it exits with 1
  step 3/3  passed  0.0s  the error says "greet: a name is required"
steps     .nukadoko/runs/run-20261203-225738-vv3x/steps/  6
summary   .nukadoko/runs/run-20261203-225738-vv3x/summary.md
run       .nukadoko/runs/run-20261203-225738-vv3x/run.json
2 scenarios: 2 passed, 0 failed  (0s)
```

The command exits with 0. The lines mean this:

- A `scenario` line gives the position of the scenario in the run, its
  place in the feature file, and its name.
- A `step` line gives the position of the step in its scenario, its
  status, its duration, and the text of the feature line.
- The `steps`, `summary`, and `run` lines give the paths of the run's
  records. The `steps` line also gives the number of step records.
- The last line gives the totals.

## Read what the run left

Each run writes one directory, `.nukadoko/runs/<run_id>/`. The
`.gitignore` that `nuka init` wrote keeps it out of git. It holds these
files, among others:

- `run.json` is the record of the whole run, for a program to read: the
  verdict, the counts, and one entry for each scenario and step.
- `summary.md` is the same run, for a person to read, for example on a
  pull request.
- `sources.json` holds the text of each feature file as the run read it.
- `steps/` holds one directory for each step that ran. Each one has a
  `record.json` and the files the step produced, such as the program's
  stdout.

This is the start of `summary.md`:

```text
<!-- nukadoko:run -->
# nukadoko run passed: 2 criteria, 2 held

| verdict | criterion | head default |
| --- | --- | --- |
| held | `features/greet.feature:3` greets by name | pass |
| held | `features/greet.feature:8` no name is an error | pass |

- commit: unknown (no git state was readable when the run started)
- environment: default
- browser: none launched
- selection: full
- nukadoko: 0.29.0
- run: run-20261203-225738-vv3x
- started 2026-12-03T22:57:37.878Z, finished 2026-12-03T22:57:38.297Z (0s)
```

The `nukadoko` line gives the version of the engine: this excerpt is from
the npm package, and the gem writes its own version. The `commit` line is
`unknown` because the tutorial directory is not a git repository. In a git
repository, the line names the commit that ran.

Below that, the `## Claims` section of `summary.md` has one line for each
claim:

```text
- `features/greet.feature:6` the output is "Hello, Ada!"
  - "Hello, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada!" (sentence:text) held; measured: observed.processes[0].stdout of step-20261203-225738-o7x8
```

The line gives the source of the actual value (the `stdout` that
`run-greet` returned at line 4), the source of the expected value (the
`text` capture of the sentence), and the step record that holds the
measured value. This is part of that record,
`steps/step-20261203-225738-o7x8/record.json`:

```json
{
  "step": "run-greet",
  "kind": "run",
  "args": {
    "name": "Ada"
  },
  "result": {
    "exitCode": 0,
    "stdout": "Hello, Ada!\n",
    "stderr": ""
  },
  "status": "passed",
  "mutates": true
}
```

The full record also has `observed`: the command line, the working
directory, the exit code, and the duration of each process that the step
started. For every field of each record, read [Records](spec.md#records).

## Make it fail on purpose

Change the expected text in `features/greet.feature`. On line 6, replace
`"Hello, Ada!"` with `"Hello, Ada."`. Then run only the first scenario.
Give the feature file and the line of the scenario:

```sh
nuka run features/greet.feature:3
```

```text
scenario 1/1  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  failed  0.0s  the output is "Hello, Ada."
      claim broken: "Hello, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada." (sentence:text)
      record  .nukadoko/runs/run-20261203-225756-dbl4/steps/step-20261203-225756-6w9w
steps     .nukadoko/runs/run-20261203-225756-dbl4/steps/  3
summary   .nukadoko/runs/run-20261203-225756-dbl4/summary.md
run       .nukadoko/runs/run-20261203-225756-dbl4/run.json
1 scenario: 0 passed, 1 failed  (0s)
failed	scenario-failed	features/greet.feature:3	greets by name: claim broken: "Hello, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada." (sentence:text)
  do: nuka run features/greet.feature:3
```

The command exits with 1. The `claim broken` line shows the actual value
on the left and the expected value on the right. The `record` line names
the step record of the failed step. The last two lines are a finding with
a `do:` line, the command that runs this scenario again.

Now put `"Hello, Ada!"` back on line 6 and run the same command again. The
last line is `1 scenario: 1 passed, 0 failed  (0s)`.

## Clean up the notes

The run is green, but `nuka check` still prints seven notes in each
engine. A note does not make the command fail: `nuka check` exits with 0.
The notes say what a person or an agent that reads the steps cannot learn
yet. There are two kinds:

- `step-description-todo`: a step still has the `TODO` description that
  the scaffold wrote.
- `schema-field-undescribed`: a step has a field with no description.

These are the two notes about `output-is`. The other five notes are of
the same two kinds.

In a Ruby project:

<!-- engine: ruby -->
```text
note	step-description-todo	features/steps/output_is.rb	Step "output-is" still has the description nuka scaffold wrote ("TODO: describe output-is"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
note	schema-field-undescribed	features/steps/output_is.rb	Step "output-is" has schema fields with no description: text, stdout
  fix: Give each field a description, so nuka steps and an agent can say what it means.
```

In a TypeScript project:

<!-- engine: typescript -->
```text
note	step-description-todo	features/steps/output-is.ts	Step "output-is" still has the description nuka scaffold wrote ("TODO: describe output-is"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
note	schema-field-undescribed	features/steps/output-is.ts	Step "output-is" has schema fields with no .describe(): args.text, args.stdout. `nuka describe` can name them but not explain them, which is all an agent choosing between steps has to go on.
  fix: Add a .describe() that says what the field means to each field that the message names.
```

To clear the notes, edit the four step files. Give each step a
description of one sentence, and give each field a description. A field
that `from` copies from `run-greet` gets its description from there.

In `run-greet`, also change two things that are not notes:

- The scaffold wrote a general description ("Run the command under test
  in an empty scratch directory, ..."). Name `greet` in it.
- Set `mutates` to `false`, and remove the comment above it.

This is `run-greet` after the edits:

```ruby
class RunGreet < Nukadoko::Step
  CLI = File.expand_path("src/greet.rb")

  description "Run greet in an empty scratch directory, with name split on whitespace into its arguments"
  pattern "I run greet with {name:string}"
  args { string :name, "The arguments after `greet`, separated by spaces" }
  returns do
    number :exitCode, "The process exit code", null: true
    string :stdout, "Everything greet wrote to stdout"
    string :stderr, "Everything greet wrote to stderr"
  end
  mutates false

  def run(args:, scratch:)
    Nukadoko.run_command(RbConfig.ruby, [CLI, *args.name.split], cwd: scratch.dir)
  end
end
```

```ts
import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

const cli = resolve("src/greet.ts");

export default defineStep({
  description: "Run greet in an empty scratch directory, with name split on whitespace into its arguments",
  pattern: "I run greet with {name:string}",
  args: z.object({
    name: z.string().describe("The arguments after `greet`, separated by spaces"),
  }),
  returns: z.object({
    exitCode: z.number().nullable().describe("The process exit code"),
    stdout: z.string().describe("Everything greet wrote to stdout"),
    stderr: z.string().describe("Everything greet wrote to stderr"),
  }),
  mutates: false,
  async run({ scratch }, { name }) {
    return await runCommand(process.execPath, [cli, ...name.split(/\s+/).filter((part) => part !== "")], { cwd: scratch.dir() });
  },
});
```

`mutates` says whether a step can change state outside its scratch
directory. The scaffold writes `true`, because nukadoko cannot know what
your program does. `greet` only writes to stdout and stderr, so `false`
is correct. Some environments refuse a step that mutates; read
[Environments and secrets](spec.md#environments-and-secrets).

In the three claim steps, the only edits are the description and the
description of the capture field. This is `exits-with` after the edits:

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

Make the same kind of edit in the other two steps:

- `output-is`: the description "What the greet run wrote to stdout is
  exactly this text", and on `text`, "The expected stdout, without its
  final newline".
- `error-says`: the description "What the greet run wrote to stderr is
  exactly this text", and on `text`, "The expected stderr, without its
  final newline".

Also remove the comment that the scaffold wrote to ask for field
descriptions. Then run `nuka check` again:

```text
ok: no issues found
```

Run `nuka run` one more time. The last line is
`2 scenarios: 2 passed, 0 failed  (0s)`. To see how another person or an
agent sees a step now, run `nuka describe run-greet`. It prints the
description, the patterns, `mutates`, and each field with its description,
as JSON.

## Where to go next

- [Writing scenarios](writing-scenarios.md): how to word feature lines and
  claims for more than one program.
- [Project layout](layout.md): where each file of a nukadoko project goes.
- [Commands](commands.md): every `nuka` command and its options.
- [Ruby reference](ruby/reference.md) and
  [TypeScript reference](typescript/reference.md): how a step is written
  in each engine.
- [CI](ci.md): how to run the scenarios on every pull request.
