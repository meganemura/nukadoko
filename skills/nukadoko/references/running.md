# Running

## Setting up

Run every `nuka` command from the directory that holds the config; in a
workspace, that is the package, not the root. When there is no config, `nuka
init` writes it, `features/steps/`, and `.gitignore` lines for `.nukadoko/`
and `.env` files. A Ruby project's Rakefile gets a `scenarios` task that runs
`nuka run` through Bundler (`rake scenarios`); with no Rakefile, run `nuka
run` itself. A TypeScript project gets a `test:scenarios` script in
`package.json`, so `npm run test:scenarios` runs `nuka run`, which checks
`featuresDir` and then executes it. A `test:scenarios` script the project
already has stays, and `init` says so on stderr; run `nuka run` directly then.
It also adds the steps and the config to `tsconfig.json`'s `include`, and
`"rewriteRelativeImportExtensions": true` to its `compilerOptions` so `tsc`
accepts the `.ts` import names `nuka scaffold` writes. When `compilerOptions`
comes only through `extends`, `init` says on stderr what to add instead of
editing.

A CommonJS project (no `"type": "module"` in `package.json`) gets
`nukadoko.config.mts` and `.mts` step files from `nuka scaffold`. A `.ts` step
file loads there with a Node warning, unless `"type": "commonjs"` is set,
where it needs `.mts`. A hand-written `nukadoko.config.ts` there loads with a
Node warning on every run (`nuka check` notes it as `package-type-missing`),
and fails to import under `"type": "commonjs"` with an error naming the file.

A flag that takes one string or one number is refused when it is given more
than once, and the command writes nothing. `--use`, `--fail-on`, `nuka
run`'s `--env` and `--tag`, and `nuka scaffold`'s `--from` repeat, each
value kept in the order given.

## The program under test

The config's `program` builds, starts, and stops the
program the scenarios talk to, once per run (`references/program.md`).

## Environments

`--env <name>` on `nuka do` and `nuka run` targets an entry of the program
file's `environments`, or `default`, which needs none. An entry overrides
any program field, adds `envFiles` after the config's, and may set
`policy: "read-only"` and `conditions`. `nuka run` without `--env` runs
what the program's `defaultEnvironments` names, or else every
environment that declares `conditions`, or `default` when none does;
`nuka do` without `--env` uses `default`. `nuka run --env a --env
b` runs every selected scenario in `a`, then in `b`, as one run: the
verdict table holds one cell per criterion and environment, and a
failure's `do:` names its environment. A cell that reads `·` never ran:
its `reason`, and the `hook-failed` or `program-start-failed` finding
beside it, say why. What each verdict of the table means, and what to do
about it, is `references/verdicts.md`.

Trial and error (`nuka do` while building a step, `nuka run` while
getting a feature green) belongs on a verification environment; never
point `--env` at a production-pointing name. `policy: "read-only"`
backstops that mistake and does not replace picking the right environment:
it refuses a `mutates: true` step before it runs, and a `mutates: true`
part a step calls, whatever the calling step declared about itself.

## Before running

`nuka check <feature>` catches every static inconsistency it can, before
anything executes. Among them: a step whose `from` key has no producing
step earlier in that scenario, or has two of them competing, which a run
finds only when the consuming step runs. A step whose fixtures build `page`, `context`, `pageAs`, or `request` in a
project that has not installed `playwright` is `playwright-missing`, with
the install line, so the run stops before it starts. A step file that
imports `playwright/test` (or `playwright-core`, `@playwright/test`)
without the package installed is `playwright-missing` too, named at the
step file instead of `step-file-import-failed`; the one install line fixes
every file in the group. A step file that reaches the package through
another project file is the same finding, and the message names that file. A line in a configured env file that is not a blank, a comment, or
a binding is `env-file-skipped-line`. Compat glue that
declares a done() callback is `done-callback-arity`. The finding covers a
hook whose parameter count is past what the executor passes, and a matched
compat step whose function takes more arguments than the line's captures
plus a table or docstring. A `"pending"` or `"skipped"` return is still
only visible to `nuka run`. `nuka check --codes` names every finding
code `check` can produce: read the catalog there, not a list elsewhere.

