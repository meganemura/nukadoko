# Migrating an existing suite

nukadoko accepts existing test suites without requiring an upfront rewrite.
Cucumber suites enter through a compat door that runs their current step
definitions on nukadoko's harness, and Playwright Test suites share plain
helper functions with typed steps. Once inside, you can promote steps one at
a time while the rest of the suite keeps running.

All prose here uses `nuka` as the command name. Use your engine's launcher
when running commands locally.

## Choosing a door

Pick the path that matches the suite you have today:

| Starting suite | Engine | Step-by-step guide | Detailed reference |
| --- | --- | --- | --- |
| cucumber-ruby | Ruby | [ruby/migration.md](ruby/migration.md) | [ruby/reference.md#compat-steps-the-migration-door](ruby/reference.md#compat-steps-the-migration-door) |
| cucumber-js + Playwright | TypeScript | [typescript/migration.md](typescript/migration.md) | [typescript/doors.md#compat-steps-the-migration-door](typescript/doors.md#compat-steps-the-migration-door) |
| Playwright Test (no Gherkin) | TypeScript | [typescript/migration-playwright-test.md](typescript/migration-playwright-test.md) | [typescript/doors.md#the-second-door-a-playwright-test-suite](typescript/doors.md#the-second-door-a-playwright-test-suite) |

The Ruby engine has no door from Playwright Test. If a suite is already
shaped as typed steps in a DSL of its own, with no feature files and no
Cucumber glue, skip the compat door and start at
[typescript/migration.md#coming-from-a-typed-step-dsl](typescript/migration.md#coming-from-a-typed-step-dsl).

These guides cover moving an existing non-nukadoko suite in. If you are
already on nukadoko and moving between releases, see
[typescript/upgrading.md](typescript/upgrading.md) for the npm package or
[ruby/CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/ruby/CHANGELOG.md)
for the gem.

## How the compat door works

Both Cucumber engines keep existing patterns, hooks, and World objects working
alongside typed steps in the same scenario, so a partially migrated suite
continues to pass.

The compat door is an entry point, not a destination:

- **First run:** every compat step receives a step record with its status and
  timing.
- **Measured browser and HTTP (opt-in):** once glue opens the harness's
  measured page and request objects instead of launching its own browser or
  HTTP client, step records also gain Playwright traces, screenshots, and the
  page's `http.jsonl` lines. See each engine's migration guide for the exact
  helper names.
- **What stays unavailable until promotion:** compat steps have no typed
  input or output contract, no validated `result` (`result: null` in the step
  record), no `from` chaining, no single-step execution via `nuka do`, and no
  claims in `Then` position. `nuka check` warns on every compat `Then` with
  `then-compat-step`. A green run summary shows only that the steps ran, not
  that stated contracts held.

**Reversibility** differs between unpromoted and promoted assets:

- Unpromoted compat glue remains reversible: in TypeScript, switch the import
  back to `@cucumber/cucumber` (restoring any replaced browser setup); in
  Ruby, remove the config and gem and keep the existing cucumber-ruby files.
- Promoted typed steps use nukadoko's own API, so there is no import to
  switch back and no automatic reverse converter. Because nukadoko does not
  wrap the underlying browser or HTTP APIs, a step's body still moves back by
  hand after dropping its schemas and chaining declarations. See
  [typescript/migration.md#the-way-back](typescript/migration.md#the-way-back)
  and [ruby/migration.md#the-way-back](ruby/migration.md#the-way-back).
- The Playwright Test door is stronger on reversibility: the Playwright suite
  never imports nukadoko, so deleting the feature and step files leaves it
  untouched.

## What the cucumber-js audit found

Migration cost for the TypeScript compat door was measured instead of
assumed:

- **Static audit of eight public suites:** glue from eight public cucumber-js
  suites was read as text without running the suites. When that audit ran,
  none passed on the import switch alone. After the observed blockers were
  fixed, two of the eight had no rejected glue left; the remaining six still
  need a short mechanical pass.
- **Explicit failures over silent drift:** unsupported compat behavior fails
  at import time, in `nuka check`, or on the first `nuka run` rather than
  silently changing semantics. The measured value and ordering differences
  that do not fail are listed in
  [typescript/migration.md#known-limits](typescript/migration.md#known-limits).
- **Executed corpus in nukadoko-lab:** three of those eight suites were
  copied into [nukadoko-lab](https://github.com/meganemura/nukadoko-lab), had
  their compat import rewritten, and were run with `nuka run` (last re-run
  2026-08-16). One passed on the import alone. A second passes since 0.1.0
  widened discovery from `.ts` to `.ts`, `.mts`, `.js`, and `.mjs`. The
  third still fails because a file outside its glue calls a plain `require()`,
  and discovery walks every file under the feature directory; `nuka check`
  tolerates the failure and names the file, while `nuka run` fails fast.
- **Go/no-go blocker for CommonJS:** the TypeScript engine is ESM-only, so a
  CommonJS suite cannot call `require()` on its compat entrypoint (two of the
  eight audited suites were CommonJS throughout). This is about module format,
  not file extension: ES module `.js` and `.mjs` files load like `.ts` and
  `.mts`, while `.cjs` and `.cts` files are reported by `nuka check` as
  `step-file-unsupported-extension`.

For the full blocker list and a worked end-to-end example, see
[typescript/migration.md](typescript/migration.md) and
[examples/migration](https://github.com/meganemura/nukadoko/tree/main/typescript/examples/migration).

## Evaluate against your own suite first

You do not have to migrate anything to check whether nukadoko fits. Paste the
prompt below into an agent working in your repository; it reports on your
suite's shape, migration cost, and risks before any file changes.

<details>
<summary>Evaluation prompt (paste into an agent working in your repo)</summary>

```
You are evaluating whether to adopt nukadoko (github.com/meganemura/nukadoko)
for this project's end-to-end / acceptance tests.

1. Read nukadoko's README and its full design spec, docs/spec.md, to
   understand what it actually does today versus what is only designed.
2. Survey this project's existing E2E / acceptance test assets: feature
   files (or equivalent scenarios), the glue/step code behind them, and how
   CI runs them.
3. Report back under exactly these five headings, in this order:

1. Current state (what test suite exists today): scope, coverage, what
   executes it.
2. Fit (how typed steps + step records would change the way an agent runs
   this suite's checks): which flows become vocabulary, and what the
   explore-execute-decide loop looks like concretely here.
3. First three migration moves: the first commands to run and the first
   slice of steps to bind (e.g. `nuka init`, binding an initial slice of
   steps, promoting the hottest existing step to a typed one).
4. Risks and costs: an estimate of vocabulary size (how many distinct
   typed steps this suite would need), how much of the existing `Then`
   usage only reads and compares (a typed `Then` declares claims, and its
   sentence states the expected value) versus acts or keeps the expected
   value in code, whether the suite is CommonJS, and where secrets currently live
   relative to where nukadoko expects them.
5. Verdict: adopt / trial / not-yet, with the reasoning.

Do not guess at nukadoko internals beyond what its README and docs/spec.md
state. If something is unclear, not yet implemented, or you don't have
access to a document you need, say so rather than assuming.
```

</details>
