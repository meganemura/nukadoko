# Running scenarios and judging verdicts

This page covers how `nuka run` evaluates scenarios, what it writes, how environments and `--base`
shape the verdict table, and how to run in parallel, repeat, shuffle, or walk one scenario step by
step. For every flag and exit code of a single command, see [commands.md](commands.md).

## How a run is judged

A run reaches its verdict in three layers. Each layer is recorded by nukadoko itself rather than
reported by an agent.

1. **Static check before anything runs.** `nuka run` first runs what `nuka check` reports for the
   selected scenarios and stops on an error before executing anything. Undefined steps, ambiguous
   patterns, and `from` references to steps not yet bound earlier in the scenario are caught here.
   Pass `--no-check` only when you intentionally want to run past a check error.
2. **Typed `Then` claims.** A typed `Then` runs no assertion code. It declares which value it
   reads, how it compares that value, and where the expected value comes from, and nukadoko
   performs the comparison. A broken claim reports both values and where each came from. See
   [Claims](spec.md#claims).
3. **Verdict table rows.** `run.json` and `summary.md` end with one verdict table: one row per
   criterion (a scenario or an Examples row), one column per system and environment, and one
   verdict per row. See [Verdicts](spec.md#verdicts).

| Verdict | Status | Meaning |
| --- | --- | --- |
| `proven` | Green | Every required cell passed, and a cell where the behaviour is absent (a control cell, or the `base` system cell for a `new` or `changed` criterion) failed a `Then` at the same line in every proof run. |
| `held` | Green | Every required cell passed, and nothing further was required (or a control passed rather than failing, or an `unchanged` criterion passed in `old`, or a `@held` row passed on `base`). |
| `removed` | Green | Under `--base`, a criterion present at the base commit is no longer at head; the row quotes what was dropped. |
| `failed` | Red | A required `head` cell did not pass, or no required cell exists for the row (reachable only with `--no-check`). |
| `unproven` | Red | Under `--base`, a `new` or `changed` criterion passed on `head`, and neither `base` nor a control proved it by failing a `Then` in every proof run (or a `@held` row did not pass on `base`). |
| `moved` | Red | Under `--base`, an `unchanged` criterion passed on `head`, the mapping changed (or the row was retagged or renamed), and the `old` system did not pass it. |

Exit codes follow the run and that table:

- `0`: every selected scenario passed and no row is `failed`, `unproven`, or `moved`.
- `1`: a scenario failed, `--tag` selected nothing (`nothing-selected`), or a row is `failed`,
  `unproven`, or `moved` even when every scenario passed.
- `2`: refused before anything ran (for example `check-errors`, a missing target, an unknown
  environment, `--repeat 0`, or `--headed` on Linux without a display).
- `130`: stopped by SIGINT (other signals exit with `128` plus the signal number).

Without starting a run, `nuka verdict` checks whether the newest finished run judged the working
tree as it stands now and left no row red. See [nuka verdict](commands.md#nuka-verdict).

## Output streams and artifacts

`nuka run` prints progress and written paths to stderr as it runs. Output does not depend on
whether stdout or stderr is a terminal.

- **stderr:** progress per scenario and step, paths written under the run directory, and a count
  summary. For a failed step, the first line of its error and the path to its step record appear
  beneath its progress line. When a failed step read from a chained step whose program exited
  nonzero, a `used` line sits between those two lines and names that step, its exit code, and the
  first line of its stderr: a `Then` claiming against an empty stdout usually broke there. After
  the count line, each failed scenario prints a `scenario-failed` finding with a `do:` command to
  rerun it.
- **stdout:** empty unless requested. `--records` streams each scenario's `run.json` entry as one
  JSON line as it finishes. `--json` prints the whole `run.json` envelope (`{ schema_version,
  nukadoko, command, verdict, findings, ... }`) as a single document. Under `--json`, stderr stays
  empty and warnings appear as findings in the JSON document.

```text
  step 2/2  failed  0.0s  the sum is 5
      claim broken: 4 (from:add@4.sum) equal 5 (sentence:expected)
      record  .nukadoko/runs/<run_id>/steps/<id>
...
failed	scenario-failed	features/sum.feature:3	two and two: claim broken: 4 (from:add@4.sum) equal 5 (sentence:expected)
  do: nuka run features/sum.feature:3
```

Regardless of output flags, every run writes its records under `.nukadoko/runs/<run_id>/`:

- `run.json`: commit, dirty state, environments, selection (`full` or `partial`), counts, verdict
  table, scenarios, steps, claims, failures, and rerun commands.
- `summary.md`: the Markdown run summary rendered from `run.json` alone. Its first line is
  `<!-- nukadoko:run -->`, so a CI step can locate and update an existing pull request comment.
  See [reports.md](reports.md).
- `sources.json`: the parsed feature texts from the run.
- `steps/`: one directory per executed step with its `record.json` and captured files.
- `systems/`: per-environment directories holding each service's `program.log` when a program is
  configured (the Ruby engine also writes `systems/<environment>/` when there is no program).

## Environments, conditions, and controls

`nuka run --env a --env b` runs every selected scenario once in each environment under one run id:
all of `a` first, then all of `b`. Each environment gets its own env files, secrets, version
probe, program, `BeforeAll` and `AfterAll` hooks, and process-scope fixtures. Pass `--env default`
to include the top-level environment as `run.json` names it (for example
`--env default --env staging`).

An environment can declare program switches under `conditions`:

```ruby
env: { BANNER: "{condition.banner}" },
environments: {
  "banner-off": { conditions: { banner: false } },
  "banner-on": { conditions: { banner: true } },
},
```

```ts
env: { BANNER: "{condition.banner}" },
environments: {
  "banner-off": { conditions: { banner: false } },
  "banner-on": { conditions: { banner: true } },
},
```

A scenario names the conditions it requires with tags on `Feature:`, `Rule:`, `Scenario:`, or
`Examples:`:

- `@with:<condition>`: requires `true` or any declared value.
- `@with:<condition>=<value>`: requires that exact value. `@with:x=true` and `@with:x=false` are
  malformed; write `@with:x` or `@without:x`.
- `@without:<condition>`: requires `false` or undeclared.

A cell is `required` when its environment meets every condition tag of the row, and a `control`
otherwise. A scenario with no condition tags is required in every environment. A control runs like
any other cell and never turns the run red. When a `Then` fails there at the same line across
`--proof-runs` runs (default `2`), the row becomes `proven`: the scenario distinguishes the two
sides of the switch. When the control passes, the row stays `held`, marking a row to inspect
because the `Then` did not observe what the switch changes.

When `--env` is omitted, `nuka run` selects the environments listed in `defaultEnvironments`, or
every environment declaring `conditions` if `defaultEnvironments` is not set, or `default` if none
declares conditions. Passing `--env` skips any scenario met by no selected environment instead of
failing `nuka check` with `condition-unmet`.

`conditions` is a declaration that nukadoko trusts and never verifies against the program itself.
Passing `{condition.banner}` into the program's `env` derives the program's setting from the
declaration so the two stay aligned.

## Comparing against a base commit

`nuka run --base <git ref>` (such as `origin/main`) compares each selected criterion with the
commit that ref names and adds `base` and `old` systems where a row requires them.

- **Identity vs content.** A criterion's identity is its feature file and name. Its content is what
  a person approved: its steps in order (including `Background`), its Examples row, its condition
  tags, `@held`, and `@expects:` tags. Other tags, the name, and position in the file are not
  content.
- **Change kinds.** Against the ref, each criterion is `unchanged` (same identity and content, or
  an unambiguous match under another name or file), `changed` (same identity, different content),
  `new` (only at head), or `removed` (only at the ref).
- **The `base` system.** A `new` or `changed` criterion also runs head's criteria and steps
  against the base commit's code. Its `Then` must fail there in each proof run (`--proof-runs`,
  default `2`) for the row to be `proven`; otherwise the row is `unproven`. Tag a criterion
  `@held` when the base commit already had the behaviour; a `@held` row expects its `base` cell to
  pass and is `unproven` if it does not (unless a cell where its behaviour is absent proves it).
- **The `old` system.** When the mapping changed (step files or helpers under the features
  directory, config fixtures or parameter types, environment `conditions`, or
  `defaultEnvironments`), or when an `unchanged` criterion was retagged or renamed, it also runs
  against head's code using the base commit's criteria and steps. If it does not pass (or the base
  mapping fails to load or check against head), the row is `moved`.

Each extra system runs from a tree under `.nukadoko/runs/<run_id>/trees/`, builds from that tree's
program, and resolves packages from head's project. A `removed` row has no cells and quotes the
dropped criterion. In a shallow clone, fetch the base commit first; the refusal names the command
to run.

`failed`, `unproven`, and `moved` rows all exit with status `1`. For an `unproven` or `moved`
row, the finding's `do:` line pins the resolved commit hash rather than the mutable ref name so
rerunning it compares against the exact same base.

## Parallel runs, repeats, and shuffled order

- **Parallel runs (`--concurrency <n>`).** Runs up to `n` worker processes in parallel (default
  `1`). The distribution unit is a whole feature file, so work inside one file cannot be split;
  suites spread across many small files gain more than suites in a few large files. Tag a feature
  `@nukadoko:serial` when it must run alone. Wall-clock time falls as concurrency rises until the
  machine runs out of headroom; measuring beats guessing (on one ten-core machine, four workers
  beat eight). Sharding one suite across separate invocations is not available because its records
  would span multiple run ids that no single run summary can describe. Parallelism speeds up
  `nuka run`, though it still launches browsers, so keep the CI split described in
  [ci.md](ci.md): `nuka check` on every pull request and `nuka run` on merge, deploy, or nightly
  builds.
- **Repeats (`--repeat <n>`).** Runs every selected scenario `n` times in one invocation to
  investigate intermittent failures. Every attempt keeps its own record under one run id, and any
  scenario that failed at least once is tallied after the summary as `<passed> of <n> passed`.
- **Shuffled order (`--order shuffled[:<seed>]`).** Runs the selection in a seeded random order to
  expose scenarios that pass only because an earlier scenario left state behind. Feature files are
  sorted first and each file's scenarios second, so a file stays whole at any `--concurrency`. The
  seed appears on stderr, in `run.json`, and in `summary.md`. Pass `--order shuffled:<seed>` to
  reproduce the order. A failed scenario's `do:` line replays the scenarios that ran before it in
  that pass, so an order dependence fails there even if running the scenario alone would pass.
  File order (`--order file`) is the default.

## Why record-discarding retries are out of scope

A retry that reruns a failing step and discards the failed attempt is out of scope permanently,
not merely unimplemented. A green scenario is not proof that its waits are placed correctly: a
wait supplied later by coincidence can make a fragile scenario pass, and only a path without those
coincidences reveals where waits belong. Step records already keep this honest through `polls`,
which distinguishes one immediate attempt from forty attempts spent waiting twenty seconds.
Playwright-style `retries` (and `testInfo.retry`), where only the winning attempt reaches the
final report, erase that distinction to buy a green run. Running a scenario multiple times with
`--repeat <n>` is a different shape: every attempt keeps its own record and the run names which
attempts passed.

Leaving record-discarding retries out does not eliminate the flakes they would have masked.
Third-party scripts and CI runner contention can still fail a scenario whose waits are placed
correctly and turn the run red. A suite that puts `nuka run` on a merge gate needs a person to
triage those failures, because the fix is not always a misplaced wait.

## Walking a scenario step by step

To inspect each step while the system, browser, and fixtures are still open, walk one scenario
interactively:

```sh
nuka run features/greet.feature:3 --step    # run in another terminal or background
nuka step wait
nuka step next 1 --walk 1
nuka step stop 2 --walk 1
```

A walk requires one scenario (`<file>:<line>` or a file with one scenario), one environment, and
neither `--repeat` above `1` nor `--base`. Only one walk runs at a time per project. Pass
`--headed` at the start if a person wants to watch the browser window; a browser launched headless
cannot open a window later, and on Linux `--headed` refuses with `headed-no-display` if neither
`DISPLAY` nor `WAYLAND_DISPLAY` is set.

After each step finishes and its step record is written, the run pauses and captures a screenshot
and an ARIA snapshot of each open page under `pauses/<n>/`. `nuka step wait` prints where the walk
stands and the commands to answer it. `nuka step next <n> --walk <w>` runs the next step;
`nuka step stop <n> --walk <w>` ends the walk there (after hooks and teardown still run, and the
scenario is recorded as `stopped`).

A walked run says so in its summary because the program was open to outside interaction between
steps. It is for understanding a scenario, not for approving one, and `nuka verdict` reports it as
`run-partial`. See [A walk with a person](spec.md#a-walk-with-a-person) and
[nuka step](commands.md#nuka-step).

---

[Japanese](running.ja.md)
