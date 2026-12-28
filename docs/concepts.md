# Concepts

nukadoko runs Gherkin scenarios under typed step contracts and writes a
tool-measured step record for every execution. This page explains the model
behind those contracts, what gets caught before a run starts, who reads each
artifact, and where the guarantees stop. Both the Ruby and TypeScript
engines follow this model; for language-specific syntax, see the
[Ruby reference](ruby/reference.md) and the
[TypeScript reference](typescript/reference.md).

## Why typed steps

Implementations are increasingly generated: someone describes what they
want, and a model produces something plausible. Calling generated code
correct requires a standard fixed *before* generation that does not move.
Otherwise the thing being checked and the thing doing the checking are
drawn from the same distribution.

Acceptance criteria are already that fixed thing, written in natural
language by the people who decide what the software is for. What has been
missing is a rigid mapping between those sentences and an execution that
either happened or did not, tight enough that it cannot quietly drift into
agreeing with whatever got built.

Every step in nukadoko is a typed contract: schemas validated at the
boundary, dependencies declared and checked before anything runs. Every
`Then` declares what it compares and where its expected value comes from.
Every execution leaves a record the tool measured rather than a report an
agent wrote. The natural-language side stays soft because that is where
people think; the mapping underneath is deliberately rigid because that is
the only part that can carry a guarantee.

Gherkin is the substrate, not what nukadoko protects. The format, its
parser, and readers who already understand `Given`, `When`, and `Then`
exist today. nukadoko replaces the parts of classic Cucumber that could not
carry a guarantee: untyped glue, reports that only say `passed`, and
keywords that mean nothing at run time.

