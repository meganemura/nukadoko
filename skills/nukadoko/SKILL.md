---
name: nukadoko
description: Use when turning a requirement into a Gherkin scenario and the run that is its evidence, for a person to review, starting from whatever is on hand, whether that is raw prose with no stated acceptance criteria yet (a ticket, a request, a conversation), acceptance criteria that still need concrete scenarios, a scenario ready to write, a path already explored one `nuka do` call at a time and now worth fixing in a scenario, a browser app whose state cannot be repeated and has to be explored through a Playwright MCP server first, or a scenario a person wants to walk one step at a time, the run paused after each step while the agent explains its record and waits for the person's answer.
compatibility: Requires nukadoko installed in the project, the npm package (run as `npx nuka`) or the gem (run as `bundle exec nuka`); the loop below shells out to it (nuka init, nuka steps, nuka describe, nuka scaffold, nuka do, nuka check, nuka run, nuka step, nuka verdict, nuka judge).
license: MIT
---

# nukadoko acceptance loop

A person approves a change by reading the feature file and the run
summary: the run is the evidence, and where the approval is recorded is
the team's process. The feature is written before the implementation it judges,
from the criteria and never from the program's output, which is what
makes a green run evidence rather than agreement. This file is the order
of work: open the reference a step names when you reach it. `llms.txt`
in the package names every command, flag, and code.

**Which engine.** `nukadoko.config.rb` is Ruby (`bundle exec nuka`,
`references/ruby/`), `nukadoko.config.ts` or `.mts` TypeScript (`npx nuka`,
`references/typescript/`); `nuka` below is that launcher.

## Before the first command

Say in two or three sentences what the loop is for and what it will
touch, then one line for each of these that applies:

- A mutating step that reaches past the project (a real service, a
  shared database, a file outside `scratch`) gets a go-ahead before its first
  `nuka do`, once, not on every retry. A step that writes only under `scratch`,
  or only to a server a fixture or the program in the config started, needs none
  (`references/writing-steps.md`, "Asking before a step changes something").
- A `page` step needs Playwright (in TypeScript a `request` step too), and
  `nuka check` reports `playwright-missing` with the install line: ask before
  adding it. It makes `nuka run` open a browser and take minutes.
- A Playwright MCP server, when the loop explores a browser app whose
  state cannot be repeated, drives the real application with whatever
  login it holds. A click that submits something there needs the same
  go-ahead (`references/exploring.md`).

Run-time output lands under `.nukadoko/`, gitignored, and can hold credentials in plaintext.
nukadoko makes no outbound calls of its own and never commits, pushes, or publishes. Keep the narration short.

## Where to start

Run `nuka` from the directory that holds the config, and `nuka init` first
when there is none (`references/running.md`, "Setting up"); an app to start
needs the program in the config (`references/program.md`). Pick one line:

1. **Prose only** (a ticket, a request, a conversation):
   `references/from-prose.md`, then line 2.
2. **Criteria sentences, no scenario yet**: `references/scenario-rules.md`
   and `references/writing-the-feature.md`, then the loop.
3. **A concrete scenario, or one you can write directly**: the loop.
4. **A path already run** with `nuka do` or a Playwright MCP server:
   write the scenario from what you ran (`references/exploring.md`, "Then
   fix what you found"), then the loop at step 3.
5. **A browser app whose state cannot be repeated** (an account that
   opens once): drive it through the host's Playwright MCP server,
   connected when its `browser_*` tools are listed; a Claude Code host
   adds it with `claude mcp add playwright npx @playwright/mcp@latest`
   once the person agrees. Then line 4 (`references/exploring.md`,
   "Exploring state that cannot be repeated").
6. **A scenario to check step by step with the person**: the walk, loop step 4.

If none is true, ask what this is supposed to do before writing anything.

## The loop

1. **Feature first.** Write the `.feature` from the criteria, by
   `references/scenario-rules.md`, and copy the criteria verbatim under
   `Feature:` (`references/writing-the-feature.md`). Every expected value
   is one the criteria state; a value they do not state is a question for
   a person, not a guess and not a value read off the program.
2. **Steps.** Reuse first: `nuka steps [<feature>]` lists the vocabulary (or
   a file's), `nuka describe <step>` one step. `nuka scaffold --feature <file>` stubs
   each undefined line and prints each stub's own `nuka scaffold ...
   --replace` line. Redo the When that runs a program or sends a request, and
   the Thens that read it, from those lines with `--description`, `--command
   <entry point>` (`--cwd`, `--argv`) or `--request "<METHOD> <path>"`, and
   `--from <step>.<key>` per value an earlier step returns (its producer has
   to return that key already). A step that needs only what an earlier line
   did `requires` its state (`references/states.md`). A Then declares
   `claims`, never `run` (`references/checking-steps.md`). Run each alone
   with `nuka do <step> --args '<json>'` (`references/writing-steps.md`).
3. **`nuka check <feature>`.** Fix every error and read every warning: a
   warning is a question about intent, not noise. Each finding names its
   file, a `fix:` (an edit) or `do:` (a command) line; apply or run it.
4. **Walk it, then `nuka run <feature>`.** First offer the person a walk of a new scenario,
   `nuka run <file>:<line> --step` (`references/reviewing.md`), to see each step do what its
   sentence says. Then run until no table row is `failed`, reading the step
   record a failure names first (`references/diagnosing.md`), then once more
   with `--order shuffled` (`references/running.md`). A red Then, an
   `unexpected-failure`, or a `held` row whose control passed
   (`references/verdicts.md`) is fixed in the code or by asking the person,
   never by weakening it or tagging it away. Read "What this run does not show",
   `measured: none` (`references/reviewing.md`), `undeclared-write`, and each `judgment-` finding (`references/judgments.md`).
5. **Commit before the run you report**, push, and open the pull request;
   CI posts the summary of `nuka run --base <the base>` (`docs/ci.md`). Run
   it first: `unproven`, `moved`, and `intent-` findings are red
   (`references/verdicts.md`, and `INTENT.md` in `references/done.md`).
6. **Decide where the feature lives**, in the same pull request: the
   product's core path moves into `featuresDir`, which `nuka run` runs on
   every commit; a feature for one change stays outside it, named in
   `additionalFeatureDirs` (`references/maintenance.md`).

A lesson from a run becomes an example row, then a rule, then a finding
code (`references/scenario-rules.md`, "How this file grows").

## What not to do

- Don't write a Then from what the program printed, or edit one after a red
  run without the person's word: either is the implementation grading itself.
- Don't fill in a requirement the source never stated (`references/from-prose.md`).
- Don't run a step that reaches past the project without a go-ahead, and
  don't keep fixing one step past three cycles: report where it stands. A
  prompt that gives a different budget overrides the three.
- Don't hand-edit a step record or a run summary: it was measured, and
  editing it turns it back into an unmeasured account.
- Don't act unasked on a note about a step you are not writing:
  report it (`references/maintenance.md`).
