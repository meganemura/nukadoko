# Reports and exports

nukadoko writes machine-readable records during a run and renders human-facing or interchange
formats afterward. HTML rendering is delegated to Allure rather than built into nukadoko.

## Three formats from one run directory

`nuka run` writes only `run.json`, `summary.md`, and the step records. It writes neither Allure
results nor cucumber-messages. `nuka report` renders `markdown`, `allure`, or `messages` afterward
from `.nukadoko/runs/<run_id>/` alone, so a run directory copied from CI, or written by the other
engine, renders the same way and one run can be rendered again in another format.

| Format | Default destination | Reads |
| --- | --- | --- |
| `markdown` | stdout | `run.json` only |
| `allure` | `.nukadoko/export/allure-results/` | `run.json`, `sources.json`, step records |
| `messages` | stdout | `run.json`, `sources.json`, step records |

```sh
nuka run
nuka report --format allure                        # .nukadoko/export/allure-results
nuka report --format messages --out messages.ndjson
nuka report .nukadoko/runs/<run_id> --format allure --out reports/allure
```

When you omit the run directory, `nuka report` selects the newest run under `.nukadoko/runs/`.
`--out` sets the destination path (a file for `markdown` and `messages`, a directory for
`allure`). If no run with a `run.json` exists, `nuka report` refuses with `run-not-found` and exit
code `2`. If an `allure` or `messages` render leaves out part of the run, for example after a step
record was deleted, it reports `report-incomplete` and exits `1`; `markdown` reads `run.json`
alone, so a missing step record does not affect it.

Pass `--json` to print the envelope with `run_id`, `format`, and `written`. With
`--format markdown` or `--format messages`, `--json` requires `--out` so the rendered output and
the JSON envelope do not collide on stdout. See [nuka report](commands.md#nuka-report).

## Markdown run summary

Every `nuka run` writes `.nukadoko/runs/<run_id>/summary.md`, and `nuka report --format markdown`
renders the same document from `run.json` alone. It lists the commit, each environment, the
browser mode, the verdict table per feature with durations and failing steps, a Claims section
with each claim's outcome and measured channel, scenarios judged by no claim, steps with unmeasured
actions, and rerun commands for failed scenarios.

In the TypeScript engine, `nuka run` also appends the summary to `$GITHUB_STEP_SUMMARY` when that
variable is set, so it appears on the GitHub Actions job summary page with no extra configuration.

The first line of `summary.md` is `<!-- nukadoko:run -->`, so a CI step can update the pull
request comment it posted on an earlier push. Render a file for commenting with
`nuka report --format markdown --out <path>`; see [ci.md](ci.md) for the workflow step.

## Allure reports

A classic Cucumber run shows only the attachments a team wires up in hooks.
`nuka report --format allure` populates [Allure](https://allurereport.org/) results straight from
the step records of a finished run with no hook boilerplate: validated step results (which classic
Cucumber discards), traces, HTTP logs, environment metadata, and versions. `categories.json` and
`environment.properties` are written on every render.

Each step in the report includes:

- **Execution timeline.** Built from absolute timestamps: reached stages, every wait with its
  real duration and attempt count, and every Playwright call including assertions. Distinguishing
  one attempt from forty attempts points to opposite fixes.
- **Claim child steps.** Each claim of a `Then` follows the timeline as a child step named by its
  claim line, marked passed or failed, with both values and where each came from as parameters.
- **Page error counts.** Counts of console errors, uncaught errors, and failed requests sit beside
  the step, so a passing step with three uncaught page errors stays visible without opening an
  attachment.
- **Per-step `trace.zip`.** The attached trace covers that single step instead of the whole
  scenario, so a failing step opens directly. The same `trace.zip` stays under the step record and
  opens outside Allure with `npx playwright show-trace <evidence.dir>/trace.zip`.
- **Whole step record attachment.** Attaching the full record keeps the report current whenever
  step records gain new fields.

Because nukadoko writes Allure 2 result files and never HTML, render them with the Allure 3 CLI
(`npm i -g allure`, or `npx allure`):

```sh
R=.nukadoko/export/allure-results
npx allure watch $R --output .nukadoko/allure-report     # live, re-renders as a run writes
npx allure generate $R --output .nukadoko/allure-report
npx allure open .nukadoko/allure-report                  # serve one already generated
```

Do not open a generated report's `index.html` directly over `file://`. The report SPA fetches
`widgets/*.json` at load time, which `file://` cannot serve, yet the header and footer still
render so a broken report looks valid at a glance. This trap commonly hits after downloading a CI
artifact; serve it with `npx allure open` or `npx allure watch` instead.

Always pass `--output .nukadoko/allure-report`. Allure defaults to `allure-report/` in the
repository root, leaving untracked, unignored files behind. Putting the report under `.nukadoko/`
keeps it where `nuka init` already added a `.gitignore` entry.

During iteration, leave `watch` running in one terminal and run `nuka run` followed by
`nuka report --format allure` in another. `watch` serves on a random port (`--port` chooses one)
and opens a browser only with `--open`.

Run `nuka init --allure` to write `allurerc.mjs` at the project root (skipped with a message if
Allure already detects a config file) and create `.nukadoko/export/allure-results/` so `watch` can
start before the first render. Without `allurerc.mjs`, every nukadoko failure collapses into
Allure 3's single built-in "Product errors" category instead of the nine `error.kind` categories.
Projects that do not use `init` can copy
[typescript/examples/allure/allurerc.mjs](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs)
manually.

Re-rendering the same run replaces what its previous render wrote, leaving one copy of each
scenario in the directory. Exported files for a project run are removed with the run once it is
older than the newest `retention.runs` runs (default `20`), so a report shows at most that many
runs. `nuka clean` empties `.nukadoko/export/allure-results/` together with the records. See
[Allure results](spec.md#allure-results).

## Cucumber messages and JUnit

`nuka report --format messages` writes one finished run as a cucumber-messages NDJSON stream so
existing formatters and JUnit-based CI continue to work. Compatibility is verified by passing
nukadoko's stream through `@cucumber/junit-xml-formatter`.

- **Multiple environments.** Because cucumber-messages has no environment field, a
  multi-environment run gives each pickle one copy per environment named `<scenario> (<env>)`.
  `@cucumber/junit-xml-formatter` shows that suffix for an Examples row, but names a plain
  `Scenario` from the Gherkin scenario rather than the pickle, so a plain `Scenario` run in two
  environments appears as two test cases with the same name.
- **Controls and `--base` caveats.** Controls (scenarios run where a condition does not hold) are
  omitted from the messages stream, so JUnit reads a green run as green. However, under `--base`,
  an `unproven` or `moved` row does not become a failed test case in JUnit, so always gate CI on
  `nuka run`'s exit code rather than on the JUnit XML alone. By contrast, Allure keeps each
  control named `<scenario> (control)` with the status it ran to.

See [Messages stream](spec.md#messages-stream).

---

[Japanese](reports.ja.md)