The name comes from the fermented rice-bran bed that pickles cucumbers. A
bed is alive: tended daily it matures, neglected it dies. Step definitions
are the same kind of asset, a living culture rather than write-once code.
`nuka check` asks whether the project can run right now. Its notes ask
whether anything is rotting: a `from` declaration nothing exercises, a
pattern no feature binds, a schema field with no description that tells an
agent nothing when choosing between two steps (see
[Checks and notes](spec.md#checks-and-notes)). Notes never change the exit
code unless a job gates on a specific code with `nuka check --fail-on`, and
only a check with no target reports them because whether a step is bound
depends on every feature the project scans.

## Before and after

Promoting a step from regex glue to a typed step leaves the feature line
unchanged. Only the step definition behind it changes.

Before (cucumber-js, positional capture, untyped, stashed on the `World`
object):

<!-- engine: typescript -->
```ts
// features/steps/project.ts (cucumber-js)
import { Given } from "@cucumber/cucumber";

Given("a project {string} exists", async function (name: string) {
  const res = await this.request.post("/projects", { data: { name } });
  const body = await res.json();
  this.project = body; // stashed on World — no schema, no type
});
```

After (typed nukadoko step, named capture, validated schemas,
record-backed):

```ruby
# features/steps/create_project.rb
class CreateProject < Nukadoko::Step
  pattern "a project {name:string} exists"
  description "Create a project and return its id"
  args { string :name }
  returns do
    string :id
    string :name
  end
  mutates true

  def run(request:, args:)
    request.post("/projects", data: { name: args.name }).json
  end
end
```

```ts
// features/steps/create-project.ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a project {name:string} exists",
  description: "Create a project and return its id",
  args: z.object({ name: z.string() }),
  returns: z.object({ id: z.string(), name: z.string() }),
  mutates: true,
  async run({ request }, args) {
    const res = await request.post("/projects", { data: args });
    return res.json();
  },
});
```

- **Named captures.** `{name:string}` binds by name to `args.name`. With
  positional captures, reordering two values of the same type silently
  swaps them. `nuka check` rejects a bare `{string}` before a run starts.
- **Boundary-validated schemas.** `args` and `returns` are validated at
  run time, so `result` in the step record is what the tool checked, not
  whatever a step happened to return. TypeScript validates with its bundled
  zod 4 (custom schemas passed in must be zod 4); Ruby uses nukadoko's
  field DSL.
- **Fixtures declared in the signature.** `request` (and `page` for browser
  steps) is built only when a step names it in `run`, so a step without
  `page` never launches a browser and a project with no browser steps does
  not install Playwright. `page` is Playwright's own object, not a wrapper;
  in TypeScript, `request` is Playwright's `APIRequestContext` too.
- **Relative URL resolution.** `request.post("/projects", ...)` resolves
  against the URL of the program configured under `program`. Without a
  program, only absolute URLs work.
- **Standalone execution.** `nuka do create-project --args '{"name":"acme"}'`
  runs this step alone and prints its step record, with no scenario setup.

## What nukadoko fixes

Each row marks a place where the mapping between a sentence and an
execution used to go soft:

| Classic failure | What nukadoko does |
| --- | --- |
| Duplicate or ambiguous steps | `nuka check` reports duplicate patterns and ambiguous feature lines before anything runs. |
| Untyped shared bag (`this.foo`) | A step validates `returns`; a later step declares `from` to read one named key, checked for order before execution (see [Chaining steps](spec.md#chaining-steps)). |
| Report that only says `passed` | Every execution writes a step record with validated result, HTTP calls and bodies, processes, file changes, unmeasured actions, evidence, environment, and target version. |
| Undefined steps found at run time | `nuka check` fails statically and names the unmatched line. |
| `Then` that asserts in code or acts | A typed `Then` declares claims instead of code; nukadoko compares actual and expected values and records both, while `nuka check` rejects runnable steps in `Then` and claim steps in `Given` or `When` (see [Claims](spec.md#claims)). |
| Scenario that passes regardless of the feature | Environments declare `conditions`; a `@with:<switch>` scenario also runs where the switch is off as a non-failing control, turning `proven` when its `Then` fails there across proof runs and staying `held` when it passes (see [Verdicts](spec.md#verdicts)). |
| Step that quietly mutates state | `mutates` is a trusted declaration enforced before a step runs in a read-only environment; what actually ran stays in the step record for review. |

`mutates` is trusted rather than inferred from HTTP methods. An HTTP
method is only a proxy for write semantics: client-side state and a server
that mutates on GET are invisible to it, while pure reads over POST
(GraphQL, RPC-over-POST, query APIs) look like writes they never made. No
general HTTP-layer rule separates those cases, so nukadoko never infers a
write from a method (see [Keyword semantics](spec.md#keyword-semantics)).
Each measured request stays in the step record with its method, URL,
status, and bodies as a fact for review, not an automated verdict.

## Caught before anything runs

You do not need to read step source files to inspect a project's
vocabulary. `nuka steps --json` lists every step inside the standard
`--json` envelope (`{ schema_version, nukadoko, command, verdict, findings,
steps }`). Any step file that fails to import appears as a
`step-file-import-failed` finding (or `playwright-missing` when Playwright
is absent). An entry under `steps` looks like this:

```json
{
  "name": "add-todo",
  "kind": "typed",
  "patterns": ["a todo titled {title:string} is added"],
  "description": "Create a todo via POST /todos and return the created record",
  "mutates": true,
  "needs": ["request"],
  "needs_browser": false
}
```

`nuka check` accepts the same file or directory targets as `nuka run`, or
checks the whole project with no target (including notes on rot). Before
any browser or server starts, it reports errors such as an undefined line
(and appends `patterned steps no scanned feature line binds:` when unused
patterns exist, helping spot renames before scaffolding a duplicate):

```text
error	undefined-step	features/todo.feature:7	No step definition matches "the todo titled "Walk the dog" is completed"
  do: nuka scaffold --feature features/todo.feature
```

It also catches errors plain glue cannot express, such as a
`from-order-violation` where step B reads a key from step A before A has
run in the scenario:

```text
error	from-order-violation	features/chain.feature:11	Step "archive-project"'s from.projectId needs step "create-project" to have already run earlier in this scenario, but "create-project" is never bound anywhere in this scenario. This line would fail args validation with certainty
  fix: Put a line that runs step "create-project" earlier in the scenario.
```

Run `nuka check --codes` to list every finding code with a one-line
description.

When a feature file comes first, `nuka scaffold --feature <file>` generates
one stub for each undefined line. Patterns follow cucumber-expressions
(quoted text becomes `{value:string}`, integers `{value:int}`, decimals
`{value:float}`), falling back to the literal line with a `note:` when a
capture would be ambiguous or collide with another line. A docstring adds a
string `docstring` field, and a data table adds a `table` field of rows. A
`Then` line stating a value becomes a claim step with a TODO `observe`;
one stating no value gets only a note. Stubs omit `returns` and `from`, so
stderr ends with a `next:` block listing each stub's individual command
with `--replace`, letting you add `--command`, `--request`, `--then`, or
`--from`. `--replace` overwrites a file only while it matches scaffold
output byte for byte and refuses edited files (see
[nuka scaffold](commands.md#nuka-scaffold)).

Running a single step with `nuka do` requires no scenario and outputs a
step record rather than a pass/fail line (timestamps, `evidence`, and
`environment` are trimmed here):

```json
{
  "step_record_id": "step-20260804-224640-50lp",
  "step": "add-todo",
  "kind": "do",
  "args": { "title": "Buy milk" },
  "args_origin": { "title": "command_line" },
  "result": { "id": "5c07a3aa-d06a-4421-a708-9d69d8a238e3", "title": "Buy milk", "done": false },
  "status": "passed",
  "observed": {
    "processes": null, "http": 1, "files": null, "unmeasured": [],
    "program_log": { "trace_id": "9c41d07e5b2a4f60b1e83d7c2a90f415", "stamped": 1, "services": { "main": { "lines": 1, "file": "program-log.main.txt", "stamped": 1 } } }
  }
}
```

`args_origin` records where each argument came from (`command_line` here,
or a capture, docstring, table, or earlier step's result in a scenario).
`observed` holds what the tool measured during the step:

- `processes`: each `run_command` or `runCommand` process, with stdin and selected env values.
- `http`: count of requests logged in `http.jsonl` with bodies.
- `files`: changed files in scratch directories, plus own-process `node:fs` writes in TypeScript.
- `program_log`: log lines carrying the step's trace id for programs nukadoko started (`null` for a `url` service).
- `events`: program execution events when `{events}` is configured (see [Execution events](execution-events.md)).
- `unmeasured`: actions the tool saw but could not measure, so incomplete records are never mistaken for complete ones.

`page_http`, `mcp`, and (in TypeScript) `websocket` appear when used;
unused base channels are `null`. See [Records](spec.md#records) for the
full format.

Compat steps carry no contract, so `nuka check` has nothing to check their
lines against and `nuka do` refuses to run them by name.

## Who reads what

A person approving a change without reading code reads two things: the
`.feature` file (to verify it states what the ticket meant) and the
Markdown run summary (`summary.md`, written to the GitHub Actions job
summary automatically and reproducible with
`nuka report --format markdown --out <path>`). The summary names the
commit, environments, browser, verdict table, a Claims section with each
claim's values, sources, and measured channel (`measured: none` when no
channel holds the value), scenarios no claim judged, unmeasured actions,
and rerun commands. Everything under `.nukadoko/` and every `nuka` command
belongs to
the agent or CI. nukadoko records evidence, not approval: a pull request
review, change ticket, or audit log stays outside nukadoko and points at
the run's commit (see [Review](spec.md#review)).

To inspect each step live, a person can walk one scenario with an agent:
`nuka run <file>:<line> --step` pauses after each step with the system,
browser, and fixtures open. The agent reads the step record and page views
to the person, advancing only on `nuka step next <n> --walk <w>` or
stopping on `nuka step stop <n> --walk <w>`. The summary marks a walked run
as such because the program stayed open between steps; it helps a person
understand a scenario, not approve it (see
[A walk with a person](spec.md#a-walk-with-a-person)).

## Honest limits

- **Step records are not unforgeable.** An agent with shell access can edit
  any file, step records included. What nukadoko removes is relying on an
  agent's *account* of a run: execution and measurement stay with the tool.
- **Claim meaning rests on review.** nukadoko guarantees record honesty
  (labels match real origins, shown values were compared, hidden ways to
  make a claim hold are refused or broken) and surfaces `measured: none`
  and scenarios no claim judged. Whether `contains-text` is strong enough
  instead of `equal`, whether `observe` reads what the sentence names, or
  whether a
  step truthfully matches its description rests on pull request review.
- **`mutates` is trusted, not inferred from HTTP.** Wrong declarations are
  reviewed afterward against the requests recorded in `http.jsonl` (see
  [Keyword semantics](spec.md#keyword-semantics)).
- **What `observed` cannot see.** Both engines record `request`, the
  language's HTTP client (`Net::HTTP` in Ruby; `fetch`, `node:http`, and
  `node:https` in TypeScript), Playwright browser traffic, command-helper
  processes, scratch-directory changes, `program_log`, `events`, and
  wrapped MCP calls. TypeScript also records own-process `node:fs` writes
  and global `WebSocket` events, and lists in `observed.unmeasured` what it
  sees without measuring: processes started without `runCommand` (program
  name and argument count only), Workers, sockets opened or written without
  a recorded request, and post-handshake traffic on WebSockets over
  `node:http` (such as `ws`). It cannot see native addons, child-process
  traffic, child writes outside scratch and working directories, reads from
  pre-existing connections, or `fetch` answered by an interceptor installed
  after nukadoko (such as `msw`). Ruby does not wrap Ruby's filesystem,
  process-spawning, or WebSocket APIs, so its `observed.unmeasured` list
  remains empty.
- **No built-in HTML rendering or record-discarding retries.** Allure
  renders HTML from step records (see [reports.md](reports.md)). Retries
  that discard failed attempts and keep only a passing run are permanently
  out of scope (see
  [running.md](running.md#why-record-discarding-retries-are-out-of-scope)).
- **Compat is ESM-only in TypeScript.** CommonJS suites cannot load
  `nukadoko/compat` without changing module format first (see
  [migrating.md](migrating.md)). In Ruby, cucumber-ruby suites load
  directly (see
  [Ruby reference](ruby/reference.md#compat-steps-the-migration-door)).

If a team does not need a natural-language layer because the same people
decide what to build and write the checks, Playwright Test directly is a
reasonable choice. nukadoko's case begins where those roles are separate,
and grows stronger as more of the implementation is generated.
