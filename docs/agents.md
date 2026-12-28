# Using coding agents

nukadoko is built so a coding agent can drive the whole loop without
assistance, while leaving tool-measured records for a person to review.
Both the Ruby and TypeScript engines share the same CLI loop, bundled
skills, and audit trail.

## The agent loop

Agent-first is a design constraint, not a slogan. An agent moves through
one sequence of machine-readable commands:

1. **`nuka steps --json`** lists the project's step vocabulary, typed and
   compat, with patterns, descriptions, `mutates`, claims, and state
   dependencies.
2. **`nuka describe <step>`** returns one step's full contract, with `args`
   and `returns` schemas rendered as JSON Schema.
3. **`nuka do <step>`** runs one step standalone, prints its step record on
   stdout, and exits with a meaningful status code. The agent reads the
   validated result to choose the next step.
4. **`nuka scaffold`** creates a new step (with `--command`, `--request`,
   `--then`, `--from`, or `--feature`) when the vocabulary lacks an
   operation.
5. **`nuka check`** validates features and steps before starting a browser
   or server, returning structured findings with `fix:` or `do:` lines.
6. **`nuka run`** executes the scenario and writes step records and the
   Markdown run summary that a person reviews on the pull request.

That constraint shaped the core design:

- A step must run on its own, so dependencies belong in its signature
  instead of on a hidden `World` object (which also stops `this.foo` from
  hiding data flow).
- The next call must be able to read a result, so nukadoko validates
  return values instead of discarding them.
- An agent's own account cannot serve as the run record, so the tool
  writes the step record itself.
- End-to-end runs cost a browser and minutes, so every failure a static
  check can catch reliably gets pushed into `nuka check`, letting agents
  correct mistakes through cheap commands before running the suite.

A suite an agent can drive is also a suite a person can debug. Every
command supports `--json`, while rich HTML reporting is delegated to
Allure (see [reports.md](reports.md)).

## Bundled skills

nukadoko ships three skills following the
[Agent Skills specification](https://agentskills.io/specification), so
Claude Code, Copilot, Cursor, Codex, and Gemini CLI can load them:

- **`nukadoko`.** Takes a ticket's acceptance criteria through to a feature
  file and the run that serves as its evidence: read the vocabulary,
  scaffold missing steps, write the feature, run it green, and hand over
  the feature and run summary for human review.
- **`nukadoko-verification`.** Places scenarios under a project's
  verification skill (a control CLI and a feature map): which map claims
  a scenario proves, how the CLI and steps share one library, how a bug is
  reproduced red before fixing, and how evidence outlives cleanup.
- **`nukadoko-dev-tasks`.** Performs chores in the developer's running
  environment (creating a tenant, toggling a flag) by composing existing
  steps into a short feature and running it there (see
  [Dev tasks](dev-tasks.md)).

Install all three for any Agent Skills host, or locate the copy matching
your installed version:

```sh
gh skill install meganemura/nukadoko --all
nuka skill path
```

On Ruby gem 0.7.0 and later, Rails apps bundling nukadoko can also run
`bin/rails hyperdrive:init` (from
[Rails Hyperdrive](https://github.com/rails-hyperdrive/rails-hyperdrive))
to install the three skills under `.claude/skills/`.

Moving an existing suite across has no skill because it happens once; point
the agent at [Working rules](typescript/migration.md#working-rules) in
`docs/typescript/migration.md` for TypeScript, or the
[Ruby reference](ruby/reference.md#compat-steps-the-migration-door) for
cucumber-ruby.

No skill copies facts the CLI itself answers (vocabulary, contracts, and
refusal reasons come from `nuka steps`, `nuka describe`, and stderr),
because copied facts go stale as soon as a command changes. Instead, the
skills carry three safety disciplines an agent will not invent on its own:

- Stop after three failed repair attempts and report where things stand
  instead of guessing further (unless the prompt sets a different budget).
- Ask once before the first run of a step whose contract declares
  `mutates`.
- Never hand-edit a written step record or run summary, and never delete a
  record to obtain a cleaner one.

Without those rules, an agent optimizing for a green run usually picks the
cheapest path to green: a weaker assertion.

## Starting without a skill

An agent running with no skill loaded starts from `llms.txt`, which holds
install facts, the loop, every command, and every finding code in one file.

- In TypeScript, it lives at `node_modules/nukadoko/llms.txt`.
- In Ruby, it sits beside the `skills/` directory that `nuka skill path`
  prints.

Both packages ship `docs/` beside `llms.txt`, so findings that cite the
spec and skill links open locally in the installed copy. `nuka --help` and
`nuka init` end by pointing to `llms.txt`.

## Audited self-healing

When an application changes and breaks a previously valid scenario,
nukadoko structures the repair loop so the deviation stays visible:

1. An agent re-runs the goal adaptively with `nuka do`, one step at a time,
   reading each step record to choose the next call. It discovers what
   works now rather than replaying the broken scenario.
2. Those step records capture the sequence that actually worked, which
   deviates from the scripted scenario. They are the narrative of the
   repair, not its proof, and the agent cites them in the pull request as
   such.
3. The pull request updates the typed steps or the feature file. Its proof
   is the repaired scenario running green: its entry in `run.json` and its
   step records, reviewed like any other change.

Step 2 is the critical safeguard. **Self-healing without an audit trail
lets a suite silently stop testing anything.** A rewritten scenario passes
while hiding that its former check vanished. Here, the reviewer can read a
record of the deviation, and attestation always runs through the scenario
rather than an ad-hoc command sequence. See
[Self-healing, audited](spec.md#self-healing-audited).

This loop does **not** catch another path to a hollow suite: a scenario
that stays intact while its `Then` becomes weaker. A step record shows
what ran and a claim shows what was compared, but neither can tell whether
the comparison still means what the acceptance criterion requires. Pull
request review must catch that gap, as described in
[Honest limits](concepts.md#honest-limits).
