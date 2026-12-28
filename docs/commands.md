# Commands

## Overview

Each engine installs one command, `nuka`. The commands and the flags are almost the same in both engines, and the launcher is different. Where one engine does a thing differently, this page says so.

In a Ruby project, run `nuka` through Bundler. `nuka init` adds a `scenarios` task to a Rakefile that does not have one, and that task runs `nuka run` through Bundler:

<!-- engine: ruby -->
```sh
bundle exec nuka check
rake scenarios
```

In a TypeScript project, run `nuka` through npx. `nuka init` adds a `test:scenarios` script to `package.json`, and that script runs `nuka run`:

<!-- engine: typescript -->
```sh
npx nuka check
npm run test:scenarios
```

The rest of this page writes `nuka` without the launcher.

`nuka --help` lists every command. `nuka <command> --help` prints the usage of one command, what it is for, and each flag it reads. `nuka step` is the exception: its flags are on its subcommands (`nuka step wait --help`, `nuka step next --help`, and `nuka step stop --help`) and in the table of [nuka step](#nuka-step).

A feature file holds scenarios in plain words. Each line of a scenario is a step, and a step file holds the code that does what the line says. A run does the steps of each scenario. It keeps a record of each step, the step record. It also writes a short report of the run, the run summary. [Intent](intent.md) says why nukadoko works this way.

An environment is one variant of the program under test, such as a server with a feature turned on. The config declares the environments, and [Environments](spec.md#environments) gives the rules. A control is a run of a scenario in an environment where the conditions of the scenario do not hold. A control never makes the run fail. When a Then fails in a control, the scenario can see the difference. [Verdicts](spec.md#verdicts) gives the rules.

When a command takes `--json`, it prints one JSON document on stdout, the envelope, and nothing on stderr. [The envelope](spec.md#the-envelope) gives its fields. The exit codes of all commands are in [Streams and exit codes](spec.md#streams-and-exit-codes).

If this is the first page you read, start from one of these pages:

- [Your first scenario](tutorial.md) starts in an empty directory and runs the whole loop to a green scenario.
- [Concepts](concepts.md) explains the model behind feature files, contracts, records, and verdicts.
- [Project layout](layout.md) lists the files of a project and says what to write in each file.
- [Writing scenarios and steps](writing-scenarios.md) shows how to write a feature file and the steps behind it.
- [Testing a web app](web-app.md) shows how to start the program under test and drive a server or a browser page.
- [Running and CI](running.md) covers selecting scenarios, concurrency, environments, and `--base`.
- [Reports](reports.md) covers `summary.md`, Markdown, Allure results, and cucumber-messages output.

The table follows the loop: set up a project, write steps, check them, run the scenarios, and read the result.

| Command | Use it when |
| --- | --- |
| `nuka init` | You start nukadoko in a project. |
| `nuka scaffold` | A feature line has no step, or you want a new step file. |
| `nuka check` | You changed a feature file, a step, or the config, and you want to know what is wrong before anything runs. |
| `nuka run` | You want to run the scenarios and get step records and a run summary. |
| `nuka report` | You want a finished run again as Markdown, Allure results, or a cucumber-messages stream. |
| `nuka verdict` | You want to know if the newest run is still true for the files as they are now, or if you changed a file after it. |
| `nuka judge` | A Then line asks a person or an agent to judge a value, and you want to see the values or record the judgment. |
| `nuka steps` | You want the list of steps that exist before you write a feature line. |
| `nuka describe` | You want the full contract of one step. |
| `nuka do` | You want to try one step by itself, with no feature file and no scenario, and see its step record. |
| `nuka step` | A run that you started with [`nuka run --step`](#nuka-run) waits after each step, and you want to tell it to go on or to stop. |
| `nuka clean` | You want to remove old runs and exports from `.nukadoko/`, the directory where nukadoko keeps them. |
| `nuka skill` | You want the path of the agent skills that ship with this version. |
| `nuka sig` | (Ruby only) You use Steep and want the RBS types of each step. |

`nuka sig` is in the Ruby engine only.

## nuka init

### Synopsis

```text
nuka init [--allure]
```

### What it does

`nuka init` sets up a project for nukadoko. It writes the config file, the empty `features/steps/` directory, and the `.gitignore` entries. It also adds a command that runs the scenarios: a Rake task or an npm script. Then it does the same check as `nuka check`. Its last stderr line names `llms.txt`. This file is in the installed package, and it tells an agent how to use nukadoko. When the config file already exists, `nuka init` refuses and writes nothing.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--allure` | Also write `allurerc.mjs` and an empty `.nukadoko/export/allure-results/` for `nuka report --format allure`. An `allurerc.*` already at the root is kept, and stderr says so. | off |

### Writes

- The config file: `nukadoko.config.rb` in Ruby. In TypeScript, `nukadoko.config.ts` when `package.json` has `"type": "module"`, and `nukadoko.config.mts` when it does not. With `.mts`, a note on stderr says to write the step files as `.mts` too.
- `features/steps/`, empty.
- `.gitignore`: the lines `.nukadoko/`, `.env`, `.env.*`, and `!.env.example`.
- Ruby: a `scenarios` task in `Rakefile`, when a Rakefile exists and has no such task. With no Rakefile, no Rakefile is written.
- TypeScript: a `test:scenarios` script in `package.json` unless one exists.
- TypeScript, when `tsconfig.json` exists: the steps and the config in its `include` when it leaves them out, and `"rewriteRelativeImportExtensions": true` in its `compilerOptions` when neither that option nor `allowImportingTsExtensions` is set in the file or in a file it extends. When `nuka init` changes `tsconfig.json`, stdout lists it too.
- With `--allure`: `allurerc.mjs` and `.nukadoko/export/allure-results/`.

### Exit codes

- `0`: the project is set up and the self-check passed.
- `1`: the self-check failed. In the TypeScript engine, a step file in `features/steps/` that does not import fails it with `step-file-import-failed`. The files are written first.
- `2`: refused, and nothing was written. For example, the config file exists (`config-exists`).

### Example

In a new TypeScript project whose `package.json` has `"type": "module"` (`npm pkg set type=module` sets it) and that has no `tsconfig.json`:

<!-- engine: typescript -->
```text
$ npx nuka init
nukadoko.config.ts
features/steps
.gitignore
package.json
next: read node_modules/nukadoko/llms.txt, written for an agent: the loop, every command, and every finding code
```

In a new Ruby project with a Gemfile and an empty Rakefile, stdout holds:

<!-- engine: ruby -->
```text
$ bundle exec nuka init
nukadoko.config.rb
features/steps
.gitignore
Rakefile
```

stdout holds the paths that `nuka init` wrote. The `next:` line is on stderr. In Ruby, it names the `llms.txt` of the installed gem.

### Common mistakes

- You run `nuka init` again in a project that has a config. It refuses with `config-exists`:

  ```text
  refused	config-exists	-	Refusing to init: /path/to/project/nukadoko.config.ts already exists; nothing was written
    fix: Edit the config file that exists, or delete it to start again.
    do: nuka check
  ```

- A step file in `features/steps/` has an import that does not resolve. In the TypeScript engine the self-check reports `step-file-import-failed` and exits 1. Correct the import, then run `nuka check`.

The full text: [CLI summary](spec.md#cli-summary).

## nuka scaffold

### Synopsis

```text
nuka scaffold <name> [--pattern <text>] [--then | --command [<entry point>] [--cwd <key>] [--argv <key>] | --request "<METHOD> <path>" [--body <key>]] [--from <step>.<key>]... [--description <text>] [--replace]
nuka scaffold --feature <path>
```

### What it does

`nuka scaffold` writes a typed step file. The step fails with "not implemented" until you write its body, so a stub never passes by accident. `--pattern` sets the line the step matches, and each `{key:type}` capture becomes an args field. `--then`, `--command`, `--request`, and `--from` write a complete step for common cases, so that no edit is necessary. `--feature` writes one stub for each line of a feature file that no step matches, with the pattern read from the line.

### Flags

The positional `<name>` is the step name in kebab-case. It becomes the file name: `features/steps/<name>.ts`, or `features/steps/<name>.rb` with dashes changed to underscores. Leave it out with `--feature`.

| Flag | Meaning | Default |
| --- | --- | --- |
| `--feature <path>` | A feature file or a directory of them. Write one stub for each line that `nuka check` reports as `undefined-step`. Give no name and no other flag with it: TypeScript refuses them with `invalid-arguments`, and Ruby ignores them. | none |
| `--pattern <text>` | The feature line text that the step matches. Each `{key:type}` capture becomes an args field. | none |
| `--then` | Write a claim step for a Then line: claims in place of a run, against a value the line states. | off |
| `--command [<entry point>]` | Write a When step that runs a program in a scratch directory and returns `exitCode`, `stdout`, and `stderr`. The entry point must be a file, relative to the directory `nuka` runs in, or an absolute path, which the step keeps as given. Without an entry point, the step holds a TODO and refuses to run. | none |
| `--cwd <key>` | With `--command`: run the program in the directory that this args key holds. | the scratch directory |
| `--argv <key>` | With `--command`: split this string capture into program arguments on whitespace. | none |
| `--request "<METHOD> <path>"` | Write a When step that sends one HTTP request and returns `status` and `body`. | none |
| `--body <key>` | With `--request`: send this args key as the request data. | none |
| `--from <step>.<key>` | Fill an args key from a value that an earlier step returns. Repeatable. With `--then` and one stated value, the claim compares the two. | none |
| `--description <text>` | The step's description. Without it, `--command` and `--request` write one, and other forms write a TODO that `nuka check` notes as `step-description-todo`. | a TODO |
| `--replace` | Overwrite the step file while it is still, byte for byte, what scaffold writes. Any other file is refused. | off |

### Writes

One step file in `features/steps/` for each step. With `--feature`, one file for each new pattern. stdout holds each path written. With `--feature`, stderr holds a `next:` line and, for each stub, the `nuka scaffold` command that writes it again with `--replace`. It can also hold `note:` lines. Lines of the same form in the same position (Given, When, or Then) share one stub. When a capture would also match a line that states a different value, the stub's pattern is the line as written, with no capture, and a note says so. A Then line that states no value gets no stub, and a note asks you to state the value in the line.

### Exit codes

- `0`: the step files are written.
- `2`: refused, and nothing was written. Examples: the file exists, a `--from` step does not return the key, or `--then` gets a line that states no value.

### Example

In the greet project, when only the `run-greet` step exists, scaffold the three Then lines from the feature file. This writes stubs with names from the lines. The [tutorial](tutorial.md#scaffold-the-steps) names its steps `exits-with`, `output-is`, and `error-says` instead, and the `nuka check` example below uses the tutorial's steps.

```text
$ nuka scaffold --feature features/greet.feature
features/steps/it-exits-with.ts
features/steps/the-output-is.ts
features/steps/the-error-says.ts
next: redo a stub in place with its line below, adding --command, --request, --from, or --description; --replace overwrites the stub while nobody has edited it:
  nuka scaffold it-exits-with --pattern 'it exits with {value:int}' --then --replace
  nuka scaffold the-output-is --pattern 'the output is {value:string}' --then --replace
  nuka scaffold the-error-says --pattern 'the error says {value:string}' --then --replace
```

The Ruby engine prints the same lines and writes `it_exits_with.rb`, `the_output_is.rb`, and `the_error_says.rb`. The tutorial uses `--command`, `--then`, and `--from` to write the complete greet steps.

### Common mistakes

- The step file exists. Scaffold refuses with `file-exists`. When scaffold wrote the file and nobody edited it, the `do:` line is the same command with `--replace`:

  ```text
  refused	file-exists	-	Refusing to scaffold: features/steps/run-greet.ts already exists, and it still holds what scaffold wrote
    fix: Pass --replace if scaffold wrote the file and nobody edited it, or delete the file.
    do: nuka scaffold run-greet --pattern 'I run greet with {name:string}' --command src/greet.ts --argv name --replace
  ```

- `--from` names a key that the step does not return. Scaffold refuses with `step-inputs-invalid` and names the keys it does return. This is the TypeScript output; Ruby names `run_greet.rb` in the `fix:` line:

  ```text
  refused	step-inputs-invalid	-	Refusing to scaffold: run-greet does not return "status"; its keys are exitCode, stdout, stderr
    fix: Add "status" to returns in features/steps/run-greet.ts and return status from its run().
    do: nuka scaffold x --pattern 'it is {value:int}' --then --from run-greet.status
  ```

- `--then` gets a pattern with no capture and no word that states a value, such as `it is done`. Scaffold refuses with `invalid-value`. Capture the value in `--pattern`, such as `the count is {count:int}`.

The full text: [CLI summary](spec.md#cli-summary).

## nuka check

### Synopsis

```text
nuka check [<feature|dir>...] [--json] [--fail-on <code>]... [--env <name>]...
nuka check --codes [--json]
```

### What it does

`nuka check` reads the feature files, the step files, and the config, and runs nothing. It reports each problem that it can find before a run. For example, a line that no step matches, or a line that two steps match. Each finding has a severity (`error`, `warning`, or `note`), a code, a place, a message, and a `fix:` or `do:` line. With no target, it checks every feature under the features directory and adds notes, such as a step that no feature line uses. `nuka run` does the same check before it runs. [Checks and notes](spec.md#checks-and-notes) has the rules.

### Flags

The positional targets are feature files or directories, selected as `nuka run` selects them. A `:line` suffix is refused, because check reads whole files.

| Flag | Meaning | Default |
| --- | --- | --- |
| `--json` | Print the envelope with `findings` and `fail_on_hits`. | off |
| `--fail-on <code>` | Exit 1 when a finding with this code is reported. The finding keeps its severity. Repeatable, or comma-separated. | none |
| `--codes` | List every finding code with a one-line description, instead of checking the project. | off |
| `--env <name>` | Check as a `nuka run` with the same `--env` flags runs. Repeatable. | every environment that declares conditions, or `default` |

To see every code, run `nuka check --codes`.

### Writes

Nothing.

### Exit codes

- `0`: no error. Warnings and notes do not change the exit code.
- `1`: at least one error, or a finding whose code `--fail-on` names.
- `2`: refused. Examples: a `:line` target, an unknown `--fail-on` code. In TypeScript, a config that does not load is refused with `config-invalid`. In Ruby, a config file that raises an error stops the command with a Ruby backtrace and exit 1.

### Example

In the greet project of the tutorial, the steps are complete, and the check finds no error. In TypeScript, a check with a target prints:

<!-- engine: typescript -->
```text
$ npx nuka check features/greet.feature
ok: no issues found
```

In Ruby, the same check also prints a `schema-field-undescribed` note for each step whose fields have no description, and exits 0.

Without a target, the check also reports notes in both engines. The greet steps still have the descriptions that scaffold wrote, so `--fail-on` can make those notes fail the check:

<!-- engine: typescript -->
```text
$ npx nuka check --fail-on step-description-todo
note	step-description-todo	features/steps/error-says.ts	Step "error-says" still has the description nuka scaffold wrote ("TODO: describe error-says"); nuka steps and nuka describe show it to whoever picks a step, so say what the step does.
  fix: Replace the description with one sentence that says what the step does.
...
fail-on: step-description-todo reported 3 findings
```

The `...` stands for the other notes. The command exits 1. The `fail-on:` line is on stderr. The Ruby engine prints the same `step-description-todo` notes with `.rb` file names, and its `schema-field-undescribed` notes have a different text.

### Common mistakes

These examples use the tally project of [Writing scenarios and steps](writing-scenarios.md): `run-tally` matches `I run tally with {argv:string}`, and `exits-with` takes `exitCode` from `run-tally`. Each finding names its code, the file (and the line when there is one), and a `fix:` or `do:` line. Each check exits 1.

The first two mistakes are in this `features/mistakes.feature`. The Then on line 5 reads the exit code before the program runs. The value on line 6 has no quotes. Line 7 runs the program in Then position:

```gherkin
Feature: three mistakes

  Scenario: a file that cannot be read
    Given an empty directory
    Then it exits with 2
    When I run tally with missing.csv
    Then I run tally with "missing.csv"
```

- A value on a feature line has no quotes, such as line 6. No step matches the line, and check reports `undefined-step`. The TypeScript engine says where the quotes go:

  <!-- engine: typescript -->
  ```text
  error	undefined-step	features/mistakes.feature:6	No step definition matches "I run tally with missing.csv"; step "run-tally" with pattern "I run tally with {argv:string}" takes a quoted value at this position, as a {...:string} parameter
    fix: Rewrite line 6 of features/mistakes.feature as: When I run tally with "missing.csv"
  ```

  The Ruby text is different. It does not say where the quotes go, and it gives `do: nuka scaffold --feature features/mistakes.feature` in place of the `fix:` line.

- A Then line reads a value before the When line that makes it, such as line 5. The line that runs `run-tally` with a quoted value is line 7, after line 5. Check reports `from-order-violation`. Both engines print this text:

  ```text
  error	from-order-violation	features/mistakes.feature:5	Step "exits-with"'s from.exitCode needs step "run-tally" to have already run earlier in this scenario, but "run-tally" is bound in this scenario, but only at or after this line, never before it. This line would fail args validation with certainty
    fix: Put a line that runs step "run-tally" earlier in the scenario. Or, if a step that an earlier line runs returns exitCode, list that step as another [step, "exitCode"] candidate in from.exitCode of step "exits-with".
  ```

  Line 7 is a related mistake. It runs a program in Then position, so check also reports `then-without-claims` for it.

- A capture in a step's pattern has a name that is not an args key, such as `{argb:string}` where the key is `argv`. This mistake is in the step file `features/steps/run-tally.ts` (`run_tally.rb` in Ruby). Check reports `unknown-capture-key` on the step file. No capture fills `argv` now, so check also reports `unfillable-required-key` on each feature line that the step matches:

  <!-- engine: typescript -->
  ```text
  error	unknown-capture-key	features/steps/run-tally.ts	Step "run-tally" pattern "I run tally with {argb:string}" binds key "argb", which is not a key of its args schema
    fix: Rename the capture to a key of the args schema, or add the key to the schema.
  ```

  The Ruby text is the same, but the place also gives the line of `run`: `features/steps/run_tally.rb:17`.

The full text: [CLI summary](spec.md#cli-summary).

## nuka run

### Synopsis

```text
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--order file|shuffled[:<seed>]] [--repeat <n>] [--concurrency <n>] [--proof-runs <n>] [--base <git ref>] [--step] [--headed] [--records] [--json]
```

### What it does

`nuka run` checks the selected scenarios first. An error stops the run before anything runs. Then `nuka run` starts the program under test for each environment. It runs each selected scenario and writes one step record for each step. stderr shows the progress, the paths that the run wrote, and a summary line. Each failed scenario gets a line with a `do:` command that runs it again. Every run writes `run.json` and a Markdown summary. [Verdicts](spec.md#verdicts) tells how the run decides each verdict, with the controls and the proof runs. [Environments](spec.md#environments) tells how to declare the environments.

### Flags

The positional targets are feature files, `file:line` for one scenario, or directories. With no target, the run uses the features directory. A `:line` on a directory is refused.

| Flag | Meaning | Default |
| --- | --- | --- |
| `--no-check` | Skip the check before the run, to run a scenario that check refuses. | the check runs |
| `--env <name>` | Run in this environment of the program. Repeat it to run each scenario once in each. | every environment that declares conditions, or `default` |
| `--tag <expression>` | Run only scenarios whose tags meet `@name` or `not @name`. Repeat it, and a scenario must meet every one. | all scenarios |
| `--order file\|shuffled[:<seed>]` | The order of the feature files and of each file's scenarios. `shuffled` draws a seed; `shuffled:<seed>` repeats an order. See [Order](spec.md#order). | `file` |
| `--repeat <n>` | Run every selected scenario n times in this run. | `1` |
| `--concurrency <n>` | Run n worker processes, one whole feature file each. A file tagged `@nukadoko:serial` runs alone. | `1` |
| `--proof-runs <n>` | How many times a control must break the same claim before it proves the scenario. | `2` |
| `--base <git ref>` | Compare each scenario with the commit that the ref names. New and changed scenarios also run against the base code. | none |
| `--step` | Pause after each step of one scenario until `nuka step` answers. See [A walk with a person](spec.md#a-walk-with-a-person). | off |
| `--headed` | Open the browser that `nuka run` launches for the steps in a window (Playwright's `headless: false`, over the config's browser options), so that a person can watch. It works with or without `--step`. A walk cannot change its browser after the browser opened, so pass it with `--step` from the start. | the config's `headless`, else headless |
| `--records` | Print each scenario's `run.json` entry on stdout as one JSON line when the scenario ends. | stdout stays empty |
| `--json` | Print `run.json` on stdout as one document, and nothing on stderr. | off |

### Writes

- `.nukadoko/runs/<run_id>/`: `run.json`, `summary.md`, `sources.json`, and `steps/<step id>/record.json` with the files that each step captured.
- `systems/<environment>/<service>/` in the run directory when the config has a program, with each service's `program.log`. Ruby writes `systems/<environment>/` also when there is no program.
- With `--step`, a screenshot and an ARIA snapshot of each open page under `pauses/<n>/` of the run directory, and each answer of `nuka step` in `answers/<n>.json`.
- With `--headed`, `"headed": true` in `run.json`, and the summary's browser line says `headed`.
- TypeScript: the summary is also appended to `$GITHUB_STEP_SUMMARY` when that variable is set.

A run writes no Allure results and no messages stream. [`nuka report`](#nuka-report) makes them from a finished run.

### Exit codes

- `0`: every selected scenario passed.
- `1`: a scenario failed, or `--tag` left out every scenario (`nothing-selected`). With `--base`, or with a control that does not prove its scenario, the run also exits 1 when a criterion is failed, unproven (`criterion-unproven`), or moved, even when every scenario passed.
- `2`: refused, and nothing ran. Examples: an error from the check (`check-errors`), a target that does not exist, an unknown environment, `--repeat 0`, `--headed` on Linux with no display (`headed-no-display`).
- `130`: the run stopped on SIGINT (Ctrl-C). Other signals give 128 plus the signal number.

### Example

```text
$ nuka run
scenario 1/2  features/greet.feature:3  greets by name
  step 1/3  passed  0.1s  I run greet with "Ada"
  step 2/3  passed  0.0s  it exits with 0
  step 3/3  passed  0.0s  the output is "Hello, Ada!"
scenario 2/2  features/greet.feature:8  no name is an error
  step 1/3  passed  0.1s  I run greet with ""
  step 2/3  passed  0.0s  it exits with 1
  step 3/3  passed  0.0s  the error says "greet: a name is required"
steps     .nukadoko/runs/run-20261203-230449-c1v6/steps/  6
summary   .nukadoko/runs/run-20261203-230449-c1v6/summary.md
run       .nukadoko/runs/run-20261203-230449-c1v6/run.json
2 scenarios: 2 passed, 0 failed  (0s)
```

When `greet` prints `Hi, Ada!` in place of `Hello, Ada!`, the claim breaks, and the run exits 1 and ends with:

```text
failed	scenario-failed	features/greet.feature:3	greets by name: claim broken: "Hi, Ada!" (from:run-greet@4.stdout as text) equal "Hello, Ada!" (sentence:text)
  do: nuka run features/greet.feature:3
```

### Common mistakes

- The check finds an error, such as an `undefined-step`. The run prints the finding, refuses with `check-errors`, and runs nothing. Correct the error, or pass `--no-check` to run anyway.
- You pass `--step` with a target that selects more than one scenario. The run refuses with `step-needs-one-scenario`, and its `do:` line names one scenario, such as `nuka run features/greet.feature:3 --step`.
- You put `:line` on a directory, such as `features:3`. The run refuses with `line-on-directory`.
- You pass `--headed` on Linux with no `DISPLAY` and no `WAYLAND_DISPLAY`, such as in CI or over SSH. The run refuses with `headed-no-display` before anything runs. Set `DISPLAY` to a running X server (such as Xvfb), or leave out `--headed`.
- You start a walk without `--headed`, and the person wants to watch the browser. The walk cannot open a window later. Starting it again with `--headed` runs the steps that already ran, and the steps that write run again too, so decide before the walk starts.

The full text: [CLI summary](spec.md#cli-summary).

## nuka report

### Synopsis

```text
nuka report [<run dir>] --format markdown|allure|messages [--out <path>] [--json]
```

### What it does

`nuka report` renders one finished run again from its run directory alone. It never runs a scenario. `markdown` is the run summary, `allure` is a directory of Allure results, and `messages` is a cucumber-messages NDJSON stream. A run directory copied from another machine, or written by the other engine, renders the same. [Allure results](spec.md#allure-results) and [Messages stream](spec.md#messages-stream) describe the two exports.

### Flags

The positional `<run dir>` is a run directory. Without it, the report uses the newest run under `.nukadoko/runs/`.

| Flag | Meaning | Default |
| --- | --- | --- |
| `--format markdown\|allure\|messages` | The output to render. Required. | none |
| `--out <path>` | A file for `markdown` and `messages`, a directory for `allure`. A missing directory on the way is created. | stdout for `markdown` and `messages`; `.nukadoko/export/allure-results/` for `allure` |
| `--json` | Print the envelope with `run_id`, `format`, and `written`. Needs `--out` for `markdown` and `messages`. | off |

### Writes

- `markdown` and `messages`: the `--out` file, or nothing (the output goes to stdout).
- `allure`: the result files in `.nukadoko/export/allure-results/`, or in the `--out` directory. A second render of the same run there replaces the first.

### Exit codes

- `0`: the run is rendered.
- `1`: an `allure` or `messages` render left out part of the run (`report-incomplete`), for example when a step record was removed from the run directory. `markdown` renders from `run.json` alone, so a removed step record does not change its exit code.
- `2`: refused. Examples: no `--format`, no run directory with a `run.json` (`run-not-found`), `--json` without `--out` for `markdown` or `messages`.

### Example

After `nuka run` in the greet project:

```text
$ nuka report --format allure
allure    .nukadoko/export/allure-results/  2
$ nuka report --format messages --out out/messages.ndjson --json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "command": "report",
  "verdict": "passed",
  "findings": [],
  "run_id": "run-20261203-230531-zmmd",
  "format": "messages",
  "written": [
    "out/messages.ndjson"
  ]
}
```

### Common mistakes

- You leave out `--format`. The report refuses with `invalid-arguments` and the message `Missing required argument: format`.
- No run exists yet. The report refuses with `run-not-found`, and its `do:` line is `nuka run`:

  ```text
  refused	run-not-found	-	no run under .nukadoko/runs has a run.json
    fix: Name a run directory that holds a run.json, or run nuka run first.
    do: nuka run
  ```

- You pass `--json` with `--format markdown` or `--format messages` and no `--out`. The report refuses with `invalid-arguments`, because the output and the envelope cannot both go to stdout.

The full text: [CLI summary](spec.md#cli-summary).

## nuka verdict

### Synopsis

```text
nuka verdict [--json] [--trailer]
```

### What it does

The working tree is the files of the project as they are now, with the changes that are not committed.
`nuka verdict` reads the newest run that ended and compares the files that the run checked with the working tree.
It prints `passed` when the run checked the working tree as it is now and no criterion failed.
It prints `failed` when no run ended (`run-missing`), when the files changed after the run (`run-stale`), when the run left out scenarios or was a walk with `nuka run --step` (`run-partial`), or when a criterion failed (`run-failed`).
Outside a git repository, or before the first commit, git gives no id for the working tree: the verdict then comes from the run alone, with the note `working-tree-unknown`.
It never starts a run: it reads `run.json` and asks git for the id of the working tree.
Use it before a commit or a push, to make sure that the last run still covers your current files.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--json` | Print the envelope on stdout. It adds `judged`, `working_tree`, `run_id`, `run_dir`, `run_working_tree`, `base`, and `trailer`. | `false` |
| `--trailer` | Print only one git trailer line, and exit 0 whatever it says. The word after `Nukadoko-Verdict:` is `passed`, `failed`, `stale`, `none`, or `unknown`. `none` (no run) stands alone. The other words add `run <run-id>`, and then `tree <id>` when the run recorded a tree. | `false` |

### Writes

Nothing.

### Exit codes

- `0`: the newest run checked the working tree as it is now, and no criterion failed. Outside git, or before the first commit, `0` means only that no criterion of the run failed (note `working-tree-unknown`). With `--trailer`, always 0.
- `1`: `run-missing`, `run-stale`, `run-partial`, or `run-failed`.
- `2`: the command line is wrong, for example an unknown flag (`invalid-arguments`).

### Example

On the greet project, after a full `nuka run`:

```sh
nuka verdict
```

```text
passed: the newest run, run-20261203-230843-lucw, judged this working tree and left nothing red
note	run-without-base	-	the newest run run-20261203-230843-lucw had no --base, so no row says which criteria are new or changed, and a new one that passes without the change was not caught
  fix: No change is necessary. Run with --base and the commit the change started from to have new and changed criteria proven against it.
```

The trailer line for the same run:

```sh
nuka verdict --trailer
```

```text
Nukadoko-Verdict: passed run run-20261203-230843-lucw tree ccec673062d6b84e927e5629fb1736cdffd226a6
```

### Common mistakes

- **A change after the run.** An edit to `src/greet.ts` after the run gives `run-stale`, and the exit is 1. Run `nuka run` again.

  ```text
  failed: the newest run, run-20261203-230843-lucw, judged another working tree
  failed	run-stale	-	the newest run run-20261203-230843-lucw (started 2026-12-03T23:08:43.310Z) judged working tree ccec673062d6, and the working tree is now 080612fccf7b: its verdicts say nothing about what changed since
    do: nuka run
  ```

- **A run of one scenario.** After `nuka run features/greet.feature:3`, the verdict is `run-partial`, because the run left out the other scenario of the file. Run the whole file or the whole project.
- **A walk as the newest run.** After `nuka run features/greet.feature:3 --step`, the verdict is `run-partial` too, even when every step passed: a walk explores a scenario, and it does not judge it. Run `nuka run` again.

The full text: [Records](spec.md#records) and the [CLI summary](spec.md#cli-summary).

## nuka judge

### Synopsis

```text
nuka judge <feature:line> [--run <run-id>] [--json]
nuka judge <feature:line> [--run <run-id>] --meets|--misses --by <name> --because <sentence> [--json]
```

### What it does

Some Then steps ask for a judgment: a claim with the compare `judged-as`.
A run reads the value for such a claim, but it does not judge it.
`nuka judge` shows the values that a run read for one criterion: each value, the quality that the sentence names, the channel that holds the value, its digest, and its step record.
With `--meets` or `--misses`, `--by`, and `--because`, it records one judgment of each value in a judgment file, and the next run reads the criterion against that file.
It never runs a step.

The positional `<feature:line>` names the criterion: the feature file and the line of its `Scenario` keyword, not the line of the Then.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--run <run-id>` | The run whose records hold the values. | the newest run that ended |
| `--meets` | Record that each value meets the quality its sentence names. | `false` |
| `--misses` | Record that each value does not meet the quality. The criterion fails until the value changes. | `false` |
| `--by <name>` | Who judged, as they name themselves. Required with `--meets` or `--misses`. | none |
| `--because <sentence>` | Why the values meet or miss the sentence, in one sentence. Required with `--meets` or `--misses`. | none |
| `--json` | Print the envelope on stdout. | `false` |

### Writes

Without `--meets` or `--misses`: nothing.
With one of them: `judgments/<feature file>.json` at the project root, for example `judgments/features/greeting.feature.json`. Commit that file: its review records who judged.

### Exit codes

- `0`: it showed the values, or it recorded the judgment.
- `2`: it refused (`judgment-refused`), or the command line is wrong (`invalid-arguments`). It wrote nothing.

### Example

The greet project has no `judged-as` claim. This example is a copy of the project `conformance/engine/projects/judgments` of the repository. Its feature:

```gherkin
Feature: Greeting

  Scenario: a first-time visitor is greeted
    When I ask for the greeting
    Then the greeting reads as "friendly to a first-time visitor"

  Scenario: a cart total is shown
    When a cart holds 3 items
    Then the total reads as "a small number"
```

The When step `run-greet` runs a small program, `lib/greet.mjs`, that prints a fixed greeting:

```ruby
class RunGreet < Nukadoko::Step
  pattern "I ask for the greeting"
  description "Runs the greeting program"
  returns do
    string :stdout
    number :exitCode, null: true
    string :stderr
  end
  mutates false

  def run(args:) = Nukadoko.run_command("node", [File.expand_path("lib/greet.mjs")])
end
```

```ts
import { defineStep, runCommand, z } from "nukadoko";
import { resolve } from "node:path";

export default defineStep({
  pattern: "I ask for the greeting",
  description: "Runs the greeting program",
  args: z.object({}),
  returns: z.object({ stdout: z.string(), exitCode: z.number().nullable(), stderr: z.string() }),
  mutates: false,
  async run() {
    return await runCommand(process.execPath, [resolve("lib/greet.mjs")]);
  },
});
```

The Then step takes the output of `run-greet` and asks for a judgment of it:

```ruby
class ReadsAs < Nukadoko::Step
  pattern "the greeting reads as {quality:string}"
  description "The greeting, for a reader to judge against the quality"
  args do
    string :quality, "What the greeting should read as"
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  claims [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runGreet from "./run-greet.ts";

export default defineStep({
  pattern: "the greeting reads as {quality:string}",
  description: "The greeting, for a reader to judge against the quality",
  args: z.object({ quality: z.string().describe("What the greeting should read as"), stdout: runGreet.returns.shape.stdout }),
  from: { stdout: [runGreet, "stdout"] },
  claims: [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }],
});
```

After `nuka run`, the run fails with `judgment-pending` and names the command. Show the value of the first scenario.
In the output, `from:run-greet@4.stdout` means: the `stdout` result of the step `run-greet`, which ran on line 4 of the feature.

```sh
nuka judge features/greeting.feature:3
```

```text
features/greeting.feature:3 "a first-time visitor is greeted" in run-20261203-234049-hhaj: 1 value to judge
- line 5 "the greeting reads as "friendly to a first-time visitor"", claim 0, in default: pending
  quality: "friendly to a first-time visitor"
  value, from:run-greet@4.stdout as text, measured observed.processes[0].stdout of step-20261203-234049-sf56:
    Welcome! Make yourself at home.
  digest: sha256:a13063e645a1665939ff4ec6e9992f8d79b934c401aca7d7620375fddf3c73bb
  record: .nukadoko/runs/run-20261203-234049-hhaj/steps/step-20261203-234049-0wcs/record.json
  fix: judge each value against its quality, then record it: nuka judge features/greeting.feature:3 --run run-20261203-234049-hhaj --meets or --misses --by <who> --because <one sentence>
```

A judge who did not write the change reads the value and records the judgment:

```sh
nuka judge features/greeting.feature:3 --meets --by "Rin" --because "It welcomes the visitor and invites them in."
```

```text
meets	features/greeting.feature:3	line 5 claim 0	sha256:a13063e645a1665939ff4ec6e9992f8d79b934c401aca7d7620375fddf3c73bb
wrote judgments/features/greeting.feature.json: commit it, so its review records who judged; the next run reads features/greeting.feature:3 against it
  do: nuka run features/greeting.feature:3
```

### Common mistakes

- **The line of the Then, not of the Scenario.** `nuka judge features/greeting.feature:5` names the Then line, and the run ran no criterion there:

  ```text
  refused	judgment-refused	-	run-20261203-234049-hhaj ran no criterion at features/greeting.feature:5
  ```

- **A judgment without `--because`.** `--meets` or `--misses` needs both `--by` and `--because`: `refused	judgment-refused	-	a judgment needs --by, the judge's name, and --because, why the value meets or misses the sentence, in one sentence`. Both `--meets` and `--misses` together are refused too.
- **A value that step code computed.** A judgment can cite only a value that a channel of a step record holds (a response, the output of a process, a file, or the ARIA snapshot of a page). In the second scenario (line 7), the step `a-cart` computes the total in step code. The run reports `judgment-uncitable`. `nuka judge features/greeting.feature:7` shows the value with the state `uncitable` and exits 0. A judgment of it, such as `nuka judge features/greeting.feature:7 --meets --by <name> --because <sentence>`, is refused with `judgment-refused` and exits 2: `line 9 read from:a-cart@8.total, which no channel of a step record holds, so a judgment cannot cite it`.

The full text: [Judgments](spec.md#judgments).

## nuka steps and nuka describe

### Synopsis

```text
nuka steps [<target>...] [--json]
nuka describe <name>
```

### What it does

`nuka steps` lists the vocabulary of the project, typed and compat: the name of each step, its file, its patterns, its description, whether it mutates, and its claims.
With a target (a feature file, `file:line`, or a directory, selected the way `nuka run` selects them), it lists only the steps that those lines bind, and the steps they call through parts, each with the lines that bind it.
`nuka describe` prints the full contract of one step as a JSON envelope, with its args and returns as JSON Schema.
Read both before you write a feature line or a new step, so that you use a step that exists.
Both commands load each step file on its own, so one step file that does not load does not hide the others.

`nuka steps` takes zero or more targets. `nuka describe` takes one step name, as `nuka steps` lists it.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--json` | `nuka steps` only: print the envelope with a `steps` array on stdout. `nuka describe` always prints JSON and has no flags. | `false` |

### Writes

Nothing.

### Exit codes

- `0`: it listed the vocabulary or printed the contract.
- `1`: on `nuka steps`, a line of a target that no step binds (`undefined-step`), or a step file that did not load (`step-file-import-failed`).
- `2`: it refused: a target that does not exist (`target-not-found`), a line where no scenario starts (`no-scenario-at-line`), or, on `nuka describe`, a step name it does not know (`unknown-step`).

Differences between the engines:

| Case | TypeScript engine | Ruby engine |
| --- | --- | --- |
| `nuka steps` with a step file that does not load | Prints `step-file-import-failed` with the file, and exits 1. | Prints the finding only with `--json`, and exits 0. |
| `nuka describe` with an unknown step name | Exits 2. | Exits 1. |
| The `file` of a step | `features/steps/run-greet.ts` | `features/steps/run_greet.rb` |

### Example

On the greet project:

```sh
nuka steps features/greet.feature:8
```

```text
error-says  typed  claims
  the error says {text:string}
  TODO: describe error-says
  claim: stderr as text equal text
  lines: features/greet.feature:11

exits-with  typed  claims
  it exits with {code:int}
  TODO: describe exits-with
  claim: exitCode equal code
  lines: features/greet.feature:10

run-greet  typed  mutates
  I run greet with {name:string}
  Run the command under test in an empty scratch directory, with name split on
    whitespace into its arguments
  lines: features/greet.feature:9
```

The `TODO` lines are the descriptions that `nuka scaffold` wrote. Replace them with what each step means.

```sh
nuka describe run-greet
```

```json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "command": "describe",
  "verdict": "passed",
  "findings": [],
  "kind": "typed",
  "name": "run-greet",
  "file": "features/steps/run-greet.ts",
  "patterns": [
    "I run greet with {name:string}"
  ],
  "description": "Run the command under test in an empty scratch directory, with name split on whitespace into its arguments",
  "mutates": true,
  "needs": [
    "scratch"
  ],
  "needs_browser": false,
  "args": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "name": {
        "type": "string"
      }
    },
    "required": [
      "name"
    ],
    "additionalProperties": false
  },
  "returns": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "exitCode": {
        "type": [
          "number",
          "null"
        ]
      },
      "stdout": {
        "type": "string"
      },
      "stderr": {
        "type": "string"
      }
    },
    "required": [
      "exitCode",
      "stdout",
      "stderr"
    ],
    "additionalProperties": false
  }
}
```

### Common mistakes

- **A pattern or a file name instead of the step name.** `nuka describe "I run greet with"` and `nuka describe run_greet` are refused with `unknown-step`. Use the name that `nuka steps` prints, such as `run-greet`.
- **The line of a step instead of the line of a scenario.** `nuka steps features/greet.feature:5` is refused: `refused	no-scenario-at-line	-	No scenario found at features/greet.feature:5`. The fix names the lines where scenarios start.
- **A step file that does not load.** The other steps are still listed, and the steps of that file are missing. Run `nuka check`: it names the file as `step-file-import-failed` in both engines. Then correct the file.

The full text: [CLI summary](spec.md#cli-summary).

## nuka do

### Synopsis

```text
nuka do <name> [--args '<json>'] [--use <step-record-id>]... [--env <name>]
```

### What it does

`nuka do` runs one typed step outside any scenario and prints its step record on stdout.
A claim step reads its values, judges every claim, and records the outcome as a run does.
A step record is the JSON file that one step leaves: its args, its result, what nukadoko measured, and the outcome of each claim.
Each call starts clean. The config can name a program under test (see [Program](spec.md#program)). If it does, `nuka do` starts that program for this one call and stops it after.
A `from` key is a step argument that the step takes from the result of an earlier step.
`--use` fills these keys from an earlier step record, of a `nuka do` or of a run. So you can chain calls the way a scenario chains steps.
Text that the step or its fixtures print goes to stderr, so stdout holds one JSON value.

The positional `<name>` is the step name, as `nuka steps` lists it.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--args <json>` | The step arguments as a JSON object. You can leave it out only when `--use` supplies every key. | none |
| `--use <step-record-id>` | A step record id whose result fills the `from` keys of this step. Repeatable. `--args` wins for a key that it also sets. | none |
| `--env <name>` | Run in a named environment of the program. | `default` |