A bare `nuka check` covers `featuresDir` and `additionalFeatureDirs` ("The
loop" in `SKILL.md`, step 6); pass any other feature path directly, or the
one file you care about goes unchecked. `nuka check` takes the targets
`nuka run` takes (several files, or a directory) and selects the same
files, so `nuka check <targets>` reports the errors `nuka run <targets>`
would stop on. `:line` belongs to `nuka run`. Notes and `--fail-on`:
`maintenance.md`.

The walk that finds those feature files skips `node_modules` and any
directory whose name starts with `.`, at every depth: a `.feature` file
there is not checked and not run, and the skip reports nothing.

## Running

1. Commit before the run you report: the run summary names the commit and
   whether the tree had uncommitted changes, which tells the reviewer a run
   may not match the pull request. Debugging against a dirty tree is fine.
2. `nuka run <feature>`, repeat until every scenario is green. It first
   reports what `nuka check` reports for the selected scenarios and exits 2
   before executing anything on an error (a failed scenario exits 1, so 2
   always means nothing ran); `--no-check` skips that check to run a
   scenario `check` refuses. stderr prints a boundary line per scenario, one
   line per step as it finishes, and, once the run ends, every path it
   actually wrote plus a summary line. A failed step adds its error's first
   line and its step record path, and each failed scenario gets a
   `scenario-failed` finding after the summary, whose `do:` line reruns it.
   stdout is empty unless you ask: `--records` writes NDJSON there, one
   scenario's `run.json` entry per line, and `run.json` is on disk either
   way. To act on the result, pass `--json` instead: stdout is then
   `run.json` itself, one envelope `{ schema_version, nukadoko, command,
   verdict, findings, ... }` with the run's fields beside `findings`
   (`commit`, `environments`, `selection`, `order`, counts, `table`, and per
   scenario its `role`, steps with `line`, `status`, `record`, a failed
   one's `error` and `used`, and a failed scenario's `do`); the run writes
   the same bytes beside its summary, which is rendered from it. nukadoko
   then writes nothing to stderr: every warning and failed scenario is a
   finding. Only Node's own process warnings and a step's own output reach
   it: a `MODULE_TYPELESS_PACKAGE_JSON` warning goes with
   `package-type-missing` (a note), and under `"type": "commonjs"` a "Failed
   to load the ES module" warning goes with `step-file-import-failed`
   (`config-invalid` for the config). Text a step, hook, or fixture writes
   through `console.log` or `process.stdout.write` goes to stderr; a child
   process spawned with `stdio: "inherit"` still writes to stdout. The run
   also writes a Markdown run summary for the person reviewing it, to
   `.nukadoko/runs/<run_id>/summary.md` (the `summary` line names it), and
   to `$GITHUB_STEP_SUMMARY` when that is set; `nuka report --format
   markdown --out <path>` writes it again for a CI step that posts it as a
   pull request comment. A compat World constructor that throws fails that
   scenario only: stderr gets one setup line and no step record, and later
   scenarios still run. With no target, `nuka run` runs `featuresDir`, which
   is what `npm run test:scenarios` does. When a scenario fails, diagnose it
   (`references/diagnosing.md`) before running the whole feature again.
   `<feature>:<line>` or `--tag <expression>` narrows while iterating, but
   end on a run of the whole feature: a partial run's summary covers only
   what it selected and says `selection: partial` in its header, as
   run.json's `selection` does; stderr does not.
3. A failure that reproduces one time in several is a case for
   `nuka run <feature>:<line> --repeat <n>`, not for a shell loop: every
   execution lands under one run id, its summary cell counts them
   (`pass (3 runs)`, or `flaky@12 (3 runs)` when they disagree), and a
   scenario that failed at least once gets a `repeat` line after the
   failed list, `<passed> of <n> passed`. Read the failing executions'
   records and screenshots (`references/diagnosing.md`): the count says
   how often, never why.
4. A green run proves only the order it ran in: an environment's
   scenarios share one system, so one can pass on data an earlier one left.
   Before reporting a feature of several scenarios, run it again with
   `--order shuffled`. A failed scenario's `do:` line replays what ran
   before it: red again there is an order dependence. Delete the line's
   targets to find the scenario it depends on, and make it stand alone: a
   Given for what it needs, and no claim on what others leave behind.

## The pull request

Push the feature and its steps and open the pull request. CI runs the
feature and posts the run summary on it (`docs/ci.md` in the nukadoko
package has the workflow) from `nuka run --base <the base>`: its table
says what changed in each criterion since the base and whether a system
where the behaviour is absent shows its Then failing
(`references/verdicts.md`). In a shallow clone, fetch the base first;
the refusal's `do:` line is the command.
A person reads the feature and the summary: the run is the evidence. The
team records the approval where it records approvals; nukadoko writes or
commits nothing else for it. Whether the criteria still hold later is a
question for the next CI run, not the old summary, and a failed run that
a later run fixed is history the pull request can show.

## What a run writes

`nuka run` writes its records, `run.json`, and the run summary, and no
report. `nuka report` renders a finished run afterwards, from the run
directory alone, so a run directory downloaded from CI renders too:

```sh
nuka report --format allure                        # .nukadoko/export/allure-results/
nuka report --format messages --out messages.ndjson
nuka report --format markdown                      # the run summary, on stdout
nuka report .nukadoko/runs/<run_id> --format allure --out reports/allure
```

With no run directory it renders the newest run; stderr names what it wrote.

Open the two report formats for different reasons. Allure is nukadoko's own
dashboard: every step's trace, HTTP log, validated result, and a timeline of
what it waited for and clicked, with zero project wiring. Render it with
Allure's own CLI: `npx allure watch <dir> --output <report-dir>` picks up each
render while you iterate, and `npx allure generate` and `npx allure open`
serve a finished one. Nukadoko never renders HTML itself. The messages stream
is for the opposite reason: feeding a suite's existing cucumber-js-era
formatter or JUnit-based CI while it migrates, not for reading by hand. It
leaves out every control, so JUnit reads a green run as green; under `--base`
an `unproven` or `moved` row is no failure there, so gate on the exit code.
Allure keeps a control as `<scenario> (control)`, failed if it was.

Rendering the same run again replaces what its last render wrote under
`<stateDir>/export/`. Those files leave with their run: `nuka run` keeps the
newest `retention.runs` runs (default 20) and removes older ones with their
export files at the end of every run, printing one `retention:` line when it
did. `nuka clean` removes all of them at once. A report written with `--out`
outside `export/` and `runs/` is yours to keep.