### Writes

`.nukadoko/do/<step_record_id>/`: the step record and its evidence.

### Exit codes

- `0`: the step passed.
- `1`: the step failed (for example `args_invalid` or `claim_broken` in the record's `error.kind`). The record is still on stdout.
- `2`: it refused, and nothing ran: an unknown step (`unknown-step`), no `--args` and no `--use` (`step-args-invalid`), or an unknown environment (`unknown-environment`).
- `128 + n`: it stopped on signal n after its teardown (130 for SIGINT).

### Example

On the greet project, run the When step first:

```sh
nuka do run-greet --args '{"name":"Ada"}'
```

It prints the step record of `run-greet`, with `"status": "passed"` and `"step_record_id": "step-20261203-230945-3132"`.
Then run the Then step on its result:

```sh
nuka do output-is --args '{"text":"Hello, Ada!"}' --use step-20261203-230945-3132
```

The TypeScript engine prints this record. The Ruby engine prints the same record with two differences: each entry of `used` also holds the `result` of that record, and the `measured` of the claim is `null`.

<!-- engine: typescript -->
```json
{
  "schema_version": 4,
  "nukadoko": "0.29.0",
  "step_record_id": "step-20261203-230948-qr8b",
  "step": "output-is",
  "kind": "do",
  "args": {
    "text": "Hello, Ada!",
    "stdout": "Hello, Ada!\n"
  },
  "args_origin": {
    "text": "command_line",
    "stdout": {
      "from": {
        "step_record_id": "step-20261203-230945-3132",
        "step": "run-greet",
        "key": "stdout"
      }
    }
  },
  "result": {},
  "status": "passed",
  "environment": "default",
  "system_name": null,
  "scenario_record_id": null,
  "run_id": null,
  "started_at": "2026-12-03T23:09:48.825Z",
  "finished_at": "2026-12-03T23:09:48.830Z",
  "evidence": {
    "dir": ".nukadoko/do/step-20261203-230948-qr8b",
    "screenshots": []
  },
  "observed": {
    "processes": null,
    "http": null,
    "files": null,
    "unmeasured": []
  },
  "mutates": false,
  "used": [
    {
      "step_record_id": "step-20261203-230945-3132",
      "step": "run-greet"
    }
  ],
  "claims": [
    {
      "actual": "Hello, Ada!",
      "actual_from": "from:run-greet@step-20261203-230945-3132.stdout as text",
      "view": "text",
      "compare": "equal",
      "expected": "Hello, Ada!",
      "expected_from": "command_line:text",
      "expected_text": "\"Hello, Ada!\"",
      "outcome": "held",
      "measured": {
        "step_record_id": "step-20261203-230945-3132",
        "channel": "observed.processes[0].stdout"
      }
    }
  ],
  "observation": "observed",
  "attempts": 1
}
```

### Common mistakes

- **No `--args`.** `nuka do run-greet` is refused: `refused	step-args-invalid	-	--args is required unless --use supplies this step's arguments`. Its `do` is `nuka describe run-greet`, which lists the keys.
- **A claim step without `--use`.** `nuka do output-is --args '{"text":"Hello, Ada!"}'` runs, but the step fails with `"kind": "args_invalid"`, because nothing fills its `from` key `stdout`. Add `--use` with the id of a `run-greet` record.
- **An environment the program does not define.** `--env staging` is refused with `unknown-environment` when the program in the config has no `staging`.

The full text: [Single steps (the agent path)](spec.md#single-steps-the-agent-path).

## nuka step

### Synopsis

```text
nuka step wait [--walk <n>] [--timeout <s>] [--json]
nuka step next <pause> --walk <n> [--timeout <s>] [--json]
nuka step stop <pause> --walk <n> [--timeout <s>] [--json]
```

### What it does

`nuka run <feature>:<line> --step` starts a walk: it runs one scenario and pauses after each step, with the system, the browser, and the fixtures still open.
A walk is one run of one scenario that waits for you after each step.
To watch the browser during the walk, start it with `nuka run <feature>:<line> --step --headed`: a walk that started headless cannot open a window later.
`nuka step` follows and answers that walk from another shell.
`nuka step wait` waits until the walk pauses or ends, and prints where it stands: the step, its record, the views of the open pages, and the next commands.
`nuka step next` answers the pause by running the next step, and `nuka step stop` answers it by stopping: the steps after it do not run, the After hooks and the teardown do, and the scenario is recorded as stopped.
Either engine's `nuka step` answers either engine's walk.

The positional `<pause>` of `next` and `stop` is the pause number that `nuka step wait` printed. It is also the number of the step that ran.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--walk <n>` | The walk, as a pause printed it. Required on `next` and `stop`, so that the same command cannot answer a later walk. | on `wait`: the newest walk |
| `--timeout <s>` | Seconds to wait for the walk to reach a pause or its end. A walk that is still on its way is then reported as starting or running, and the same command waits again. | `90` |
| `--json` | Print the walk as one JSON document on stdout, and nothing on stderr. | `false` |

### Writes

`nuka step next` and `nuka step stop` write the answer under `.nukadoko/runs/<run_id>/answers/`.
When a `nuka step` call prints how a walk ended, it notes that in `.nukadoko/walks-reported/`.
The walk itself (`nuka run --step`) writes `.nukadoko/walk.json`, `.nukadoko/walk.lock/`, and a screenshot and an ARIA snapshot of each open page under `.nukadoko/runs/<run_id>/pauses/<n>/`.

### Exit codes

- `0`: the walk waits at a pause after a step that passed, it has not reached a pause yet (`nuka step` reports it as starting or running), or it ended with all its steps passed.
- `1`: the walk waits at a pause where its scenario failed, or it ended with a failure, for example a stop (`walk-stopped`) or a refusal before its scenario ran.
- `2`: it refused: an answer to a pause that already has another answer (`pause-answered`), to a pause the walk is not at (`pause-not-current`), to a walk that is not the walk in the project (`walk-not-current`), `next` or `stop` without `--walk` (`invalid-value`), or no walk to wait for (`walk-not-found`).

### Example

On the greet project, start the walk in the background:

```sh
nuka run features/greet.feature:3 --step &
nuka step wait
```

```text
walk 1 paused after step 1/3 (passed): I run greet with "Ada"
  scenario: features/greet.feature:3 greets by name (default)
  record: .nukadoko/runs/run-20261203-231000-pj9g/steps/step-20261203-231000-4wyz/record.json
  do: nuka step next 1 --walk 1   (or: nuka step stop 1 --walk 1)
```

```sh
nuka step next 1 --walk 1
```

```text
walk 1 paused after step 2/3 (passed): it exits with 0
  scenario: features/greet.feature:3 greets by name (default)
  record: .nukadoko/runs/run-20261203-231000-pj9g/steps/step-20261203-231004-wojw/record.json
  do: nuka step next 2 --walk 1   (or: nuka step stop 2 --walk 1)
```

```sh
nuka step stop 2 --walk 1
```

```text
walk 1 ended: stopped by nuka step stop after step 2 (line 5), not failed, exit 1
  run: .nukadoko/runs/run-20261203-231000-pj9g/run.json
failed	walk-stopped	features/greet.feature:3	greets by name: the walk was stopped after step 2 (line 5) with nuka step stop, so the steps after it did not run; it did not fail, and the run exits 1 since nothing shows it holds
  do: nuka run features/greet.feature:3
```

The run in the background prints `1 scenario: 0 passed, 0 failed, 1 stopped` and exits 1.
When you answer the last pause with `next` instead, the walk ends with `walk 1 ended: the run finished, exit 0`.

### Common mistakes

- **A walk of more than one scenario.** `nuka run features/greet.feature --step` is refused, because the file holds two scenarios:

  ```text
  refused	step-needs-one-scenario	-	nuka run --step walks one execution of one scenario, and the targets select 2 scenarios
    fix: Name one scenario with <file>:<line>, one environment with --env, and leave out --repeat and --base.
    do: nuka run features/greet.feature:3 --step
  ```

  The refused run still counts as a walk and takes a walk number. After it, `nuka step wait` prints `walk 1 ended before its scenario ran, exit 2` and exits 1, and the next walk is walk 2. Answer with the walk number that `nuka step wait` prints.

- **An answer to an old pause.** After `nuka step next 1 --walk 1`, the command `nuka step stop 1 --walk 1` is refused with `pause-answered`, and `nuka step next 3 --walk 1` with `pause-not-current`. Run `nuka step wait --walk 1` and answer the pause it prints. The same answer again is not an error: it prints the same pause.
- **The wrong walk number.** `nuka step next 1 --walk 2` while walk 1 runs is refused with `walk-not-current`.

The full text: [A walk with a person](spec.md#a-walk-with-a-person).

## nuka clean

### Synopsis

```text
nuka clean [--dry-run] [--json]
```

### What it does

`nuka clean` deletes what runs collect in the state directory, `.nukadoko/`: the run directories, the `nuka do` records, and what `nuka report` wrote under `export/`.
Under `export/`, it deletes only the files that a run's manifest names and the contents of `allure-results/`. Every other file stays.
It also deletes the `cache/` and `records/` directories that earlier releases left.
It keeps the run directory of a walk that is live, and says so with the note `walk-run-kept`.
With `--dry-run`, it prints the same list and deletes nothing.

### Flags

| Flag | Meaning | Default |
| --- | --- | --- |
| `--dry-run` | List what it would remove, and remove nothing. | `false` |
| `--json` | Print the envelope on stdout, with `records`, `export`, `legacy`, `kept`, and `dry_run`. | `false` |

### Writes

It removes the paths that it prints on stdout. The `walk-run-kept` note goes to stderr.
It also removes, with git, the base trees that a killed `nuka run --base` left registered.
When `export/allure-results/` existed, it creates that directory again, empty, so that an `allure watch` on it keeps working.
It writes no file.

### Exit codes

- `0`: it removed the paths, listed them, or found nothing to clean.
- `2`: the command line is wrong, for example an unknown flag (`invalid-arguments`).

### Example

On the greet project, while a walk is live:

```sh
nuka clean --dry-run
```

```text
.nukadoko/runs/run-20261203-230843-lucw
.nukadoko/runs/run-20261203-230850-flr8
.nukadoko/runs/run-20261203-231000-pj9g
.nukadoko/do/step-20261203-230945-3132
.nukadoko/do/step-20261203-230948-qr8b
.nukadoko/do/step-20261203-230954-17aw
.nukadoko/do/step-20261203-230956-4rzk
note	walk-run-kept	-	kept .nukadoko/runs/run-20261203-231039-mxur: walk 3 is live and its run writes there
  do: nuka step wait --walk 3
```

After the walk ended, `nuka clean` removed every run directory and every `do` record, and a second `nuka clean` printed:

```text
ok: nothing to clean
```

### Common mistakes

- **A clean during a walk.** The run directory of the live walk stays (`walk-run-kept`). End the walk with `nuka step stop`, then run `nuka clean` again.
- **A clean to keep evidence.** `nuka clean` deletes every run, with its `run.json`, step records, and traces. `nuka verdict` then reports `run-missing`. Copy a run directory that you want to keep before you clean.

The full text: [The state directory](spec.md#the-state-directory).

## nuka skill

### Synopsis

```text
nuka skill path
```

### What it does

`nuka skill path` prints one absolute path: the directory that holds the agent skills that ship with the installed nukadoko.
The directory holds three skills, `nukadoko`, `nukadoko-dev-tasks`, and `nukadoko-verification`, and both engines ship the same ones.
Use it when you want the copy of a skill that matches the installed version, because a skill describes the CLI of one version.
nukadoko does not copy the skills into an agent host. You copy them, or you install them with a skill installer.

### Flags

`nuka skill path` has no flags.

### Writes

Nothing.

### Exit codes

- `0`: it printed the path.
- `2`: no subcommand, or an unknown one (`invalid-arguments`).

### Example

```sh
ls "$(nuka skill path)"
```

```text
nukadoko
nukadoko-dev-tasks
nukadoko-verification
```

### Common mistakes

- **No subcommand.** `nuka skill` alone is refused: `refused	invalid-arguments	-	Not enough non-option arguments: got 0, need at least 1`. Type `nuka skill path`.

The full text: [Agents and skills](agents.md).

## nuka sig

### Synopsis

<!-- engine: ruby -->
```text
nuka sig
```

### What it does

The TypeScript engine has no `nuka sig` command, because TypeScript checks the step bodies itself.
In the Ruby engine, `nuka sig` writes `sig/nukadoko/steps.rbs`: the RBS of the args and the returns of each step.
The file is for Steep: with it, a step body that reads an args key the contract does not declare is a type error.
nukadoko does not set up Steep for you. The Steepfile must also load the signatures of the gem and of the libraries they name, and in this release Steep also reports errors in the scaffolded greet steps.
Run it again after each change to the args or the returns of a step.

### Flags

`nuka sig` has no flags.

### Writes

`sig/nukadoko/steps.rbs`. It replaces the file when it exists.

### Exit codes

- `0`: it wrote the file.
- `2`: the command line is wrong, for example an unknown flag (`invalid-arguments`).

### Example

On the greet project:

<!-- engine: ruby -->
```sh
bundle exec nuka sig
```

<!-- engine: ruby -->
```text
wrote sig/nukadoko/steps.rbs
```

<!-- engine: ruby -->
```rbs
class ErrorSays < Nukadoko::Step
  class Args
    attr_reader stderr: String
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end

class RunGreet < Nukadoko::Step
  class Args
    attr_reader name: String
  end

  def run: (scratch: Nukadoko::Engine::Scratch, args: Args) -> { exitCode: (Numeric)?, stdout: String, stderr: String }
end

class ExitsWith < Nukadoko::Step
  class Args
    attr_reader exitCode: (Numeric)?
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end

class OutputIs < Nukadoko::Step
  class Args
    attr_reader stdout: String
  end

  def observe: (args: Args) -> Hash[Symbol, untyped]
end
```

### Common mistakes

- **`nuka sig` in the TypeScript engine.** It is refused: `refused	invalid-arguments	-	Unknown argument: sig`.
- **A step file that does not load.** `nuka sig` leaves out each step that the file did not define before its error, and still exits 0. Run `nuka check` first: it reports the file as `step-file-import-failed`.

The full text: [Types and tooling](ruby/reference.md#types-and-tooling).

[Japanese](commands.ja.md)
