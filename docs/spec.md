# nukadoko specification

> nukadoko, a living pickling bed for your Gherkin: typed steps, step records, and an agent-first CLI.

Status: M1 (engine core) implemented (`steps`/`describe`/`do`/`run`/
`check`/`init`/`scaffold`, environments, secrets). M2 (compat,
below) is implemented too (`nukadoko/compat`, typed World measurement, and
a migration guide). Both real-world gates have now been run: typed steps
drafted against real feature files, and the compat door audited against
real cucumber-js glue (below). Still 0.x; of M3+, the Allure results and the
messages stream are both implemented (rendered by `nuka report`), and so are both of M5's skills. Compat gap detection in `nuka check` (the
migration skill's own prerequisite) is implemented too (see docs/typescript/doors.md "Compat steps"
and docs/typescript/migration.md's "The dashboard is `nuka check`"), closing out
M1-M5.

## What nukadoko is

nukadoko is an agent-first engine that runs Gherkin. Humans write and review
the durable artifacts: feature files and typed step definitions, reviewed
in a pull request beside the run summary CI posts there. Agents execute
those artifacts. The runtime supports an agent's
trial-and-error loop. Every step has a typed contract and can run alone from
the CLI. Every execution leaves a step record that the tool wrote, not the
agent. An agent with shell access can write any file, so it can forge this
record. The distinction is that nobody had to ask the agent to produce the
record (see "Out of scope").

Agent-first is a design constraint, not a slogan. An agent must complete the
whole loop without assistance. It discovers the vocabulary
(`nuka steps --json`), reads a contract (`nuka describe`, with schemas as JSON
Schema), and executes one step (`nuka do`, with a step record on stdout and a
meaningful exit code). It then reads the validated result and decides the next
call. If the vocabulary lacks an operation, the agent scaffolds and implements
a new step. A human reviews the PR. Every interface has a machine-readable
form (`--json`), while Allure provides rich reports for humans.

One consequence of that constraint directs how this tool grows.
End-to-end execution needs a browser, a real target, and minutes of time.
Unit tests do not have these costs. In practice, iteration speed depends on
how much of a scenario can be judged wrong **without running it**. For an
agent, this directly determines how quickly its loop of cheap commands can
correct its work. Each declaration in this spec helps pay that cost.
`pattern` and `args` let `check` reject a line before a browser opens.
`claims` lets it refuse a Then that judges in code. `from` lets it reject a scenario when the
step order can only fail. Expanding what `nuka check` can settle is therefore
a first-class goal, not a convenience. After each failed run, the standing
question is whether a check could have caught the failure first. Honesty sets
the limit. `check` only makes a claim when there is only one possible outcome,
because a check that guesses trains people to ignore reliable checks.
A scenario outline with no Examples row is one of those outcomes.
`compile()` either leaves the placeholder text in place or drops the
scenario, and neither result is a boundary that ran. `nuka check` reports
that as `outline-does-not-run`. The feature file keeps the rows. nukadoko
does not generate them, and it does not run a property test. A property
test of the decision stays in the project under test, on the function that
decides. The feature's Examples rows are the boundaries nukadoko itself runs.
Two shapes are warnings, not errors, because each can be what the author
meant. A scenario that judges no claim is `scenario-without-then`: it
passes whenever its steps run without an error, so nothing in it checks
an outcome. That is a scenario with steps of its own and no Then, or one
whose Then lines each bind a step that is not a claim step, such as a
compat step, which judges by throwing or not. A Then in the Background
counts as the scenario's Then. A `*` line has no position, so a scenario
of only `*` lines has no Then and is reported too. An outline
with more than one Examples row and no `<column>` in its name is
`outline-rows-share-name`: every row runs under the same name, so the run
summary shows rows that cannot be told apart.

A nukadoko is the fermented rice-bran bed that turns cucumbers into pickles.
It is alive. Daily care makes it mature, while neglect makes it die. This tool
makes the same claim about step definitions. They are a living culture, not a
write-once test asset, and the agent tends them.

nukadoko deliberately owns as little as possible:

| Concern | Owner |
|---|---|
| Gherkin syntax (Background, Scenario Outline, tables, docstrings, tags) | `@cucumber/gherkin`: the official parser compiles features into flat "pickles" |
| Step pattern matching (`{string}`, `{int}`, custom parameter types) | `@cucumber/cucumber-expressions` |
| Pretty reports | Allure: nukadoko emits `allure-results`, never renders HTML |
| Approval of what-would-prove-what, and where it is recorded | the team's own process: a pull request review, CODEOWNERS, a change ticket, an audit log |
| **Typed step contracts** | **nukadoko** |
| **Execution and measurement (records)** | **nukadoko** |
| **Environments and secrets** | **nukadoko** |
| **Keyword semantics (only a Then judges, and it judges through claims)** | **nukadoko** |
| **The run summary: the evidence of what ran, and which criteria and step files changed since the approved base, as far as its comparison reaches** | **nukadoko** |

## Problem

Two independent forms of rot meet here.

**BDD rot.** In Cucumber, patterns bind step definitions as glue to prose.
The glue library decays without a visible signal. Duplicate steps accumulate,
and undefined steps appear only at run time. Nothing defines the types that a
step consumes or produces. The report can only say "passed" because it has no
record of what was sent or received. Keywords are decoration. Cucumber
executes a Then exactly like a Given, so nothing prevents an assertion step
from mutating state.

**Agent rot.** When an AI agent improvises browser automation for acceptance
checks, it becomes both the executor and the result reporter. The structure
does not prevent the agent from reporting a plausible result without executing
anything. The improvised operations also leave no reviewable artifact.

nukadoko closes both gaps. The operation vocabulary is committed, typed, and
reviewed. The tool owns execution and measures what happened instead of
trusting a person's account.

## Artifacts

Everything nukadoko touches belongs to one of four kinds. The kind depends on
who writes it, whether it belongs in the repository, and its intended lifetime:

| Purpose | Artifact | Written by | Committed | Lifetime | Read by |
|---|---|---|---|---|---|
| Contract | `.feature`, step definitions, `nukadoko.config.ts` | a human | yes | permanent | humans, the engine |
| Measurement | `.nukadoko/runs/<run_id>/`, one directory per `nuka run` (`run.json`, the run's result; `summary.md`, its Markdown summary; `steps/<id>/`, each step record with its evidence; `scenarios/<id>/`, a scenario's own evidence, when it wrote any; `sources.json`, the feature text the run parsed; `exports`, which export files `nuka report` wrote of that run; under `--step`, `pauses/<n>/`, each pause's views and what its pages sent while it waited, and `answers/<n>.json`, each answer `nuka step` wrote), and `.nukadoko/do/<id>/` (a `nuka do` step record) | the tool | no | the newest `retention.runs` runs; a `nuka do` record or an unfinished run, `retention.adHocDays` days | a person reviewing the run (its summary), `nuka report`, `nuka do --use` |
| Walk | `.nukadoko/walk.json`, the state of the newest walk; `.nukadoko/walk.lock/<n>`, which run holds the walk; `.nukadoko/walks-reported/<n>`, a walk's end that `nuka step` printed | the tool: `nuka run --step`, and `nuka step` for `walks-reported/` | no | until the next walk replaces it; `nuka clean` keeps it, since it numbers the walks | `nuka step`, the next `nuka run --step` |
| Export | `.nukadoko/export/allure-results/`, and any other file `nuka report --out` writes under `.nukadoko/export/` | the tool | no | with the run it renders | other tools |

The table names files. The distinctions between its columns answer two
questions: "what happens if this is deleted" and "who gets to change it":

- **Export is disposable because it is derived.** Delete it, and
  `nuka report` renders it again from the run directory. It exists for readers outside nukadoko,
  such as Allure's CLI or a CI formatter. Nukadoko never reads it itself.
- **Only Contract is committed.** Contract is the promise that a human wrote
  and reviewed. Whether the promise ran green is in the run summary CI posts
  on the pull request (see "Review"), kept by the forge with the pull
  request rather than in the repository. Measurement is never committed. `nuka init`
  gitignores its state directory because the working record from one run says
  nothing about the next run.
- **Measurement has a lifetime, and `nuka run` enforces it.** The unit is
  a whole run directory: a run leaves with everything it measured, and
  nothing inside a kept run is removed on its own. At the end of every
  run, the newest `retention.runs` runs (default 20) are kept. A run that
  ended is a `runs/<run_id>/` with the `run.json` it wrote when it ended
  (see "Scenarios (the scripted path)"), dated by its `started_at`: the
  same rule `nuka report` uses to name the newest run, so the two never
  disagree about which run that is. Every older run directory is
  removed whole, with the export files its own `runs/<run_id>/exports`
  lists and its messages stream. A `run.json` that cannot be read, or
  whose `started_at` does not parse, dates no run. A run that may still
  be writing is never ranked: a run in flight and a run that was killed
  have no `run.json` that reads as one, and nothing here removes what it
  cannot prove finished. Such a run directory falls to the age rule below,
  dated by its mtime. The run that applies retention is never removed by
  its own pass, even when newer runs ended first. A `nuka do` record
  (`do/<id>/`) and a run directory with no `run.json` are removed once
  they are older than `retention.adHocDays` (default 7). `nuka do --use`
  reads `do/` records across days by design, which is why they get days
  rather than a run count, and a `--use` on a record that aged out is
  refused with the policy in force, never answered with nothing. Neither
  number has an "off" value; a project that wants more history raises it.
  The defaults are a judgment: the heaviest suite measured so far costs
  about 50 MB per run, so 20 runs is about 1 GB, and fewer would lose the
  failure a person was chasing an hour ago on a suite that runs every few
  minutes. An export file
  is removed only through a run's own manifest, never by age: a results
  directory can be shared with another tool's Allure output, and a file
  nukadoko did not write is not nukadoko's to remove. A manifest line is
  followed only when it resolves, symlinks included, to a file inside
  `export/`, and a manifest only when it is a file of a run directory that
  is not itself a symlink: a run directory copied in from elsewhere does
  not get to name a project file for removal. The line must also name
  what `nuka report` could have written: a regular file, not a directory
  or a symlink, and never a file named `allure-history.jsonl`, in any
  case and under any directory alias. Retention skips
  any other line and goes on removing old runs.
  `nuka clean [--dry-run] [--json]` is the whole-category operation that
  remains. It cleans all three categories together. `--dry-run` prints the
  same plan that the real run would use, but removes nothing. A report
  `nuka report --out` wrote outside the state directory is the caller's
  file, and `clean` does not read or remove it. Under `export/`, `clean`
  removes the files a run's manifest names and the contents of
  `allure-results/`, and nothing else. `export/allure-history.jsonl` sits
  beside `allure-results/`, not inside it, so neither retention nor
  `clean` removes it. It is the only artifact here that a new run cannot
  reproduce.
- **Step records and run.json share one row.** They differ only in
  grain. A scenario's entry in `run.json` and each of its step records
  answer the same question at two resolutions, not two different questions.
  `nuka do` has no scenario or run to write, so it writes only a step
  record. The file split represents grain, not a second concept.

## Typed steps

nukadoko follows Cucumber's layout convention. Feature files and their support
code live together under `features/`. A migrating team can keep its mental
model and directory tree. Typed steps belong in `features/steps/`, with one
step per file: `features/steps/<name>.ts`. The file uses kebab-case, and its
name is the step name.

Discovery walks `featuresDir` for each `.ts`, `.mts`, `.js`, and `.mjs` file.
The step name omits the file's extension. At every depth, discovery skips
`node_modules` and dot-directories such as `.git`, `.nukadoko`, and `.vscode`.
It also excludes `.d.ts`, `.d.mts`, and `.d.cts` type declarations because
they are not step definitions.

Discovery and the `.feature` walk follow symbolic links, so a
monorepo can link shared steps or features into `featuresDir`. A walk enters
each directory once, so a link back up the tree does not loop and two links
to one directory do not list its files twice. A feature that
`featuresDir` or `additionalFeatureDirs` reach by more than one path
is read once, under the first path reached, because files are told apart by
their real path. A link whose target is missing stays in the walk: its import
or read fails, and that failure names the link.

Discovery identifies each `.cjs` and `.cts` file but never imports it. Both
extensions are CommonJS by definition, and nukadoko is ESM-only. See docs/typescript/doors.md "Compat steps" for the same CommonJS decision. `nuka check`
reports the file as `step-file-unsupported-extension`. This report prevents its
definitions from resurfacing as unexplained `undefined-step` findings.

Node loads the config and the step files itself, by type stripping: it
replaces each type annotation with spaces and runs what is left, so the
Node floor is the first release that does that without a flag (22.18 on the
22 line, 23.6 otherwise). Four rules follow from it.

- A step file imports another by its own file name, `.ts` included
  (`import createProject from "./create-project.ts"`). That is the spelling
  `nuka scaffold --from` writes and the one plain `node` resolves. When
  `tsconfig.json`, through its `extends` chain, sets neither option below
  to true, `scaffold --from` writes the `.js` name instead and says so in
  one `note:` line on stderr, so the file it writes passes the project's
  own `tsc` as it stands. A file in that chain that cannot be read (it
  does not parse, or an `extends` names no file) also leads to the `.js`
  name, and the `note:` names that file and why. `tsc`
  accepts the `.ts` name with `rewriteRelativeImportExtensions` or
  `allowImportingTsExtensions`; `nuka init` adds the first when
  `tsconfig.json` names neither. It follows `extends` to ask: a base
  file that names either option is the project's choice. When the
  options come only through `extends`, `init` writes no new
  `compilerOptions` and says on stderr that no file in the chain sets
  either option, or that it could not read one of them. The `.js` spelling TypeScript writes under
  `"module": "nodenext"` (`./create-project.js` for `create-project.ts`)
  still loads under `nuka`, which tries the `.ts` file when the `.js` one
  is absent, but a program run with plain `node` does not.
- Syntax with run-time behavior does not load: an `enum`, a `namespace`,
  and a constructor parameter property. `nuka check` reports the file as
  `step-file-import-failed` at the line Node names, with the rewrite to
  make. `"erasableSyntaxOnly": true` makes `tsc` report the same syntax.
  Node 23.x names no file in that report. When the step file itself fails
  to strip, the line is the one Node names, since Node strips a file
  before the files it imports. Otherwise the finding has no line and
  says the error is in a module the step file imports.
- A name imported without `type` stays an import after stripping, so
  importing a type that way fails with Node's "does not provide an export
  named" error. `import type` (or `"verbatimModuleSyntax": true`, which
  makes `tsc` require it) avoids that. When the name is a type that
  `nukadoko`, `nukadoko/compat`, or `nukadoko/matching`
  exports, such as `IWorldOptions`, the finding says to write
  `import type`. For any other module it cannot tell a type from a typo,
  so it adds nothing.
- A `package.json` with no `"type"` makes Node parse each `.ts` or `.js`
  file twice and print a `MODULE_TYPELESS_PACKAGE_JSON` warning on every
  load. The files still load, so `nuka check` reports it as a note,
  `package-type-missing`, and names the `package.json` to add
  `"type": "module"` to.

Each discovery run loads its files in a module graph of its own, so a
process that discovers twice (a test, a config edited under a running process) runs
every file's top-level code again, and two runs never share a module.

A wide `featuresDir`, such as a repository root, widens the same walk. A build
artifact anywhere in that tree can become glue when its name has one of the
four supported extensions. `node_modules` and all dot-directories remain
excluded for every `featuresDir` setting.

A wider setting changes what `nuka check` does, not only what it finds.
Discovery imports every file that it walks. Thus, a module can read an
environment, open a connection, or write a file during an otherwise read-only
command. If `featuresDir` contains the application and the glue, discovery
executes the application's top-level code. A file a scenario runs as a
process, such as a fake server or a fixture script, belongs outside
`featuresDir` for the same reason: discovery would import it on every
`nuka check`, and a module that starts a child process or listens on a
socket at its top level would do so there.

```ruby
class CreateProject < Nukadoko::Step
  pattern "a project {name:string} exists" # named capture, see below
  description "Create a project and return its id"
  args { string :name }
  returns do
    string :id
    string :name
  end
  mutates true # default true; see keyword semantics

  def run(request:, args:)
    request.post("/projects", data: { name: args.name }).json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "a project {name:string} exists",  // named capture, see below
  description: "Create a project and return its id",
  args: z.object({ name: z.string() }),
  returns: z.object({ id: z.string(), name: z.string() }),
  mutates: true,                               // default true; see keyword semantics
  async run({ request }, args) {
    const res = await request.post("/projects", { data: args });
    return res.json();
  },
});
```

- `pattern` binds the step to Gherkin text. `patterns: [...]` allows
  aliases; giving both concatenates them, `pattern` first. A step may omit
  patterns entirely: then it is CLI-only
  vocabulary for agents, invisible to feature files but importable by other
  steps: a typed building block, whose `args`/`returns` schemas keep the
  composition checked.
- Every parameter in a pattern is named: `{key:type}` binds that capture to
  the args key `key`. Matching strips the names and hands plain `{type}` to
  `@cucumber/cucumber-expressions`: the syntax owner is unchanged, names
  are a thin layer above it. Names are required (an unnamed `{string}` in a
  pattern is a `nuka check` error) because the alternative (binding
  captures to schema keys by declaration order) swaps two same-typed
  values silently when keys are reordered, and no static check can catch
  that. The binding must survive review by being visible in the pattern
  itself. Aliases must all bind the same key set. The same key captured
  twice in one pattern is an error. One args field holds one value, and
  keeping the last capture would drop the earlier one with nothing to
  show that it happened. `nuka check` reports that pattern and `nuka run`
  refuses the binding before the step body runs. Both name the key.
- A pattern's literal text is still cucumber-expressions syntax, not free
  prose: bare `(` `)` mean optional text and bare `/` means alternation, so
  literal occurrences must be escaped, as `\\(`, `\\)`, `\\/` in the
  `pattern` string literal (one backslash in the parsed expression means
  two in TS source), to match literally. Unlike a schema mismatch, an
  unescaped occurrence still compiles and the step registers, and the pattern
  then never matches the pickle text it was written for (hit independently in
  two corpora during validation). `nuka check` does not stay silent: a feature
  line that would match if the pattern were escaped is reported as
  `undefined-step`, with a hint that names the step and the escape. A bare `()`
  with no text inside is an error of its own, `pattern-syntax-error`. A pattern
  no feature line uses is not reported.
- A parameter cannot appear inside an optional group: an inherited
  cucumber-expressions constraint. The constraint binds the group syntax,
  not the parameter itself: a custom parameter type whose own regexp is
  optional (a `{dir:from-dir}` matching `( from '…')?` or nothing) is
  legal, and is the intended way to fold "the same step with a trailing
  location clause" into one definition: pair it with an `.optional()`
  args key. Without a custom type, each variant needs its own step
  definition.
- Aliases are for prose that is genuinely interchangeable at the args
  level: same keys, same `run()` behavior no matter which phrasing
  matched. If `run()` needs to know which variant matched (behavior forks
  on the phrasing itself), give each variant its own step even when their
  key sets coincide; folding them into one alias would hide that fork from
  reviewers.
- Plurals: a pure suffix plural (`message(s)`) uses cucumber-expressions'
  own optional text `(s)`, no alias needed. When the noun itself changes
  shape rather than just gaining a trailing `s`, use a `patterns` alias
  instead.
- The capture-stripping-and-matching pipeline above is also exported on its
  own, as `nukadoko/matching`'s `resolveStaticPattern`: given one pattern
  (`kind: "typed"` or `"compat"`, string or RegExp), it returns either a
  plain text-match predicate or a traceable `ok: false` reason, never a
  silent `false`. It calls the exact matching machinery `nuka run` already
  builds, not a second implementation, so a caller outside this package (an
  editor resolving which step a Gherkin line binds to, for instance) and
  `nuka run` itself can never disagree about what a pattern matches.
  Resolution uses built-in parameter types only: a workspace's own
  `config.parameterTypes` or compat `defineParameterType` calls need that
  workspace's code running to resolve, out of scope for a purely static
  caller.
- `args` / `returns` are zod schemas, validated at the run boundary (args
  before execution, returns after). A validation failure is a failed run; no
  result is stored. Captures are coerced by the parameter type (`{int}` →
  number, custom types by their transformer), then the schema is the
  contract; the mapping is statically checkable (`nuka check`) in both
  directions. A disagreement between the JS type of a built-in capture
  (`{int}`, `{float}`, `{double}`, `{byte}`, `{short}`, `{long}` give a number;
  `{word}`, `{string}`, the anonymous `{key:}`, and `{bigdecimal}` give a string;
  `{biginteger}` gives a bigint) and a number, string, boolean, or bigint
  schema is reported only when the schema does not coerce the captured value.
  A pipe or transform is read through its input side. A union, `z.any()`,
  a preprocess, and a custom parameter type are never reported. `z.coerce.number()` accepts
  a `{string}` and `z.coerce.string()` accepts an `{int}`, and whether
  that particular value parses is settled by the run, so the static check
  stays silent there. A capture with no schema key is an error. So is a **required**
  schema key that nothing on a given line could fill (no capture, no
  table/docstring, no `from`), because that line can only ever fail args
  validation. The second direction went unchecked for a while, on the
  reasoning that a key might be filled some way the tool could not see;
  `from` closed that gap by making the remaining way visible, so what is
  left is genuinely unfillable rather than merely unexplained. A table
  reaches its key as `string[][]` and a docstring as a `string`, so a table
  on a plain string key, or a docstring on an array, number, boolean, or
  object key, is reported as `table-docstring-key-mismatch`. An array key
  with a table, a coercing schema, a pipe, a transform, and a union stay
  silent.
- An args key that the pattern, a table/docstring, or `from` did not fill,
  and that the schema does not declare, follows the contract `nuka
  describe` publishes for that schema. `nuka describe` publishes each object `args`
  schema through `z.toJSONSchema`. A plain `z.object(...)` comes out as
  `additionalProperties: false`, and every path that turns a step's `args`
  into a validated value parses against that same closed shape (`nuka do`,
  `nuka run`, and the `call`
  fixture a part is invoked through, see "Parts"): an undeclared key is
  refused, not silently dropped. `nuka describe` renders that strict args
  schema as the input a caller must supply, so `required` names only keys
  the caller cannot omit: a key with `.default(...)` is absent from it.
  `returns` stays the output schema, where a defaulted key remains
  required, because the value the step produced always includes it. A
  schema that already says what an extra key is (`z.looseObject`,
  `.passthrough()`, or `.catchall(...)`) is published with that catchall,
  `additionalProperties` of `{}` or of the catchall's own schema, and
  those same paths leave the catchall in place. Forcing it closed would
  refuse a key the published contract allows. A key
  `from`/`--use` fills is never flagged, since either can only ever name a
  key the step itself declared. A successful record's own `args` is the
  validated value, so a key a schema's own `.default(...)` filled in shows
  up even when nothing on the line typed it; a failed record keeps exactly
  what was given, which is where a reader needs the raw thing most. A
  part's own `CallEntry.args` (see "Records") stays raw on both outcomes
  regardless: what changed here is what gets accepted, not what gets
  written down.
- A data table or docstring attached to the step binds to the one required
  args key that neither a named capture nor a `from` declaration speaks for
  (tables as `string[][]`, docstrings as `string`), validated by the schema
  like everything else. A step can therefore take one key from an earlier
  step and another from the attachment on the same line.
  Gherkin tables get types for the first time. Zero or several unconsumed
  required keys with an attachment present is a `check`/`run` error; no
  reserved key name exists.
- `from` declares where an args key's value comes from when the pattern
  did not capture it: `from: { projectId: [createProject, "id"] }` reads as
  "`projectId` is the `id` of whatever `createProject` returned earlier in
  this scenario". The executor fills the key in before args validation, so
  the key stays required and the schema keeps saying what the step actually
  demands. A key name, never a transform, and a key may list several
  mutually exclusive producers (see "Chaining steps" for why that limit is
  the point, for how alternatives are resolved, and for what to do when a
  key name is not enough).
- What `returns` carries decides what a failure can be diagnosed from, so
  "return what later steps cite" is the wrong rule to design it by. That
  rule drops every value this step's own correctness depends on but
  nothing downstream reads (the date it computed, the id it picked, the
  name it resolved before sending), and those are precisely the values a
  step record is interrogated for once a run has gone wrong. Returned, they
  are on the step record as validated facts and the question "what did it
  actually send" has an answer; withheld, the answer has to be
  reconstructed from an error message written by someone else's system.
  This is `observed` and `sections`' own measure-and-keep reasoning
  applied to the one field the step itself fills in.
- An observation that claims absence (`visible: false`, `count: 0`, an
  empty string) is ambiguous in exactly the way its presence-claiming
  counterpart is not: the target may genuinely not be there, or the page
  may simply not have finished rendering yet, and those two situations
  produce the identical value on the step record unless the step says
  otherwise. A step whose `returns` can carry absence should carry, beside
  it, whatever proves the read itself was valid: that the page had
  reached a state where absence was a real answer rather than a symptom of
  asking too soon. Without that, every hypothesis a reviewer could form
  from the step record is equally consistent with it, which is what
  unfalsifiable means in practice. Presence needs no such companion:
  `visible: true` is its own proof that the read landed on a rendered
  page, since neither a hidden nor an unrendered element can produce
  `true`. That asymmetry (a positive claim vouches for itself, a negative
  one does not) is the reason to treat the two differently rather than
  applying one convention to both. It bites hardest exactly where it looks
  irrelevant: an acceptance criterion phrased "hidden unless the condition
  holds" is satisfied by the same `false` an unrendered page also
  produces, so a scenario asserting it can go green while the page never
  finished loading: green for the wrong reason, indistinguishable from
  green for the right one without readiness evidence on the step record. A
  tool whose purpose is tying acceptance criteria to an execution that
  either happened or did not cannot treat that as a minor gap; it is the
  gap.
- `mutates` (default `true`): whether the step changes state anywhere it
  touches. Read-only steps declare `mutates: false`.
- A step either runs or claims. The example above runs: `run` acts and
  returns a result. A Then declares `claims` instead of `run`, with an
  optional `observe` that reads the system and an optional `poll`, and
  nukadoko judges each claim (see "Claims"). A claim step has no
  `returns`, `mutates`, or `parts`, and only a Then line binds it.
- `parts` (default `[]`) lists the steps this step's own `run` may call
  through the `call` fixture (see "Parts"). A step that calls none of
  them omits it, the same convention `from` follows.
- `requires`, `gives`, and `ends` (default `[]`) declare the states a
  step depends on and changes when no value carries them, such as a person
  signed in (see "States").
- `returns` may be omitted. It then defaults to an empty object schema,
  and a `run` that returns nothing is recorded as `{}`. This fits a step
  with nothing a later step cites and nothing a failure would be diagnosed
  from, such as a Given that only sets a flag. A step that observes
  something still returns it (see above). A `run` that returns an object with keys fails the step
  with `result_invalid`, whose message names the keys: the record would
  otherwise hold `{}` and the value would be lost while the step passed.
  A declared `returns` keeps its meaning: `run` returns the
  value that schema validates, and returning nothing fails the step with
  a message that says `run` returned nothing. A key whose value is a
  Promise adds that the call inside `run` needs an `await`.
- The `run` body is free TypeScript on the fixtures it destructured.
  Composition is importing another step module and calling its `run` with
  the same fixture bag. Shared helpers live in ordinary modules (e.g.
  `features/steps/lib/`).
- Semantic correctness (whether the implementation truthfully performs what
  the description and pattern claim) is guaranteed by PR review, not by the
  tool. Protect `steps/` with CODEOWNERS.

### Context API

A step's `run` takes a **fixture bag** in a plain destructuring pattern:
`run({ page, section }, args)`. Names use alphabetical order. The executor
builds only the fixtures that the step destructures. If the step names none of
`page`, `context`, and `pageAs`, the executor does not launch a browser for
that step.

The browser behavior is a consequence of the main design goal.
`run({ page }, args)` does not mean "give me the page." The object pattern is
a static declaration that `check` parses without calling `run`. It already
parses `pattern`, `args`, `returns`, and `from` without execution.

Thus, a step declares `page` when the author writes the file. The step does not
request it through an action at run time. `check` parses the source text of
`run`, and the executor builds fixtures from the same declaration. The static
check and execution therefore use one source of information.

`from` established this design for a step's output (see "Chaining steps"). A
static declaration controls execution instead of describing it later. The
fixture bag applies the same design to a resource.

Playwright fixtures use the same destructuring syntax, but this similarity did
not determine the design. For Playwright, the pattern tells its runner what to
construct. For nukadoko, the pattern first gives `check` a declaration. It
becomes a construction instruction as a consequence.

The fixture names:

- `page: Page`: a Playwright Page in a fresh browser context, built from
  `config.browserContext`. The system's base URL (see "Program") is wired into the browser context, so
  `page.goto("/path")` resolves against it. The standard URL rule applies: a
  leading slash replaces baseURL's own path instead of appending to it.
  This behavior was measured with Playwright 1.61.1 and `baseURL:
  "https://demo.playwright.dev/todomvc/"`. `goto("/")` lands on
  `https://demo.playwright.dev/`, the host's own root. It does not land on
  the app under `/todomvc/`. Both `goto("./")` and the absolute
  `goto("/todomvc/")` land on `https://demo.playwright.dev/todomvc/#/`.
  A suite whose app lives under a path uses one of those two forms for its
  first navigation. It never uses a bare leading slash there. The browser
  launches when the step's own bag is built. It launches only when `page`
  or `context` (below) is one of the names the step destructured. It never
  launches earlier or for a step that names neither fixture.
- `context: BrowserContext`: the `BrowserContext` that `page` already belongs
  to (`page.context()`). It is never a second context. It lets a step open a
  second tab with `context.newPage()`. The step does not need the `browser`
  that the executor does not expose (below).
- `await pageAs(name, options?)`: the `Page` of a browser context of its
  own, named `name`, in the same browser as `page`. Its cookies and storage
  are its own, so two people in one scenario stay two people to an app
  that remembers a person by a cookie. `options` is Playwright's own
  `BrowserContextOptions` for that one context, such as
  `{ javaScriptEnabled: false }`, applied over `config.browserContext`.
  `baseURL` is wired in as for `page`; a `storageState` in
  `config.browserContext` is not, because the context is somebody else. The context opens on the first
  call for `name` in the scenario, and a later call returns the same page.
  A later call with other `options` throws `ContextOptionsConflictError`:
  Playwright fixes a context's options when it creates it, so the second
  set could only be ignored. The comparison reads the options as they were
  at the first call, and a key whose value is `undefined` counts as absent.
  A `name` is 1 to 64 lowercase letters, digits,
  and hyphens, starting with a letter or a digit, because it becomes part
  of file names; another name throws `InvalidContextNameError`. The context
  is `page.context()` of the page it returns. Destructuring `pageAs` launches
  nothing; the first call does. See "Several people in one scenario" below.
- `request: APIRequestContext`: a Playwright APIRequestContext built from
  `config.requestContext`, with the system's base URL. As with `page` above, a base URL is optional. A suite that
  calls only absolute URLs across multiple hosts has no single base URL to
  state. Nukadoko does not force a program on it only to satisfy this fixture.
  If there is no base URL and a step passes a relative path, Playwright produces
  the failure. Nukadoko does not re-implement Playwright's URL resolution to
  prevent that failure first.
- `env`: read-only environment variables from the configured envFiles,
  then the system's `env` from the config's `program` over them (see
  "Program"). The file format is under "Environments and secrets". This fixture
  enforces determinism: the process environment is never merged. It
  also enforces secrets redaction: only values that nukadoko loaded, a step
  registered, or a `redactFields` field carried are redactable (see
  "Environments and secrets"). It is not a convenience. The object a step receives is a
  frozen copy of that merged map. Assigning a property throws, so a write
  in one step is not visible to a later step or a later scenario. Reading
  a configured key still returns the loaded value.
- `requireEnv(name)`: returns the same value as `env[name]`. It provides the
  presence check that each step reading a required variable would otherwise
  write. It returns `string`, never `undefined`, because it throws when the
  value is missing. An empty string also counts as missing. An envFile line of
  `KEY=` parses to `""`, not to "key omitted." A step that declares the
  variable as required is equally broken in both cases. The error names only
  the key, never a value. A missing value gives it no value to show. A form
  that never carries values cannot later become a redaction gap. The error
  cannot identify which envFile to fix. This fixture sees only the merged
  result, never the `config.envFiles` list. `env` remains available for the
  rare step that needs every key at once. Every name passed to `requireEnv` is
  recorded in the step record's `required_env` (see "Records"). This happens
  whether the call finds a value or throws. The names use read order and are
  deduplicated. Reading the same value directly from `env` leaves no trace.
  That path is a plain object, so the library never sees the read.
- `baseURL`: the system's base URL for the occasional URL assembled by hand,
  such as a `fetch` call. The common paths receive it as described above.
  It is `undefined` when the tree has no program, or when its system
  has neither `serve` nor `url`. This is valid for a suite that uses only
  absolute URLs. It is not an error state.
- `services`: each service of the system's program by name (see "Services"
  under "Program"), with its `url`, `port`, `root`, `dir`, and `env`, for
  a step that reaches a service other than the primary one:
  `services.billing.url`. A service with no URL has `url` and `port`
  undefined. A name the program does not write throws
  `UnknownServiceError`, which names the services it does write, instead
  of reading as `undefined` and failing later at a request with no host.
  Its values are the same in every scenario of a system.
- `setupResult`: what the system's `setup` gave back (see "Steps reach"
  under "Program"), for a step that reads the test tenant, the account, or
  whatever else the system was set up with: `setupResult.tenant`. It is one
  value per system, the same in every scenario of it, and a JSON value, so
  a `--concurrency` worker reads what the system made. In a system whose
  program declares no `setup`, or whose `setup` gave nothing back, reading
  it throws `SetupResultMissingError`, and `nuka check` reports
  `setup-result-missing` before anything runs.
- `resultOf(stepModule)`: returns the validated result from that step's most
  recent successful execution in the current scenario. It returns `undefined`
  under `nuka do` or when the step has not succeeded yet. This is the scenario
  path's data channel. It is deliberately not a World. Nothing can write to
  it. Code can read only results that passed their `returns` schema. The
  dependency is a visible `import` of the other step module. That step's own
  schema types the dependency, and the diff exposes it for review. A feature
  line such as "that listing is closed" is implementable exactly when its
  referent produced a validated result. `from` (see "Chaining steps") is the
  declarative form of the same read. Use it first. `resultOf` remains for reads
  that a key name cannot express. Passing a `Step` that discovery never
  registered throws instead of returning `undefined`. See "Chaining steps"
  for the mistake that this rule catches. Inside a claim step it throws:
  a claim step takes an earlier step's value through `from` alone, so the
  record names where the value came from (see "Claims").
- `await call(stepModule, args)`: runs one of this step's declared `parts` and
  returns its validated result (see "Parts"). The part's own `args` schema
  validates the args. Its `returns` schema validates the result. The call is
  recorded under `calls` on this step's own step record. A step that `parts`
  does not declare throws instead of running. A step that discovery never
  registered also throws instead of running.
- `section(label: string): void`: marks that execution reached a named stage.
  It is synchronous and has no return value. It has no matching "end" call.
  Every call is appended to the step record's `sections` in call order (see
  "Records"). A step that never calls it has no `sections` key. This is the
  same convention that `used` follows. It is intentionally a bare marker, not
  a function that wraps a block (`section(label, fn)`). A wrapper would have
  to define the meaning of nesting, an early `return`, and an `await` that
  crosses its boundary. Those definitions are not required for the question
  that this fixture answers. It records where execution stopped, not the
  shape of the block that stopped.
- `await poll(fn, { description, timeout, interval })`: the submit-poll-fetch
  loop for a requested state that does not exist yet. `fn` returns `undefined`
  until the state exists. `poll` returns the first defined value. If the
  `timeout` budget ends first, `poll` throws `PollTimeoutError`. The budget
  includes the attempt in flight, so that attempt ends when the budget ends,
  and a value that arrives later is not returned. `timeout` and `interval`
  must each be a finite number of milliseconds greater than zero. Omitting
  either one uses its default: 30000 for `timeout`, 500 for `interval`.
  `NaN`, `Infinity`, zero, or a negative number throws `InvalidPollOptionsError`
  before the first attempt. Every completed
  call is stored in the step record's `polls` (see "Records"). The record shows
  the attempt count, the wait duration, and the outcome. The value that `fn`
  polls for is a contract choice, not an implementation detail. It cannot be
  the observed target's own presence. A target whose correct passing state is
  absence would then be indistinguishable from one that has not rendered yet.
  Polling for presence would prevent `fn` from returning the answer that the
  step must give. Instead, poll for the condition that makes a verdict about
  the target possible. Examples include a loading flag becoming false, a
  count becoming defined, or anything the page always renders after its data
  arrives. Read the target only after that condition resolves. A direct browser
  wait through `page.waitForSelector` or `waitForLoadState` waits in the same
  way, but it leaves no record. Using `poll` adds `at`, `attempts`, `waited_ms`,
  and `outcome` to the step record. These fields provide the only way to
  distinguish "resolved on the first attempt, the wait did nothing" from
  "resolved four seconds in" after the event. This is the same boundary between
  self-reporting and measurement that the Allure results mark with their
  `declared:` prefix (see "Allure results"). Here, that boundary separates a
  wait that the tool measured from one that occurred invisibly in Playwright.
- `evidence.attach(name, body)` / `evidence.path(name)`: fills the one gap that
  the other fixtures do not cover. Every other fixture above returns something
  that the harness collects by itself. Previously, no fixture accepted
  application-specific evidence that only a step can produce. Examples include
  a DB snapshot, a file outside the scratch directories that a child process
  wrote, and the whole of a response body past the 16 KiB http.jsonl keeps.
  `attach` writes `body` (`string | Uint8Array`) into this execution's own
  evidence directory. It records the file in the step record's
  `evidence.attachments` (see "Records"). Two calls with the same `name` keep
  both files and never overwrite the first file. A `name` that differs only
  by case is the same name for this purpose, so the second call is suffixed
  the same way and the two cannot land on one file on a case-insensitive
  volume. `path` is Playwright's own
  `testInfo.outputPath()`. It allocates a collision-free absolute path under
  the same directory without writing anything. The step record lists only a
  path that a step wrote to before execution ended. A call to `path()` without
  a later write adds nothing. Both methods are on one object because they need
  the same information from the executor: the directory for this step's own
  evidence. A step needs one method about as often as it needs the other. A
  `name` that contains a path separator is refused. A `name` equal to `.`,
  `..`, or the empty string is also refused. A `name` of `record.json`,
  `final.png`, `trace.zip`, `http.jsonl`, `program-log.<service>.txt`,
  `program-log-late.<service>.txt`, `events.<service>.jsonl`,
  `events-late.<service>.jsonl`,
  `events-read.jsonl`, `mcp.jsonl`, or `judged` (the directory a claim step's
  `judged_view` goes in), under `nuka do` a `name` of `system` (the system's
  directory beside the record), or a `name` of the shape
  `process-<n>.stdout.txt`, `process-<n>.stderr.txt`, `process-<n>.stdin.txt`, or `process-<n>.json`, is refused too,
  including a spelling that differs only by case (`ReservedEvidenceNameError`). Those
  are files the harness writes in that directory, and a step name that
  landed on one of them would replace it. Nukadoko never silently rewrites
  these names. A loud error at the call is better than letting a step trust a
  name that it did not request.
- `scratch.dir(prefix?)` / `scratch.copy(source)`: temporary directories a
  step can write into freely. `dir` creates an empty directory under the OS
  temporary directory and returns its absolute path; the name starts with
  `prefix` (default `nukadoko-scratch`), and a prefix that holds a path
  separator throws `InvalidScratchPrefixError`. `copy` copies `source` into a
  new directory and returns that directory: a directory's contents land at
  its top, a file lands in it under its own name. A relative `source`
  resolves against the project root. Every directory is removed when the
  scenario ends, whether it passed or failed (for `nuka do`, when the
  execution ends). The step
  record lists each one in `evidence.scratch` (see "Records"). Cleanup is
  the executor's job because only the executor knows when a scenario has
  ended; a step that removed its own directory would put cleanup into the
  scenario, and one that forgot would leak it.

Where a wait belongs is a contract question, not a convenience one. A step
that writes to a system whose effect lands elsewhere asynchronously is not
finished when the write is accepted; it is finished when the effect is
visible to whatever the next step will look at, and the wait belongs
inside that step, the same rule as "a contract says what the step
demands", read forward instead of backward. Putting it in a later step
instead appears to work, because that step waits and the scenario passes,
but the wait is then attached to a path rather than to the operation that
needed it: another scenario reaching the same state by a route that skips
that step waits for nothing and fails. What surfaces is one scenario going
red while its siblings stay green, which reads like a property of that
scenario and is not one. A green scenario is no evidence that its waits
are placed correctly, every wait it needed could have been supplied by
coincidence, further down. Only a route that does not pass through them
can show where they actually belong.

`page` and `request` hand back Playwright's own `Page` and
`APIRequestContext` rather than types of nukadoko's own. That is a choice
with a cost, and it is stated as one (see "Out of scope").

`expect` is not a fixture, and a Then does not call it: a Then declares
claims (see "Claims"). A step that runs may still import it, `import {
expect } from "playwright/test"`, to wait for a state before it acts. Whether a matcher asserts exactly as it would in
a Playwright test does not follow from what it is called on:
`toMatchAriaSnapshot` (a locator), `toHaveScreenshot` (`page`), and
`toMatchSnapshot` (a plain value) each throw `"<name>() must be called
during the test"` outside the runner (measured against Playwright 1.61.1),
the same three shapes `toBeVisible`, `toBe`, and `expect.poll` take
without incident. What decides it is whether the matcher reads or writes a
snapshot file keyed to the runner's current test, and a step has none.
What a Then would ask of a locator's tree it claims with
`fits-aria-snapshot`, whose ARIA snapshot nukadoko takes (see "Claims").
This follows from the same rule every other fixture answers to: a
fixture carries only what the executor must inject, and `expect` needs
nothing the executor owns (assertion evidence already reaches the step
record through the trace, `actions`, see "Records"), so making it a fixture would
add a member with nothing behind it but Playwright's own already-public
export.

`browser` is not a fixture either, and this one is a refusal, not an
omission. `context` is a fixture (the one `page` already belongs to,
nothing new to launch), so a step that needs a second tab reaches for it
via `context.newPage()`. `browser` itself would let a step call
`browser.newContext()` and mint a context the executor never sees:
unmeasured, untraced, outside every step record the run writes. Leaving the
name out of the bag is what keeps that path always unreachable, rather
than a convention a step has to remember not to break.

#### Several people in one scenario

Some acceptance criteria have more than one person in them: a host and a guest, a buyer and a seller. Each acts
from a device of their own, and the app tells them apart by a cookie.
`context.newPage()` gives a second tab in the same cookie jar, so it cannot
play a second person. `pageAs(name)` is the measured way to a second
context. The executor opens it in the browser it launched and gives it
every subscription the default context has, so it records into the same
step records:

- http.jsonl lines, each with `"as": "<name>"`;
- `page_events` entries, each with `as`;
- one trace chunk per step or hook that called `pageAs(name)`, written as
  `trace.<name>.zip` beside `trace.zip` and listed in
  `evidence.named_traces`; its `actions` join the default context's on one
  timeline, each with `as`;
- a final screenshot, `final.<name>.png`, in the scenario's
  `evidence.screenshots`, with `as`.

The contexts close when the scenario ends, after their screenshots, and
the browser closes after them. A chunk opens on a step's first call for
that name, the same lazy rule as `page`: a step that does not call
`pageAs("aki")` has no `trace.aki.zip`, even when aki's page is still open
from an earlier step.

Four other shapes were considered and refused.
`ctx.page({ as: "aki" })` changes `page` from a value into a function,
which breaks every step that destructures it, and a typed step has no
`ctx`. A `browser` fixture is refused above. A context per person declared
in `nukadoko.config.ts` puts the scenario's people into project
configuration, where a new person is a config change instead of a line in
the feature file. A project fixture that gives each person a host name of
their own (`aki.localhost`) in the one context works only for an app that
scopes its cookies to the host, needs a DevTools Protocol call per tab to
turn scripts off, and is a fixture that drives the app before any step
names it. `pageAs` takes a name at run time because the
people are the scenario's data, not something a destructuring pattern can
list; destructuring `pageAs` is still the static declaration that `check`
reads (`needs_browser`, `playwright-missing`).

`check` adds no finding for `pageAs` itself. The name is an argument in
the step body, which `check` does not read, so a wrong name is not
something it can know before the run. The run refuses it at the call.

Two shapes are refused outright rather than silently mis-parsed: a
destructured fixture with a default value (`{ page = ... }`) and one
collected through a rest property (`{ ...rest }`). Both defeat the same
static reading this section opened with: a default value corrupts the
name `check` would otherwise read cleanly, and a rest property's own bound
names are not knowable without actually running the destructuring, which
`check` must not do. Neither loses anything a fixture legitimately needs:
a fixture is always present once it is named, so a default value has
nothing to default from, and every fixture a step needs can always be
named explicitly. `check` and `nuka run`/`nuka do` share one judgment for
all of this (the same "one judgment, two callers" shape "Chaining steps"
already uses for `from`), so a step never passes `check` and then fails
this refusal at run time, or the reverse. An unknown fixture name, a
default value, or a rest property refuses execution before it begins, the
same "never began" outcome an undefined step already gets, never a step
failure.

An unknown name that is one of the step's own args keys gets the fix in
the same message: args are `run`'s second parameter, so a step that needs
no fixture writes `run({}, { sum })`. There is no one-parameter `run`
that takes args alone. `run({ page })` with one parameter already means a
step that needs `page` and no args, and TypeScript cannot type one
parameter position as either the fixture bag or the args.

That reading is exposed outside `check` too: `nuka steps --json` reports
each typed step's own destructured names as `needs` (alphabetized, `[]`
when the step needs none) and `needs_browser` (whether `page`, `context`,
or `pageAs` is one of them). An agent picking a scenario can therefore see which ones
never open a browser at all before running any of them; a browser-using
scenario costs minutes and a real target that an API-only one does not.
`needs` is `null`, not `[]`, for the one `run()` this same static reading
cannot parse (a default value, a rest property, a bare identifier where a
destructuring pattern belongs); `needs_error` on that entry carries why,
and `needs_browser` is absent alongside it, since a browser-need verdict
this file cannot derive is not one it states. That step's own
name/patterns/description still come through: one unreadable `run()` does
not take the rest of the listing down with it. The call's own top level is
the envelope every `--json` prints, with `steps` beside `findings`, not a
bare array of steps; a `step-file-import-failed` finding (with `file` and
`message`) names every step file whose own import failed, and `findings`
is `[]` when nothing did (see "Tolerant reporting, fail-fast execution"
below).

For the one un-migrated shape among those, `run(ctx, args)`'s own bare,
un-destructured first argument, the same call also reports `needs_inferred`: a
lexical guess at that step's fixture needs, read by scanning `run`'s own
source text for that argument's member accesses (`ctx.page`) and filtered
down to known fixture names. It is a field of its own, never merged into
`needs`: `needs` is read from a destructuring pattern and is what the
executor actually builds before a step runs, while `needs_inferred` is a
guess about a step that cannot run yet, and folding the two together would
state something as certain that this reading cannot back. `needs_browser` is
never inferred alongside it, the same absence `needs: null` already gets
above. The scan is not exhaustive on purpose: it never follows an alias
(`const c = ctx; c.page()` goes unseen), so a reader must take it as a
starting inventory, not a finished one. It is present only when the throw
carried an identifier to scan by at all; a default-value or rest-property
throw leaves nothing to key a scan on, so `needs_inferred` is simply omitted
for those, exactly as it is for a step with no error to infer from in the
first place.

A local variable that happens to share a name with a fixture shadows it,
and only one shape of that mistake is caught before anything runs:
declared directly in `run`'s own top-level body, it collides with the
destructured parameter itself, and esbuild refuses to transform the file
at all (`The symbol "page" has already been declared`). Declared inside a
nested block instead, an `if`, a loop, a callback, the same collision
loads without complaint: `tsc` sees an ordinary local binding, typed
consistently on its own terms, and has nothing to flag, and `check` parses
only `run`'s first-argument pattern, never the body behind it, so it has
nothing to read there either. What surfaces is only the moment execution
reaches the shadowed name, and it does not reliably fail even then:
Playwright deliberately mirrors method names like
`click`/`fill`/`hover`/`screenshot` across `Page` and `Locator`, so a
`page` shadowed by a `Locator` goes on answering to the same calls the
step would have made against the real one, and can silently act on a
different element instead of throwing. Receiving the fixture through the
destructuring pattern's own alias syntax avoids the collision entirely:
`run({ page: pwPage, section }, args)` leaves `page` free to bind to
anything inside a nested scope, because there is nothing left for it to
collide with. This changes nothing about the contract: `fixtureParameterNames`
reads the name to the left of the colon, so `{ page: pwPage, section }` and
`{ page, section }` both read as `["page", "section"]`, and `needs`,
`needs_browser`, and fixture resolution all follow from that same list.
nukadoko does not detect the shadowing itself today; nothing above should
be read as a claim that it does.

### Fixtures

The fixture bag in "Context API" is closed.
It contains only `page`, `context`, `pageAs`, `request`, `env`, `requireEnv`,
`baseURL`, `services`, `resultOf`, `call`, `section`, `poll`, `evidence`, and
`scratch`.
`page`, `context`, and `request` are Playwright's own objects, `pageAs`
returns one, and `playwright` is an optional peer dependency of this package.
A project installs it only when a step or fixture uses one of the four.
The package is loaded when one of them is first built, never when a command
starts, so `nuka init`, `nuka check`, and a run with no such step work without it.
When it is missing, building the fixture fails the step with one line that
names the step and the command `npm install -D -E playwright@<version>`.
`nuka check` reports the same line first, as the error `playwright-missing`,
once for each step that a checked feature line binds and whose fixtures build
`page`, `context`, `pageAs`, or `request`, directly or through `config.fixtures`.
The text output prints every such step as one finding, `(<n> steps)` in
its location column, with each step's line and what it builds under it
and the install line once; `--json` keeps one finding per step.
It resolves `playwright` the way the run loads it and builds nothing, so
`nuka run` stops before any step runs.
A step defined in a step file that no checked line binds is not reported.
A step file that imports `playwright`, `playwright-core`, or
`@playwright/test` itself does not import at all when that package is
missing. `nuka check` reports that file as `playwright-missing` too, in
place of `step-file-import-failed`, with the install line for the package
it imports and one message for every such file, so the text output prints
them as one group with one install line.
A step file that reaches the package through another project file (a
helper, or another step file) is reported the same way, with the same
install line; its message names the file that imports the package. An
import from inside `node_modules` keeps Node's own message, because an
installed package that cannot find its own dependency is a broken
install that this install line is not known to fix.
The commands that import step files without running the check
(`nuka run --no-check`, `nuka do`, `nuka steps`, and `nuka describe`)
report such a file with the same message, and `nuka run --no-check` and
`nuka do` name the install line as their `do:` line, a command a shell runs as written.
The type declarations follow the same rule: the three are typed as
Playwright's own types when `playwright` is installed and as `any` when it
is not, so a project's own `tsc` passes without it, `skipLibCheck: false`
included.
A step can also need a project resource, such as a tenant, a seeded database,
or an uploaded fixture file.
Previously, the step had no suitable place for the cleanup code.
Cleanup inside the step adds something that is not an acceptance condition to
the feature file.
Omitted cleanup leaks the resource.
`nukadoko.config.ts` provides the required place:

```ruby
Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  use.(t)
  destroy_tenant(request, t)
end

Nukadoko.fixture(:seededDb, scope: :process) { |use| use.(seed_db) }
```

```ts
export default defineConfig({
  fixtures: {
    tenant: async ({ request }, use) => {
      const t = await createTenant(request);
      await use(t);
      await destroyTenant(request, t);
    },
    seededDb: [async ({}, use) => { await use(await seedDb()); }, { scope: "process" }],
  },
});
```

A fixture is a bare function or a `[function, options]` tuple.
Playwright fixture definitions use these two shapes too.
Therefore, `base.extend()` accepts an unchanged fixture when all its
dependencies are `page`, `context`, `request`, or `baseURL`.
This shared subset describes the definition shape only.
It is not a broader compatibility promise.
Playwright's runner does not understand a fixture that destructures `env`,
`section`, `poll`, `resultOf`, `call`, `evidence`, `scratch`, or another nukadoko-only name.
nukadoko also refuses `auto: true` and explains the reason in its message.
That option lets Playwright build a fixture that no consumer requested.
The feature file must name everything that ran, so nukadoko cannot build an
unrequested fixture.
This package claims only that it accepts the same definition shape.
It does not claim broader Playwright fixture compatibility.

Do not put one shared `fixtures.ts` behind both runners.
TypeScript applies contextual typing only to an inline object literal.
A fixture map in a plain `export const` loses that typing and fails under
`strict`.
For nukadoko, pass the same object literal through `defineFixtures` from the
`nukadoko` package.
TypeScript then treats the object literal as inline.
Both `request` and `use` get full types without manual annotations.
A dependency on another user-defined fixture still has the type `unknown`.
Its declared type would require self-referencing inference.
This package does not implement that inference because it only worked through
an undocumented compiler behavior during measurement.

A step that destructures a project fixture needs that fixture's type too.
A step's `run` receives `FixtureBag`, and a project adds a fixture to it by
augmenting `StepFixtures` in `nukadoko.config.ts`:

<!-- engine: typescript -->
```ts
declare module "nukadoko" {
  interface StepFixtures {
    tenant: Tenant;
  }
}
```

`tsc` needs the augmentation.
Without it, a step that destructures `tenant` fails with
`Property 'tenant' does not exist on type 'FixtureBag'`.
`nuka check` does not need it, because it reads fixture names from the
source text.

A fixture destructures its first argument in the same way as a step.
`check` reads the fixture dependency names from the source text without
calling the fixture.
It reads step dependencies in the same way.
A fixture can name a builtin dependency: `page`, `context`, `pageAs`,
`request`, `env`, `requireEnv`, `baseURL`, or `services`.
A scenario fixture can also name `resultOf`, `section`, `poll`, `evidence`, or
`scratch`.
Those record on the step that caused the fixture to be built, and they do not
need the step boundary to exist yet.
`call` is not one of those names.
A fixture runs while its dependencies are built, which is before the step
boundary opens, and `call` reads that boundary.
A fixture that names `call` can only throw.
`check` reports it as `fixture-structural-violation`.
`nuka run` and `nuka do` refuse it before any step starts, the same way they
refuse an unknown fixture name.
A fixture can also name another `config.fixtures` entry.
Resolution follows Playwright's `extend()` model, so later layers can depend
on earlier layers.
Thus, a fixture can depend on another fixture, which can depend on a builtin.

A fixture can override a builtin.
For example, a `page` fixture can wrap the page that the executor launches:
(`page: async ({ page }, use) => { page.setDefaultTimeout(10_000); await
use(page); }`).
In this case, the dependency `page` refers to the underlying builtin.
It does not refer to the overriding fixture, so this dependency is not a cycle.
An override that destructures none of `page`, `context`, and `pageAs` cannot
return a page that the executor still owns and measures.
Therefore, `check` refuses it with `page-override-unowned`.

An override can also add a dependency.
A `request` override that destructures the builtin `request` and a
project fixture builds that fixture before every step that sends a
request, and hands back the builtin unchanged.
The program under test is not such a fixture: the config's `program` starts
it once per system, so a run can name which program answered (see
"Program").

A project that already declares its own `scratch` fixture keeps it.
Its `config.fixtures` entry replaces the builtin at run time, as any
override does.
Its type wins too: a project types its own fixture by augmenting
`StepFixtures` (`declare module "nukadoko"`), and `scratch` is not a member
of that interface, so a declaration with a different shape still compiles.
A step's `run` receives `FixtureBag`: `StepFixtures`, plus each replaceable
builtin (`ReplaceableFixtures`, today only `scratch`) that the project did
not declare under the same name.

Two scopes exist.
The default `scenario` scope rebuilds a fixture for each scenario or each
`nuka do` execution.
It tears the fixture down at the end of that scenario or execution.
The `process` scope builds a fixture when a step first names it during a
`nuka run` invocation.
The step can name it directly or through another fixture.
nukadoko tears it down after every scenario in that process finishes.
At the default concurrency of 1, that process runs the whole invocation.

The `worker` scope does not exist because a worker is a process.
`nuka run --concurrency <n>` runs scenarios in `n` worker processes, so
`process` already names one worker.
Under `nuka do`, one execution contains both complete lifetimes.
Therefore, a `process` fixture behaves like a `scenario` fixture in that command.

A `process` fixture can depend only on other `process` fixtures and four
builtins: `env`, `requireEnv`, `baseURL`, and `services`.
The values of these builtins do not depend on a scenario context.
`fixture-scope-violation` refuses a dependency on `page`, `context`, `pageAs`, `request`,
`resultOf`, `call`, `section`, `poll`, `evidence`, `scratch`, or a `scenario` fixture.
A dependency on `call` is refused for every fixture, not only a `process` one,
because `call` needs the step boundary.
A `process` fixture can outlive the scenario that would supply any of these values.

`process` names one address space.
It does not name one `nuka run` invocation.
A fixture value is a plain JavaScript object and cannot cross into another process.
Thus, this scope always means "once per process."
A `nuka run --concurrency <n>` invocation uses `n` processes, so it builds the
fixture `n` times.
The two lifetimes coincide only at the default concurrency of 1.
Do not use a `process` fixture for an action that must occur exactly once in the system.
Examples include a database seed, a migration, or a mock server that owns a port.
Each additional process performs the action again.

Teardown uses the reverse build order, whether the step passes or fails.
A step failure does not make fixture cleanup optional.
SIGINT, SIGTERM, or SIGHUP during `nuka run` or `nuka do` does not make fixture cleanup optional either.
The process that built the fixtures tears down the scenario-scope cache, disposes the context, tears down the process-scope cache, and exits with 128 plus the signal number.
`use()` receives `"failed"`, because that invocation did not finish.
A second signal exits at once.
A `runCommand` process that a step still runs gets each signal at once, before the teardown starts: on POSIX it runs in a process group of its own, which a terminal's signal does not reach (see "Records").
Under `nuka run --concurrency <n>` the parent forwards each signal to every worker.
On the first, each worker tears its fixtures down and exits, no further worker starts, and the parent prints the summary of what was written and exits with 128 plus the signal number.
On the second, each worker and the parent exit at once.
Each worker runs in its own process group, so a signal to the terminal's group reaches it only through the parent.
When the parent ends without forwarding (a SIGKILL, or a killed process group), each worker treats that as its first signal and tears its fixtures down.
When the parent ends after it forwarded a signal, each worker finishes the teardown that signal started.
A worker learns that the parent ended when its IPC channel closes.
Project code that calls `process.disconnect()` in a worker closes that channel too, so the worker says so on stderr and stops as if it had received a signal.
A worker's stdin is empty, so a step that reads it gets end of file at once.
On Windows the parent does not forward, because every process on the console already receives Ctrl-C.
This reverse order is correct because nukadoko builds and tears down fixtures
*serially* within one process.
The reverse order makes each dependency outlive its dependents.
`nuka run --concurrency <n>` keeps this rule.
Each worker is a process that runs its own scenarios in order, and a worker
never sees another worker's fixtures.
Therefore no scenario can tear down a dependency that another scenario still uses.
This rule is one reason nukadoko runs scenarios in worker processes rather than
concurrently inside one process.
Concurrency inside one process breaks the rule by timing, rather than by fixture
graph shape, and `check` cannot see timing.

Setup cannot know the outcome of the step that named the fixture.
For `process` scope, setup cannot know the outcome of the run.
Therefore, the fixture function does not receive the outcome as a second argument.
Instead, `use()` returns the outcome:

```ruby
Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  outcome = use.(t)                      # "passed" | "failed"
  destroy_tenant(request, t) if outcome == "passed"
end
```

```ts
tenant: async ({ request }, use) => {
  const t = await createTenant(request);
  const outcome = await use(t);          // "passed" | "failed"
  if (outcome === "passed") await destroyTenant(request, t);
},
```

QA work commonly keeps a failed tenant for inspection and destroys a passed tenant.
Playwright's `afterEach` reads `testInfo.status` for the same reason.
A teardown failure does not change the step or scenario status.
A cleanup error cannot fail an otherwise successful run for a reason outside
its acceptance criteria.
However, nukadoko always reports the teardown failure.
A `scenario` fixture failure appears in the scenario record's `teardown_errors`.
A `process` fixture failure appears on stderr after all scenarios finish.
No single scenario record can contain that process-level failure.
`nuka run` and `nuka do` announce either type of failure, but the exit code stays unchanged.

A fixture must call `use(value)` exactly once.
If the function settles before this call, nukadoko throws an error that names the fixture.
If the function calls it twice, nukadoko throws an error at the second call and names the fixture.
These checks address a condition that did not exist for a built-in fixture such as `page`.
A fixture is a coroutine that nukadoko suspends at `use()` and resumes during teardown.
Without the first check, a fixture that never reaches `use()` could block the run forever.

Setup and teardown each receive a separate timeout budget.
`config.fixtureTimeout` sets the default budget to 60 seconds.

A typed step's own `run` has a deadline. `stepTimeout` in
`nukadoko.config.ts` sets it for the project, twenty minutes by default,
and `defineStep({ timeout })` overrides it for one step. Passing it is what
turns a step that never returns into a failed step with
`error.kind: "timeout"`, so the run continues to the next scenario and
reaches its summary. Under `--concurrency` too: a worker ends once its
scenarios and its AfterAll hooks are done, even when a step that timed
out left a request without an answer or a timer open. There is no value meaning "no limit": a step that
never returns takes the whole run with it, which is what this exists to
stop, and a run that never ends reports nothing at all. `nuka steps` and
`nuka describe` show a step's own `timeout` when it declares one.

`defineStep` refuses a `timeout` that is not a finite number of milliseconds
greater than 0 and at most 2147483647. Node's timer clamps a delay outside
that range to 1ms, so the step would be recorded as timed out for a deadline
it did not have. The same call refuses a definition that is not the shape
this section describes: `args` and `returns` must be zod schemas, `run` must
be a function, `pattern` must be a string, `patterns` must be an array of
strings, and every `parts` entry must be a step. A `.js` step file is not
type-checked. The throw happens while discovery imports the file, and
`nuka check` reports it as `step-file-import-failed`.

Every other limit a project writes stops at the same number, for the same
reason, and is refused where it is written: `stepTimeout`, `fixtureTimeout`,
and a fixture's `options.timeout` in `nukadoko.config.ts` (`config-invalid`),
a `poll` call's `timeout` and `interval` (`InvalidPollOptionsError`), a
`runCommand` `timeout` (a `RangeError` before the program starts), a compat
step's or hook's `{ timeout }` and `setDefaultTimeout` (a throw while the
glue registers it, where `-1` still means no limit), and each `timeout_ms`
in the config's `program` (see "Limits" under "Program").

A key that is none of these options, such as `rationale`, which an earlier
release read, is not refused, because it changes nothing at run time.
`defineStep` keeps its name, and `nuka check` warns `step-option-ignored`
with the step file. `tsc` reports the same key as an excess property, but
only in a project whose `tsconfig.json` includes its step files.

The default is not a guess about how long a step should take. It is a
horizon past which a step that has not returned is taken to be stuck. It
sits far above what steps actually take: 800 step records sampled from a real
browser suite ran a median of 66ms and a maximum of 14s, none over 30s.

A compat step is deliberately not covered. It runs unbounded unless its own
glue declares a zero or positive `{ timeout }`, or calls `setDefaultTimeout`
with a zero or positive value, because adopting cucumber-js's own
five-second default would fail an existing suite's slow step purely from
switching (see docs/typescript/doors.md "Compat steps"). A negative value means no timeout, matching
cucumber-js, which arms a timer only when the number is zero or greater.
`setDefaultTimeout(-1)` and a step or hook `{ timeout: -1 }` are how a suite
turns the limit off. Zero still times out. A typed step is not a migrating
asset, so that reasoning does not reach it.

A fixture can override it through `options.timeout`.
A timeout report names both the fixture and the phase.

A setup timeout still fails the scenario.
The fixture function keeps running after that.
If it calls `use()` later, the call resolves as `"failed"`, and the teardown
written after `use()` still runs, on the teardown budget.
That late teardown runs when `use()` is reached.
The timed-out setup produced no instance, so the reverse-order pass has
nothing to include for it.
A failure in that late teardown is written to stderr.
The scenario record may already be sealed, and stderr is the announcement
that still reaches the operator.
A teardown that finishes cleanly writes nothing.

`check` reports four fixture findings without running a fixture.
`fixture-cycle` identifies a dependency cycle among `config.fixtures` entries.
`fixture-scope-violation` identifies a `process` fixture that depends on a
`scenario` fixture.
`page-override-unowned` identifies the invalid `page` override described above.
`fixture-structural-violation` identifies a `config.fixtures` function whose
destructuring cannot be read, that names a fixture nukadoko does not know,
or that names `call`.
The finding names that fixture and uses fixture wording. It does not quote
the transformed source of a default value.

`nuka check` adds one factual note.
`fixture-unused` identifies a `config.fixtures` entry that no typed step requires,
directly or through another fixture.
The entry can still be reached through `nuka do`.
In `--json`, the finding names the fixture in a `fixture` field and leaves `step` unset,
so a fixture and a step of the same name stay apart.
The note only identifies the fixture, so a reader decides whether it belongs.

A step record contains `fixtures` only when the list is not empty.
The list contains every `config.fixtures` entry that fixture resolution touched
for that execution.
Each entry has `{ "name", "scope", "setup_ms"?, "at"?, "reused" }`.
`setup_ms` and `at` appear only when this call built the fixture instance.
Their absence on a `reused: true` entry means that the instance already existed.
This distinction separates reuse from a measured setup time of zero milliseconds.

In `nuka steps --json`, `needs` and `needs_browser` include transitive fixture
dependencies, as described in "Context API."
For example, a step can destructure only a fixture that reaches `page`.
Its `needs` array names only that fixture, but it still has `needs_browser: true`.
A step with `needs: null` has no dependency list to expand.
Therefore, that entry also has no `needs_browser`.
It can still contain `needs_inferred`, as described in "Context API."
That field is a lexical estimate, rather than a contract.
nukadoko does not expand `needs_inferred` through the fixture graph.

### Chaining steps

A CLI-only step has no `pattern` and runs independently.
Adding a `pattern` binds it to a scenario and introduces a new question.
The step needs a way to receive a value from an earlier step.

Reading every value through `resultOf` would remove the command-line argument.
The step could then lose its independent `nuka do` execution.
That execution makes the vocabulary useful to an agent.
A composite step would preserve the existing steps but hide their work behind one Given line.
The feature file would no longer show that work to a reviewer.

`from` preserves both properties by declaring the source of a key as data:

```ruby
class ProjectIsArchived < Nukadoko::Step
  pattern "the project is archived"
  description "Archive the project created earlier in this scenario"
  args { string :projectId }
  returns { boolean :archived }
  from projectId: [CreateProject, :id]

  def run(request:, args:)
    # args.projectId is present or this line was never reached.
    request.post("/projects/#{args.projectId}/archive").json
  end
end
```

```ts
import { defineStep, z } from "nukadoko";
import createProject from "./create-project.ts";

export default defineStep({
  pattern: "the project is archived",
  description: "Archive the project created earlier in this scenario",
  args: z.object({ projectId: z.string() }),
  returns: z.object({ archived: z.boolean() }),
  from: { projectId: [createProject, "id"] },
  async run({ request }, args) {
    // args.projectId is present or this line was never reached.
    const res = await request.post(`/projects/${args.projectId}/archive`);
    return res.json();
  },
});
```

A pattern capture has priority over `from`.
`from` supplies only the keys that this step occurrence did not capture.
Thus, one scenario can provide a value in the Gherkin line.
Another scenario can provide the same value from an earlier step.
`from` uses the most recent successful result from that step in the current scenario.
This result has the same lifetime as `resultOf` because both use the same chain.
nukadoko injects the value before it validates `args`.
Therefore, the key stays **required**, and `args` continues to describe the step requirement.
It does not describe how one caller supplies the value.

A key can name more than one possible producer.
For example, a scenario can create or import a project.
The consumer does not need two steps to support these sources:

```ruby
from projectId: [[CreateProject, :id], [ImportProject, :projectId]]
```

```ts
from: { projectId: [[createProject, "id"], [importProject, "projectId"]] }
```

Alternative producers have no priority.
There is no first-match rule, declaration order, or cross-step recency rule.
Instead, the check requires **exactly one** listed producer earlier in the scenario.
Zero producers cause the existing missing-producer error.
Two or more producers also cause an error.
nukadoko refuses a scenario that would depend on a rule hidden from its reader.
The feature file identifies the producer for each occurrence.
The step does not supply a default producer.

Repeated occurrences of one producer follow a different rule.
If `Given a project is created` occurs twice before a consumer, the consumer uses the latest result.
Both occurrences have the same contract, so only result freshness differs.
Two different producers have different contracts and create a provenance choice.
Recency provides a suitable default for freshness, but not for provenance.

Alternative producers are mutually exclusive, so exactly one must run.
A scenario can instead exercise both producers and compare two paths to one record.
In that case, give each producer a separate key:

```ruby
from createdId: [CreateProject, :id],
     importedId: [ImportProject, :id]
```

```ts
from: {
  createdId:  [createProject, "id"],
  importedId: [importProject, "id"],
}
```

Both keys bind and both values are read without competition.
If two producers run in one scenario, one consumer key cannot represent both values.
The consumer must declare two keys for the two values.

`from` uses a key name instead of a selector function because a name is data.
`nuka steps --json` and `nuka describe` both show it as `{ "projectId": { "step": "create-project", "key": "id" } }`.
An agent can use that data to assemble an order that it did not receive.
`nuka check` also uses the data to evaluate a scenario before execution.
A function could express more behavior, but the tool could report only the source step.
It could not report the selected part of that result.
This design requires a `returns` shape that a key can address.
That small cost also makes steps easier to read.

A `from` declaration enables a certain static check.
For each step occurrence, `nuka check` first checks whether the Gherkin line captures each declared key.
If the line does not capture a key, it checks for an earlier producer in the same pickle.
The pickle includes its Background steps.
`nuka run` performs the same check before it executes the scenario.
Thus, an omitted `nuka check` does not waste a browser session.

A **required** key without an earlier producer is an error.
The run would certainly fail `args` validation, so this check creates no false positive.
An earlier line that matches no step makes that verdict conditional, because the line may be the producer written with a typo.
`nuka check` then holds back each such finding behind the `undefined-step` finding for that line.
One `from-order-check-suppressed` warning per scenario names every consumer, key, and producer it holds back.
A held-back finding that still applies once the line matches a step is reported on the next check.
`nuka run --no-check` holds back the same findings, so the undefined line itself fails the scenario, and the steps after it are skipped.
An **optional** key without a producer causes no finding because the schema permits its absence.
A warning in that case would report a valid contract as a problem.
Two or more earlier producers cause an error for both required and optional keys.
An optional schema permits absence, but it does not select between multiple producers.
Before `from`, a consumer before its producer looked valid until browser execution exposed the error.

`from` and `resultOf` identify an upstream step by its `Step` object, rather than by name.
A step loaded through `await import()` is a different instance from the registered discovery instance.
Therefore, that object does not match the registered step.
Previously, `resultOf` returned `undefined` indefinitely for this mistake.
Now, an unregistered `Step` causes an error at the point where nukadoko finds it.
Because `from` declares the object statically, `nuka check` reports it.
`nuka run` and `nuka do` also refuse to execute that step.
Because `resultOf` selects the object at runtime, it throws at the call.
A registered step that has not run still returns `undefined`, which represents its current state.

Use `resultOf` when `from` cannot express the required read.
These cases include value reshaping, a runtime decision to read, and use of a complete result.
If the step must also run independently, keep the argument optional and add a fallback inside `run`.
This older form is now the exception.

`nuka do` has no scenario and therefore no chain.
A `from` key can arrive through `--args`, like any other argument.
It can also come from an earlier execution's step record through `--use` (see "Single steps").
Both paths use the same step contract and differ only in the value source.

`from` does not run the upstream step.
If the scenario lacks a producer, fix the feature file.
nukadoko cannot insert the producer because the feature must name everything that ran.
Otherwise, the feature would no longer provide the required execution record.

This rule can produce a scenario line that only transfers an identifier.
For example, `And the project's billing page is fetched` might have no value for the feature reader.
An operation without reader value should not be a step.
Place it in `features/steps/lib/` as an ordinary function when it has no contract.
Make it a part when it has a contract, as the next section explains.
For each case, the step author balances record detail against feature readability.

Chaining connects declaration and measurement differently from `mutates` (see "Keyword semantics").
For `mutates`, the HTTP method is only a proxy for write semantics.
Therefore, the tool records the declaration and measurement without reconciling them.
For chaining, nukadoko knows the exact step record that supplied a value.
`from` controls execution, so its declaration cannot differ from the executed source step.
Therefore, this case requires no reconciliation.
The `used` field in the step record does not check the declaration (see "Records").
The declaration identifies the source step when the author writes the file.
`used` identifies the specific source execution at runtime.

`from` carries a value.
When a step needs only that an earlier line did something, such as signing a person in, it declares the state with `requires` instead, and the step that does it declares `gives` (see "States").

### Parts

A step uses the granularity at which a reader understands the scenario.
Other code rarely needs that same granularity for reuse. This mismatch
usually appears in one of two forms when a second scenario arrives. A
correct step can be too specific. Generalizing it adds an `args` key that
the pattern captures, and the contract checks already cover this change.
Alternatively, a step can perform two operations when the new scenario
needs only one. The required operation has no name, contract, or callable
interface.

Splitting the step and rewriting the first scenario would change an
agreed record. The people who decide the purpose of the software agreed
to that feature, and a reviewer may already have approved it. An
implementation refactor must preserve the agreed sentence.

A step may call another step instead. `parts` declares which ones, and
the `call` fixture runs one:

```ruby
class ProjectWithMember < Nukadoko::Step
  pattern "a project named {name:string} has {email:string} as a member"
  description "Create a project and invite one member into it"
  args do
    string :name
    string :email
  end
  returns do
    string :projectId
    string :memberId
  end
  parts [CreateProject, InviteMember]

  def run(call:, args:)
    project = call.(CreateProject, name: args.name)
    member = call.(InviteMember, projectId: project.id, email: args.email)
    { projectId: project.id, memberId: member.id }
  end
end
```

```ts
import { defineStep, z } from "nukadoko";
import createProject from "./parts/create-project.ts";
import inviteMember from "./parts/invite-member.ts";

export default defineStep({
  pattern: "a project named {name:string} has {email:string} as a member",
  description: "Create a project and invite one member into it",
  args: z.object({ name: z.string(), email: z.string() }),
  returns: z.object({ projectId: z.string(), memberId: z.string() }),
  parts: [createProject, inviteMember],
  async run({ call }, args) {
    const project = await call(createProject, { name: args.name });
    const member = await call(inviteMember, {
      projectId: project.id,
      email: args.email,
    });
    return { projectId: project.id, memberId: member.id };
  },
});
```

A part is not a second kind of unit. It is a `Step` that uses the same
`defineStep`, and another step makes it a part by declaring it. A part
that exists only for calls omits `pattern`. It remains part of the
existing CLI-only vocabulary. `nuka do create-project` runs it alone,
and `nuka steps` lists it. The part is therefore accessible and readable
before a scenario names it. Adding a `pattern` later binds the part to a
scenario line and preserves existing calls to it. The second scenario
can use the finer granularity without changing the first feature file.
Both granularities coexist.

`parts` must be declared because the executor builds the fixture bag
before it calls `run()`. The executor statically reads the names that the
first parameter destructures. A part destructures its names from the same
bag. Therefore, a caller needs `page` in its bag when one of its parts
uses `page`. The executor makes this decision before either function
runs. A parser that inspected `call` sites would have to guess the control
flow. It could miss a call inside a branch. A declaration makes the
answer data. A step needs its own fixture names and the fixture names of
all transitively declared parts. User-defined fixtures already close
their needs in the same way (see "Fixtures"). This rule has a visible
cost. A composite step opens a browser when any part uses `page`, even if
the run does not take the branch that calls that part. The rule prevents
a browser from opening partway through a step because of a decision that
was unavailable before execution.

As with `from`, a name is data. `nuka steps --json` and `nuka describe`
retain `parts`. An agent can see that one step contains two other steps
without opening a file. `nuka check` can inspect the same declaration
before execution. `call` refuses a step that `parts` does not declare.
It also refuses a step that discovery did not register. `resultOf`
already rejects the latter error. A second `await import()` creates an
object that the registered vocabulary cannot match. These checks keep
the declaration accurate.

The calling step records each call under `calls` in its own step record.
A call does not create a separate step record. The scenario record keeps
one `steps[]` entry for each feature line. A part adds detail below that
line, while the feature continues to name everything that ran. Each call
entry contains the part name, its args, its result, and its start and end
times. A failed entry also contains an error with the same classification
as a step record's `error`. The executor checks a part's `args` and
`returns` exactly as it checks any other step. Calls from one part to
another use the same nested structure.

A step may start several calls at once, for example
`await Promise.all([call(a, {}), call(b, {})])`. Each call is checked
against the `parts` of the step that made it, so a part that runs beside
another part is not mistaken for that part's caller. Concurrent calls from
one step appear as siblings under it, in the order they started and not
the order they finished. A call that a part starts nests under that part.

Measurements at the step boundary do not split. `observed`, `sections`,
`used`, `required_env`, the evidence directory, and the trace chunk
belong to the calling step. Their totals include work from all parts. A
part also shares its caller's `ctx`. The record describes one execution
in more detail. The single total prevents duplicate counts and includes
work that ran inside a part.

`call` does not consult `from`. The caller supplies every key, as
`nuka do` does. A chain belongs to a scenario, but a call does not. When
a part also runs as a scenario line, that occurrence uses its `from`.
One caller's inputs do not affect other callers.

`nuka check` reports two definite errors. First, a cycle in `parts` lets
a step reach itself. Such a cycle cannot produce a closed fixture bag or
a terminating run. Second, a step cannot declare `mutates: false` when a
declared part has `mutates: true`. `mutates` covers state changes anywhere
the step can reach, including its parts. This check keeps the flag local.
A read-only environment's refusal still reads one flag on one step because
that flag already accounts for all parts. A claim step declares no parts:
it has no `run` to call them from. `defineStep` freezes `parts` with the
step, so a step file that tries to close a cycle after the call throws at
import, and `nuka check` reports `step-file-import-failed` for that file.
The cycle check stays as a second guard.

No check reports a declared part that the body never calls. `run` contains
the call, while the declaration names a `Step` object. It does not name
the identifier that the body binds to that object. A check would therefore
have to guess whether the names correspond. The body can also call a part
only in one branch. An unused `from` key is different because the feature
files contain enough information to decide it. `nuka check` notes that
case. The available static data cannot decide whether a part is unused.

The contradiction check does not enforce the read-only policy. In a
read-only environment, `call` refuses a `mutates: true` part before it
runs. The caller's declaration does not change this refusal. The static
check finds the contradiction earlier and at lower cost. The run-time
refusal protects execution when no static check ran. Both controls trust
the part's declaration.

Choose among a helper, a part, and a step by extending the axis from
"Chaining steps." If an operation has meaning to a scenario reader, make
it a step. The scenario record then cites its step record. Otherwise,
consider what a failure record must show. Use a part when the operation
has a useful contract, useful inputs, and a useful result. Use an ordinary
function under `features/steps/lib/` when it has none of these. A helper
has no separate record entry. Its HTTP calls still land in the calling
step's http.jsonl, and `section` can show its execution progress.
A helper that runs a command-line program uses `runCommand` (see
"Records"), so each process it starts is listed in the calling step's
`observed.processes`.
For example, a function that formats a payload or selects a fixture file
usually has no useful contract or result to preserve. Making it a part
would add only a schema to maintain.

One alternative was rejected. A step file could use named exports for
several steps. This design would keep split operations beside the
composite step. However, a typed step's name is its file's basename. The CLI
cannot see a named export without importing its file. A separate file for each part keeps the step name equal to the file name
and adds one file.

### States

Some steps depend on what an earlier line did rather than on a value it returned.
A person must be signed in before their settings page opens, and a book must be open before a reader chooses how to read it.
`from` carries a value, so it cannot say this.
A state has no value, a later line can remove it, several steps can give it, and it can hold for one person and not for another.
Without a declaration, a scenario that forgets the sign-in looks valid until the browser shows the wrong page.

A step declares the states it depends on and the states it changes:

```ruby
class SignOut < Nukadoko::Step
  description "Sign out from the account menu"
  pattern "{person:word} signs out"
  args { string :person, "Who signs out" }
  requires ["signed-in", :person]
  ends ["signed-in", :person]

  def run(page_as:, args:)
    page_as.(args.person).get_by_role("button", name: "Sign out").click
    nil
  end
end
```

```ts
import { defineStep, z } from "nukadoko";

export default defineStep({
  pattern: "{person:word} signs out",
  description: "Sign out from the account menu",
  args: z.object({ person: z.string() }),
  requires: [["signed-in", "person"]],
  ends: [["signed-in", "person"]],
  async run({ pageAs }, { person }) {
    const page = await pageAs(person);
    await page.getByRole("button", { name: "Sign out" }).click();
  },
});
```

- `requires` lists the states that must hold before the step runs. A claim step may declare it.
- `gives` lists the states that hold once the step has passed. What the step does through its parts and the fixtures it builds counts, the same reach `mutates` has.
- `ends` lists the states that no longer hold once the step has passed.

An entry is a state's name, such as `"book-open"`, or a name and the `args` key whose value tells the holders apart, such as `["signed-in", "person"]`.
The pair has the shape of a `from` entry, so `tsc` checks the key against `args`.
Ruby writes the key as a symbol, and a key `args` does not declare refuses the step when it loads.
A state name is plain text, and steps that write the same text name the same state.
`defineStep` refuses an entry of neither form, a name that is empty or has a space at either end, a key that `args` does not declare, an entry listed twice, and one state in both `gives` and `ends`.
It refuses `gives` and `ends` on a claim step, which has no action to change anything.
`nuka check` reports each refusal as `step-file-import-failed`, as for every other malformed definition.

Three rules decide what to declare:

- `requires` names a state without which the step's own `run` or `observe` cannot do its work, whatever the program does: the element it clicks is not there, the tab does not exist. It is never a business rule that a scenario breaks on purpose to see the program refuse. That scenario uses a step that does not require the state, such as "aki tries to open the settings page".
- `from` or `requires`: when `run` reads a value an earlier step returned, use `from`. When it needs only that an earlier line did something, use `requires`.
- A state that every scenario starts with, such as a seeded account or a context fixture that loads a signed-in storage state, is not one a step requires, because no line gives it.

`nuka check` walks each scenario in order, the Background first, and keeps what it knows about each state for each holder: held, not held, or unknown.
A line's `requires` is judged before its own `ends` and `gives` apply.
The holder is the text the line captures for the key, when the key's schema hands that text to the step unchanged.
A key that `z.coerce`, a transform, or another rewrite changes names a holder that only the run knows.
A typed step whose lists do not name a state leaves that state as it was.
The walk follows the one path on which a line runs at all: every line before it passed, because a failed line skips the rest of its scenario.

`state-missing` is an error at a requiring line that every way through the earlier lines reaches without the state:

- no step gives the state, so no line can;
- no earlier line gives it to the holder the line names;
- an earlier line ends it, and no line between them gives it again;
- the line names no holder, and by what the earlier lines declare, no holder holds it.

```text
error	state-missing	features/settings.feature:11	Step "open-settings" requires "signed-in" for person "aki", and line 10 "aki signs out" (step "sign-out") ends it, with no line between them giving it again; line 12 requires it too. nuka run refuses this scenario before any of its steps runs
  fix: Put a line that runs step "sign-in" ("aki signs in") between line 10 and line 11, or move line 10 below line 12. If the scenario means to show what happens without "signed-in", the line needs a step that does not require it.
```

A later line that requires the same state for the same holder, with the same fact behind it, folds into the first finding as "line 12 requires it too", because one fix settles both.
A Background line that every scenario reaches the same way is one finding, with the folded lines of all of them.
The fix names each step that gives the state as a line to paste, with the holder filled in.
When an earlier line runs a typed step that names the state nowhere, the fix also says to add the state to that step's `gives`: the step may give it without saying so, and that is the one way the finding is a gap in the declarations rather than in the scenario.
A required name that no step gives is often a typo, so that fix lists the names steps give.

Unknown is never reported.
A state becomes unknown where nukadoko has no declaration to read:

- after a compat step, and after a line that matches no step or several steps, which have errors of their own;
- from the scenario's start, when a compat Before hook's tags apply or a step file called `setWorldConstructor`;
- after each line, when a compat AfterStep hook's tags apply;
- after a composite step whose parts give or end a state that the step itself does not name.

The check never says that a state holds, only that it cannot.
Nothing about a state is measured at run time, so a wrong `gives` stays visible only through the line that fails after it.

`state-shape-mismatch` is an error when some steps write a state with a key and others write it bare.
No line that requires that state is judged, so the check says so instead of staying silent.

`nuka run` refuses a scenario with a `state-missing` finding before any of its steps runs: by default through `check-errors`, and under `--no-check` through the same pre-run guard that refuses a `from` order violation.
The requiring line fails with the message above, every other line is skipped, and no line gets a step record.
`nuka do` judges no state, because it has no scenario.

`nuka steps`, `nuka steps --json`, and `nuka describe` show the three lists.
Each required state carries `given_by`, the steps with a pattern whose `gives` names it, so an agent that composes a scenario sees which line to put first.
A list the step does not declare is absent, as `from` and `parts` are:

```json
{
  "name": "sign-out",
  "requires": [{ "state": "signed-in", "key": "person", "given_by": ["sign-in"] }],
  "ends": [{ "state": "signed-in", "key": "person" }]
}
```

### Claims

A Then is where a scenario judges, and a typed Then does not judge in
code. It declares its claims: which value it reads, how it compares that
value, and where the value it compares with comes from. nukadoko does the
comparing and records each claim, so the record says what was checked.

Until 0.21.0 a Then was code that read something and called `expect`.
Three failures stayed invisible to whoever read only the feature and the
record:

1. The expected value lived in step code, not in the sentence. In ten
   small projects that use nukadoko, 32 of 35 Thens kept it in code: `Then
   the command succeeds` over `expect(code).toBe(0)`. A reader of the
   feature could not see the criterion.
2. A step could pass without measuring anything: a value compared with
   itself, a constant, a variable left over from an earlier read.
   Reviewers who read only the record missed all ten cases seeded that way.
3. A Given or a When could judge, by throwing on a bad exit code, so a
   criterion that failed and a setup that broke looked the same.

The rules below answer the first two. The third stays possible: a Given
or a When may still throw on a bad exit code. What changed is how it is
recorded. A throw in a Given or a When is that step's error, never a
broken claim, so nothing that reads the record counts it as the
criterion failing.

No rule makes a claim that holds into proof that the behaviour happened.
What the rules promise is narrower, and each rule below is held to it:

- The record never states something false. Every label names the real
  source of its value, and every value the record shows is the value
  that was compared.
- A way to make a claim hold without the behaviour, one that a reader of
  the record could not see, is closed: refused at import or by `nuka
  check` when it can be known before the run, and broken by the run
  otherwise.
- A way that a reader of the record can see is left open, and the record
  shows it: the run summary prints each claim beside its sentence, with
  the compare, where each value came from, and the channel it was
  measured in, so the reader judges whether the claim measures what the
  sentence says.

A claim that holds whether or not the behaviour exists is one of the
visible ways: an `observe` that returns a constant, or reads something
the step itself decided. No static rule can stop a step author who is
determined to make code agree. What a reader needs to catch it is in
the record: `measured: none` beside a value, `expected measured: none`
beside an expected value an earlier step returned, the readings of a
poll, and which scenarios no claim judged at all. The surest test is to run the
criterion where the behaviour is absent and see the Then fail there.

These promises hold against step code that uses nukadoko's API and
ordinary libraries. They do not hold against code that patches
nukadoko's own modules or the JavaScript intrinsics every module shares,
such as the store that tells the channels which calls to leave out,
the set of steps `defineStep` returned
(`globalThis[Symbol.for("nukadoko.step.defined")]`, which discovery
reads to run only a validated step), `Array.prototype`, or `JSON`.
Both are internal state a step file must not touch. Such code runs in
the process that records it, and no recorder inside that process can
stop it. The keys of that store and that set are `Symbol.for` keys on
purpose, so that two copies of nukadoko in one process share them, and
nukadoko does not hide them. The
run summary lists every step file that changed since the approved base,
and code that patches what nukadoko relies on is seen there, by a reader
of the change.

#### The shape

A typed step either runs (`run`) or claims (`claims`), never both. The two
`defineStep` overloads make the options exclusive, and `defineStep`
refuses a claim step that also declares `run`, `returns`, `mutates`, or
`parts`, and a step that runs and declares `observe` or `poll`.

```ruby
class ExitsWith < Nukadoko::Step
  description "The process exit code is exactly this"
  pattern "it exits with {code:int}"
  args do
    number :code, "The expected exit code"
    field :exitCode, RunTally.returns[:exitCode]
  end
  from exitCode: [RunTally, :exitCode]
  claims [{ actual: "exitCode", compare: "equal", expected: "code" }]
end
```

```ts
import { defineStep, z } from "nukadoko";
import runTally from "./run-tally.ts";

export default defineStep({
  pattern: "it exits with {code:int}",
  description: "The process exit code is exactly this",
  args: z.object({
    code: z.number().describe("The expected exit code"),
    exitCode: runTally.returns.shape.exitCode,
  }),
  from: { exitCode: [runTally, "exitCode"] },
  claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
});
```

A claim is `{ actual, view?, at?, count?, compare, expected,
expected_view? }`, or `{ actual, view?, at?, each }` (below). `claims: []` is refused at
import: a claim step with no claim passes without judging anything.
`description` is optional on a claim step, because `nuka steps` and
`nuka describe` print the claims, and the claims say exactly what the
step checks. A claim, an `each`, or a claim on one item with a key it
does not have is refused at import, naming the key: a misspelled `at`
would otherwise be left out, and the claim would read another place than
the one its author wrote.

`defineStep` reads the definition once. It copies `pattern`,
`patterns`, the claims, `from`, `parts`, and `poll` into new objects
frozen at every level, validates that copy, and returns a frozen step
that holds only the copy, so the step file keeps no reference into the
data that runs. A getter or a setter, a Proxy, or an object of a class anywhere in
those fields is refused at the call with its path
(`defineStep claims[0].compare is a getter or a setter`): it could
answer validation one way and the run another. So is a hole in an array
(`defineStep claims[0] is a hole`): validation would skip it, and the
run would read `undefined` as a claim. Functions are kept as they are,
and so is a step `defineStep` returned where the definition names
another step: in a `from` tuple and in `parts`. Any other object is
copied, wherever it sits, and so is one that only carries the step
brand: the brand is a `Symbol.for` key any file can write, and an
object kept as it is would be one the step file could still change.
The step file's own objects are frozen too, below an object it froze
itself as well, so a step file that changes
a claim or the patterns after the call throws at import instead of
changing an object nothing reads. Discovery runs a default export only
when it is the object `defineStep` returned, so a file that exports a
copy (`{ ...step, claims }`) is refused too. `nuka check` reports each of
these as `step-file-import-failed`: otherwise the claims that run would be
ones nothing validated.

#### Where the expected value comes from

`expected` is one of four sources, and the record names it in
`expected_from`:

- **A key the sentence fills**: a capture, the docstring, or the table,
  written as the key itself (`expected: "code"`). The record says
  `sentence:code`. The key must be required in `args`: a default or an
  optional key would let the schema in step code supply the value when
  the line states none. Its schema must not rewrite the value either:
  `z.coerce`, a transform, a preprocess, any other pipe, an overwrite
  check (`trim`, `toLowerCase`, and the like), `catch`, a default or
  a prefault, or a refine, superRefine, or check on an object or an
  array, anywhere in that key's schema, is refused at import, since step
  code would then decide what the claim compares. zod hands a refine the
  parsed value itself, so a refine on an object can write into it and
  still pass. A refine, superRefine, check, overwrite, or default on the
  args object itself is refused for the same reason: every key passes
  through it. The run checks again (see "The value a claim judges"). A
  parameter type does the same when it has a transformer
  (one in `config.parameterTypes`, or a compat `defineParameterType`):
  the transformer rewrites the line's text before the claim reads it.
  `nuka check` reports a pattern that fills an expected key with such a
  type (`claim-expected-transformed`, an error), and `nuka run` refuses to
  start while it is reported. A run under `--no-check` applies the same
  rule to the pattern each line matched: a claim that compares with such
  a key is `unjudged`, with the reason in the check's words, and the
  step's other claims are judged. A claim that needs the
  line's text as JSON, as lines, or as a list names
  `expected_view` (`text`, `lines`, `json`, or `comma-list`, applied as
  `view` is),
  on a plain `z.string()` key, and the record says `sentence:<key> as
  <view>`.
- **An earlier step's result**: `{ from: "<key>.<path>" }`, where the
  first segment is a key of this step's `from` ("the frozen count is
  unchanged"). The record says `from:<step>@<line>.<path>`, with the
  feature line of the producing step, or its step record id under `nuka
  do`. A plain string that names a `from` key is refused, so the record
  can never call an earlier step's value a sentence value.
- **A literal**: `{ literal: v }`, only when the sentence itself states
  the value. Its text is exactly a run of the pattern's fixed words,
  joined by one space (the pattern `the command exits 0` may claim `0`).
  A whole number from zero to twelve is also stated by the fixed word that
  spells it, under any compare, as its digits would be: `at least three
  routed points` may claim `3` with `at-least`, and `one relation line`
  may claim `1`. The fixed words `once` and `twice` state `1` and `2`
  the same way, so "the score row was inserted once" may claim `1`.
  Only a fixed word counts. A capture's text reaches a
  claim through its parameter type, and `{int}` reads digits alone, so a
  number word in a line is a fixed word or nothing.
  Only the pattern's words lose their edge punctuation, so a literal with
  other spacing or punctuation is a text the sentence does not state. Or
  it is the fixed value of a word in a short table: `no`, `none`,
  `nothing`, and `neither` fix `0`, `""`, and `[]`; `never` fixes `0`;
  `empty` fixes `""` and `[]`. A
  value from the table is compared with `equal` alone: "no item is
  unpaid" read as `at-least 0`, or "the cart is empty" read as
  `not-equal []`, holds for nearly anything, and the word does not show
  it. The one exception is the fixed word `not` right before the table
  word: "the list is not empty" claims `not-equal []`, and then
  `not-equal` is the only compare, since `equal []` would claim the
  opposite of the line. The fixed words `neither` and `nor` right
  before a table word negate it the same way: "the reply is neither empty
  nor blank" claims `not-equal ""`. `neither` states an empty value
  itself only when no fixed `nor` follows it in the pattern, so "the reply
  is neither blank nor whitespace" states nothing and a literal on it is
  refused. A `not` with a capture between it and the word,
  or inside an optional group, does not count. A word inside a capture, an optional group,
  or an alternation is not fixed, since a line may not say it, and a step
  with several patterns needs every pattern to state the literal. Anything
  else is refused at import, naming the pattern. `Then the command
  succeeds` therefore cannot claim `0`: the sentence has to say `exits 0`.
  This puts the value into the criterion mechanically, with nobody
  reading the step file. The record says `literal:<the words>`. The
  rule ties the value to the sentence's words, not to their meaning:
  "fewer than 3 items" may state `3`, and only a reader can tell that
  `at-most 3` does not say it. So the run summary prints each claim's
  compare and labels under its sentence, for a reader to judge whether
  the two say the same thing.
- **A second reading**: `{ observe: "<path>" }`, a value `observe`
  returned beside the actual one ("A sits left of B"). The record says
  `observe:<path>`. It is allowed and labelled, because a claim that
  compares two readings of the system states no value of its own.

A claim step with no `observe` judges every value its line states. A
pattern capture that no claim reads (as an expected value, or in a
`where` claim) is refused at import, naming the key, since the line
would say more than the step judges. Whether a docstring or a table
fills a key is known only per line, so `nuka check` reports such a key
that no claim reads (`claim-sentence-unread`, an error), and the run
breaks every claim of the step with the same reason: `the docstring of
the line fills args.note, which no claim reads, and the step has no
observe to receive it, so nothing checks the value the line states`. The
step reads nothing then (`observation: unobserved`, `attempts: 0`). A
step with `observe` may take such a value as an input instead.

A boolean literal is refused when the actual value comes from `observe`,
and an expected value `{ observe }` reads that is a boolean breaks the
claim at run. A boolean that `observe` computed is a judgment made in
code: `observe` returns the thing it measured (a text, a number, a list,
which a claim with `count: true` counts), and the claim judges it.

Every claim record keeps `expected_text`: the text the line states the
expected value as (a capture's text, the docstring, or the table), the
pattern words of a literal, and `null` for a value from an earlier step
or from `observe`. A reader of the record compares the value with the
words the line used.

#### The actual value

`actual` is a path. Its first segment is a key of `from`, or else a key of
the object `observe` returns. A key of the step's `events`, alone, reads
a count of an earlier step's execution events instead, which nukadoko
makes from the lines the program wrote (see "A claim on a count of
events"). A key of the step's `files`, alone, reads the paths an earlier
step's commands changed, which nukadoko reads from that step's record
(see "Files an earlier step changed"). A path whose first segment is a key the
sentence fills is refused: the value a claim measures never comes from the
line. A key `observe` returns under the name of a `from` key would never
reach the claim, since the `from` key wins, so neither may happen in
silence. A step with `observe` whose claims read nothing it returns
(every actual is a `from` key, and no expected value is `{ observe }`) is
refused at import. When `observe` does return a key that a claim's actual
reads from `from`, that claim breaks and names the key: `observe returned
"sections", and from has a key of the same name, so actual "sections"
reads the from value and never what observe returned`. Then, in order:

- `view` normalizes the value: `text` trims its end, `lines` trims its end
  and splits it into lines (an empty text has no lines), `json` parses
  it, and `comma-list` trims it, splits it at each comma, and trims each
  item (an empty text has no items), so the text `CFP, Schedule,
  Registration` a sentence states reads as three names. A view applies to a string only; on any other value the claim breaks
  and says so. Some compares read one type on their actual side:
  a string for `contains-text`, `starts-with-text`, `ends-with-text`,
  `matches`, and `fits-text`, an array for `has-item` and
  `has-same-items`, an object for `has-fields` and `lacks-field`, and a
  number for the four order compares. `text` always makes a string, and
  `lines` and `comma-list` an array, so such a compare under a view that
  always makes another type, with no `at` after it, is refused at
  import, naming the view, the two types, and how to read the value
  instead: it would break on every line. `equal` and `not-equal` read
  any type, and `is-a` has its own rule (see "The compares").
- `at` takes a path inside the viewed value (`actual: "result.stdout",
  view: "json", at: "sections.git.0.dirty_count"`), so parsing is declared
  data, not code. A path segment on an array is a decimal index.
- `count: true` replaces the array that `view` and `at` leave with the
  number of its items, so a sentence that counts ("the list shows 3
  orders", "at least one row came back", "no item is left") is judged
  on the list itself and not on a length that step code worked out:
  `{ actual: "orders", count: true, compare: "at-least", expected: {
  literal: 1 } }`. A value that is not an array breaks the claim and
  names its type (`count reads an array, and the value is an object`):
  an object with a `length` key, or a text, is never counted. `nuka
  check` reads the producing step's `returns` for a count of a `from`
  value read with no `view`, and reports one whose schema parses the
  value there as something that is never an array (a string, a number, a
  boolean, an object, or a union, literal, or enum of only such values)
  (`claim-not-an-array`): `Step "the-output-has-items"'s claims[0]
  counts the items of out, and step "a-user-signs-up" on line 12 returns
  a string there, never an array, so the claim never holds, whatever the
  behaviour is`. It sees through `optional`, `nullable`, and
  `readonly` alone; a schema that may parse to an array (`z.unknown`, a
  transform, a `default` or a `catch`) is taken to be one. A count is
  compared with `equal`, `not-equal`, `greater-than`, `at-least`,
  `less-than`, or `at-most`, and its expected value is the sentence's
  number: a capture such as `{n:int}`, or a literal from the rule in
  "Where the expected value comes from". Any other compare is refused
  at import, and so is a count of a value read through `view: "text"`
  with no `at` (always a string), a literal that is not a number, and an
  `expected_view` that makes a string or an array: each claim would
  break, or hold, on every line.

A path walks own data properties only: a segment that names an inherited
member, such as `constructor`, or a getter finds nothing. The args schema
of a `from` key a claim measures must not rewrite the value, for the same
reason as an expected key's. The record's label names the whole place,
`view`, `at`, and `count` included: `from:run-tally@16.stdout as json at
sections.git.0.dirty_count`, and `count of from:list-orders@3.orders`
for a claim that counts.

A `fits-aria-snapshot` claim reads no value at its path: its actual is
the ARIA snapshot nukadoko takes of the page or the locator `observe`
returns there, so it takes no `view`, `at`, or `count`, and its label
names it: `ARIA snapshot of observe:page` (see "The compares").

An actual value that resolves to `undefined` always breaks, and the record
names the place. When the walk found nothing above the path's last
segment, the reason names where, so a missing parent and a missing field
read apart: `from:a@3.body.profile.name is undefined, since from:a@3.body
has nothing at profile`, or `, since from:a@3.body is undefined` for a
`from` value that is missing itself. An expected side and an item claim
say the same. `nuka check` reads each `from` path against the producing
step's `returns` schema and reports a path that schema does not declare
(`claim-path-unknown`), because such a claim could only ever break.
This check follows `at` into nested values, including array elements and the items of `each`.
After a `view` transforms a value, the remaining path is checked at run time.
A `from` entry's key reads one level of the producer's result, so a
dotted key such as `nested.list` names one key, not a path: name
`nested` in `from` and read `list` under it in the claim's path.

#### Files an earlier step changed

A Then can claim what an earlier step's commands did on disk: "the
build writes nothing", "wrote the migration file
migrations/0002_add_note.sql", "wrote exactly these files", "changed no
file under src/". The claim step names the list in `files`, and a claim
reads its key as its actual:

```ruby
# features/steps/build_writes_nothing.rb
class BuildWritesNothing < Nukadoko::Step
  pattern "the build writes nothing"
  files written: { of: RunBuild }
  claims [{ actual: "written", compare: "equal", expected: { literal: [] } }]
end
```

```ts
// features/steps/build-writes-nothing.ts
import { defineStep, z } from "nukadoko";
import runBuild from "./run-build.ts";

export default defineStep({
  pattern: "the build writes nothing",
  args: z.object({}),
  files: { written: { of: runBuild } },
  claims: [{ actual: "written", compare: "equal", expected: { literal: [] } }],
});
```

nukadoko makes the list from the earlier step's record: the paths its
`runCommand` processes (`Nukadoko.run_command` in Ruby) added, changed, or removed under their working
directory (`observed.processes[].files`, see "Records"). A value the
step's code returned never makes it, so a step that runs a command
returns what the command says, and the claim reads what nukadoko
measured.

- `of` is the step whose commands the list reads, or a list of
  candidate steps, chosen as an events key's are (see "A claim on a
  count of events"): exactly one of them runs earlier in the scenario,
  and the latest line that ran it is the one read. When none ran, or
  two did, the claim is `unjudged`, and `nuka check` reports both before
  a system starts, as the errors `files-producer-missing` and
  `files-producer-ambiguous`. Under `nuka do`, `--use` names the record
  to read.
- `change` selects `added`, `changed`, or `removed`, or a list of them,
  and every change when it is left out.
- `under` keeps the paths inside one directory, written relative to the
  command's working directory with `/` between its parts (`"src"` or
  `"src/"`). A path that is absolute, holds a backslash or a `.` or `..`
  segment, or lies inside `node_modules` or `.git`, which the walk does
  not enter, is refused at import.

The list is sorted, and names each path once. A path is relative to the
working directory, with `/` separators, and a directory ends in `/`, so
a command that creates `migrations/0002_add_note.sql` in a new directory
adds `migrations/` too.

A claim on the key compares the whole list or counts it: `equal`,
`not-equal`, `has-item`, or `has-same-items`, or `count: true` with a
compare of two numbers. It takes no `view`, `at`, `each`, or path inside
the list. Its expected value is the sentence's: a capture such as
`{path:string}` under `has-item`, the docstring read with
`expected_view: "lines"`, or a literal the pattern's words state
(`nothing` or `no` fixes `[]` under `equal`). `{ from }` and
`{ observe }` are refused, since step code would then choose the list
the measured one is compared with. A files key has no name of a `from`
key, an args key, or an events key, and a claim reads every key. Each of
these is refused at import.

A list is made only where every process of the step was walked whole,
so an absence a claim reads is one nukadoko saw. Otherwise the claim is
`unjudged`, and its reason says why:

- the step ran no `runCommand` process, so nothing was measured, and a
  list nukadoko never measured is not an empty list;
- a process's walk was not made (`{ "unmeasured": "<why>" }`: past 20000
  entries, or a directory that could not be read);
- a process left one of its group running when it closed (`"group":
  "running"`), so a file that process wrote after the walk is not in it;
- the processes ran in more than one working directory, so their paths
  make no one list;
- `under` names a directory inside one the walk skipped.

```text
claim unjudged: files:build-in-process@4 added, changed, or removed equal [] (literal:nothing): build-in-process@4 ran no runCommand process, so nukadoko measured no file for it, and a list it never measured is not an empty list
```

The record's `actual_from` is `files:<step>@<line>` with the changes and
the directory, such as `files:run-build@9 added or changed`, and
`measured` names the producer's record and `observed.processes[0].files`
(or `observed.processes`, for a step that ran several). A process still
running when the producer's record was built is not in
`observed.processes`, so the list cannot see it either.

#### The value a claim judges

Each side of a claim is judged as one snapshot: a plain copy that
nukadoko takes where the value comes from. From then on the claim reads
only that copy, and the record shows exactly that copy. A value that step
code still holds can change after it was read, or answer one read one way
and the next another, so two reads of it are not one value.

- A value `observe` returns is copied the moment `observe` returns, or
  the moment its promise settles. A value it changes later, in a timer, in
  a callback, or on its next call, is not the one judged.
- A `from` value is copied the moment the producing step returns, key by
  key of its result, and each later step that receives it receives a fresh
  copy of that copy. A value the producing step changes later, or one a
  step in between changes in its own args, is not the one judged. A result
  key that is not plain JSON reaches a step that runs as it was returned,
  and a claim that reads any part of it is `unjudged`, naming the place.
- A sentence value is copied after its parameter type has read the line
  and before the args schema runs. `expected_view` then reads the copy.
- Each reading of a poll is its own copy, taken when it is read.
- A `fits-aria-snapshot` claim reads no copy on its actual side: the
  value there is a page or a locator, which no copy can hold. nukadoko
  takes its ARIA snapshot right after the copies of the same reading,
  and that text is what is judged and what the record shows (see "The
  compares").

The copy is of the place the claim reads and nothing beside it: the
`actual` path joined with its `at` when no `view` stands between them,
the expected path, and for an `each`, the array. `actual:
"users.0.name"` and `actual: "users", at: "0.name"` read one place and
record one value, and a `Date` in another key of the same user does not
stop either claim. An object key whose value is `undefined` is left out
of the copy, as JSON leaves it out of the record, so a row whose
optional field is not set is the row the record shows. An array item
that is `undefined` is refused, since JSON would write it as `null`.

`observe` receives its inputs as a structured clone, made again for each
call, so nothing it does to them reaches what a claim reads, an earlier
step's result, or its next reading. An input that a structured clone
cannot copy (a `Proxy`, a function, a class instance that holds one)
leaves every claim `unjudged` and `observe` does not run: `observe would
receive args.client, which holds a function at send, and observe receives
only copies of its inputs, so observe did not run and no claim was
judged`. The error kind is `claim_unjudged`.

The args schema still runs, and a copy of its output is what `observe`
receives.
After it runs, nukadoko compares its output with the copy at the places
a claim reads and nowhere else: each side's place, and for an `each`,
the item count and the places its `where` and item claims read inside
each item. A key the schema strips that no claim reads changes nothing,
so an args schema that names only the fields the claims read is
judged on the data. Where the two differ, nothing is known about the
criterion, so the claim is `unjudged`, and the reason names the place:
`the args schema changed args.cart at count from the value nukadoko read
before it ran, so the claim was not judged`. The refusals at
import name the usual rewrites earlier. This comparison is what keeps the
record true, and it also catches a schema that a step file changed after
`defineStep` returned.

So a claim whose `from` path the step's own args schema takes out never
holds: it is `unjudged` when the producing step returned the key, and
it breaks when the step did not. `nuka check` reports such a path when
the args schema declares an object on it that does not declare the next
key and keeps no key it does not declare (a `z.object` drops the key, a
`z.strictObject` refuses it), while the producing step's `returns` may
hold the key (`claim-args-dropped`). It reports a `lacks-field` claim, or
a `where` that selects by one, whose field such an args object drops
too: the claim never breaks, and the `where` never leaves an item out.
An args schema that may keep the key (`z.looseObject`, a catchall, a
union, a transform, or a `default` or a `catch` on the path) is taken to
keep it. Reading the value through the producer's own schema (`user:
signUp.returns.shape.user`) keeps every key it returns.

A `from` value is copied after the producing step's `returns` has
parsed it, and a `z.object` there drops each key it does not declare.
The producing step's record names the keys it dropped
(`returns_dropped`, see "Records"), and the run reads them. A claim
that held on the copy, and could come out otherwise with a key the
step returned there, is `unjudged`. A claim that holds whatever those keys
held is judged as before. The reason names the step, the place, and the
keys: `step "a-user-signs-up" returned password at
from:a-user-signs-up@3.user, and its returns dropped it, so the
password field was there, and the claim was not judged`. The error kind
is `claim_unjudged`. A dropped key never changes a text, a number, a
kind, or the length of an array, so only these compares can turn on one:

- `lacks-field`, on a field the object dropped.
- `equal`, where a dropped key could make the two values differ as they
  were returned, and `not-equal`, where the two values differ only in
  keys that a side dropped, or may have dropped.
- `has-item`, unless an item equals the expected value and neither had a
  key dropped, and `has-same-items`, where either array holds an object
  that had a key dropped.
- `has-fields`, where the expected value had a key dropped, since the
  actual value may lack it.

A claim that breaks on the copy stays broken, since the copy is the
result the producing step hands on. A `where` claim decides
which items an `each` judges, so a `where` claim that a dropped key
could change in either direction stops its `each` at that item, which
is `unjudged` and names the item (`where could not judge item 0: ...`).
An item claim the rule leaves `unjudged` leaves the `each` `unjudged`
unless another item breaks it. A `view` or a `count` makes a value of
its own, which no `returns` parsed, so the rule reads no drop past one.
At a place the record names as `unmeasured`, any key may have been
dropped. A record that has no `returns_dropped`, as one an earlier
nukadoko wrote and `nuka do --use` reads, does not say which keys were
dropped, so the run reads the producer's `returns` as
`claim-field-stripped` does (see "The compares") and takes any key a
`z.object` there does not declare as one it may have dropped:
`the record of step "a-user-signs-up" does not say which keys its
returns dropped, and its returns parses from:a-user-signs-up@3.user with
an object schema that declares name and drops any key it does not
declare, so a password field may have been there, and the claim was not
judged`. A `z.strictObject` refuses a result that holds a key it does
not declare, so it drops nothing. To compare a whole object, declare it
with `z.looseObject`, which keeps every key, or declare the field in
`returns` as optional (`password: z.unknown().optional()`).

No copy is taken, and the claim is `unjudged` with a reason that names
the place, when the value is not plain JSON (see "The compares"), when it
is a `Proxy` at any depth, or when it nests deeper than 256 arrays and
objects. A `Proxy` is refused before any of its traps can run: a trap
could answer the compare one way and the record another. The functions
that write the record walk a value one level per call. On Node 22 a value
1650 levels deep overflowed the stack while its step record was written,
and 256 keeps a margin of six times; the reason names the limit
(`observe:v nests deeper than 256 levels`).

#### The compares

`equal`, `not-equal`, `contains-text` (the expected text is a substring),
`starts-with-text` and `ends-with-text` (the text starts or ends with the
expected text), `has-item` (the array has an item equal to the expected value),
`has-same-items` (two arrays hold the same items in any order),
`has-fields` (the actual object holds every field of the expected one),
`lacks-field` (the actual object has no field of the expected name),
`fits-text` (the actual text fits the expected one line by line, with
stand-ins for the parts that change), `is-a` (the actual value is of the
kind the expected text names),
`fits-aria-snapshot` (the ARIA snapshot nukadoko takes of a page or a
locator holds the part of one the docstring states),
`judged-as` (nothing is compared: a judge decides, after the run, whether
the value reads as the sentence says; see "Judgments"),
`matches` (the expected text, as a regular expression, matches),
`greater-than`, `at-least`, `less-than`, and `at-most`. Equality is
structural over JSON values: object key order does not count, and `0`
equals `-0`. So `equal` on two objects states exactly their fields and no
others: a field that only one side holds breaks it, a field set to `null`
included, and the broken line names that field (`; first difference at
password: actual null, expected nothing`). A sentence that states a whole
response reads its docstring as JSON (`expected_view: "json"`) and claims
it with `equal`; one that states some of its fields uses `has-fields`.
`has-same-items` pairs each item with one equal item on the other
side, so a duplicate counts: `["a", "a"]` against `["a"]` breaks, and a
list that repeats a name the other lists once does not hold. The order
compares read two numbers.

`has-fields` compares two objects, and lets a sentence state the few
fields of a large value it is about: the docstring of "the order reads"
names the status and the total, and the response also holds an id and a
time no sentence can know. An expected object fits an object that holds
each of its fields with a value that fits, whatever other fields it
holds, at every depth. An expected array fits an array of the same
length whose items fit one by one, since an extra item makes another
list rather than a detail left out. Any other expected value fits only
an equal one. A docstring reaches the claim as JSON through
`expected_view`:

```ruby
claims [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }]
```

```ts
claims: [{ actual: "body", compare: "has-fields", expected: "fields", expected_view: "json" }],
```

`defineStep` refuses a `has-fields` claim whose expected value is a
literal, or a sentence key read without `expected_view: "json"`. A
literal is a word or a number, and a line fills a key with a capture's
value, the docstring's text, or the table's cells, so neither is ever
an object and the claim would break on every line.

`lacks-field` lets a sentence state that a field is not there: "the
response has no password field". The expected value is the field's
name, so the pattern's own word can be the literal (`expected: {
literal: "password" }`), or a capture such as `{field:word}` can fill
it, and the claim holds when the actual object has no own key of that
name. A field set to `null` is there, so `{ "password": null }` breaks
the claim, and the broken line names the field and what it holds,
which a value cut to fit the line may not show. A key whose value is
`undefined` is not in the snapshot, as JSON would not write it, so it
is absent (see "The value a claim judges"). An actual value that is
not an object breaks the claim and names its type. A missing one breaks
it as any undefined actual value does, so `actual: "body.user"` on a
body with no user does not hold for a field nothing looked for. An
expected value that is not a string breaks the claim, and so does a
blank name, which almost every object lacks.

```ruby
claims [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }]
```

```ts
claims: [{ actual: "body", compare: "lacks-field", expected: { literal: "password" } }],
```

`defineStep` refuses a `lacks-field` claim whose literal is not a
string, one that reads its expected value through `expected_view:
"lines"` or `"comma-list"`, which make a list, and one that reads its
actual value through `view: "text"`, `"lines"`, or `"comma-list"` with
no `at`, which never make an object: each would break on every line. A
`where` claim can select the items that lack a field and leave a claim
on another of their fields to the data (see "Each").

A value an earlier step returned has passed through that step's
`returns`, and a `z.object` drops each key it does not declare (a
`z.strictObject` refuses the result instead), so a field that schema
does not declare is never there, whatever the step returned, and a
`lacks-field` claim on it never breaks, whatever the behaviour is.
`nuka check` reports such a claim, and a `where` claim that selects the
items lacking such a field, which then never leaves an item out
(`claim-field-stripped`). It reads the field a claim names as a
literal, or the text a `{word}`, `{string}`, or anonymous capture fills
on the line, and takes a schema that may keep a key (`z.looseObject`, a
catchall, a union, a transform, or a `default` or a `catch` anywhere on
the path, which return their own value unparsed at every depth below
them) to keep it. Under `--no-check`, the run judges such a claim on what
the step returned: it is `unjudged` when the step returned the field,
and it holds when the step did not (see "The value a claim judges").
Declaring the field in `returns` as optional
(`password: z.unknown().optional()`) keeps it when the step returns it.

`fits-text` compares two texts, and lets a docstring state a program's
output whose times, sizes, and paths change on each run without each
changing part becoming a claim of its own. Both texts are split into
lines at each `\n` or `\r\n`, and one final empty line on each side is
dropped, so the newline a program prints last does not count, and a
program on Windows that ends its lines with `\r\n` fits a docstring
written anywhere. A `\r` anywhere else is an ordinary character. An
expected line that is exactly `...` always stands for any run of actual
lines, none included; no escape makes it a literal line of three dots.
Inside any other expected line, `[..]` stands for any run of characters
within that one line, and every other character matches itself. The
claim holds when the expected lines take up the whole actual text:

```gherkin
Then the build prints
  """
  built [..] files in [..]ms
  ...
  done
  """
```

The expected text is a template, so it comes from the sentence: a
docstring, a capture, or a literal. `defineStep` refuses a `fits-text`
claim whose expected value is `{ from }` or `{ observe }`, since a value a
program wrote is read for stand-ins too: a first run that printed
`step 1`, `...`, and `step 3` would let a second run print any lines
between them.

Judging walks the expected lines once and tries each against only the
actual lines it can start at. A `...` line opens every later line, and
any other line moves each place it fits one line on, so an expected text
with no `...` costs time linear in its lines, one with many costs its
lines times the actual lines at most, and neither costs a number of tries
that grows with each `...`.

A named stand-in, `[..:name]`, says that two changing parts are one
value without stating it: the run one line created is the run a later
line finished. Its name is one or more letters, digits, `_`, or `-`. It
fits as `[..]` does, and then every named stand-in of one name must have
read the same text, anywhere in the text, and stand-ins of two names two
texts:

```gherkin
Then the runner prints
  """
  created run [..:run] at [..]
  ...
  finished run [..:run]
  cleaned run [..:old]
  """
```

A name never moves a line. nukadoko fits the text as though every named
stand-in were `[..]`, takes the first way it fits, and reads the names
there: each `...` takes as few actual lines as it can, from the top, and
each stand-in as few characters as it can, from the left, as long as the
rest still fits. So when two actual lines start `created run`, the
first of them is the one the line above reads, and `[..:a]-[..:a]`
reads `x` and then `y-x-y` in `x-y-x-y`. A name used once still says
that its text differs from every other name's; a part that only changes
takes `[..]`. Finding a way the names agree among every way the `...`
lines could split the text kept a state for each pair of lines two names
could read, and took 5 seconds on a 20,400-line output where each name
could read 200 lines, so judging names costs one more walk of the
expected lines, from the end, and no search. A `[..` that `]` or a
name and `]` do not follow is ordinary text, and no escape makes
`[..:name]` literal. The colon keeps it apart from a range a compiler
quotes from a source line, such as Rust's `&buf[..n]`, which stays
ordinary text.

`is-a` lets a sentence name the kind of a value it cannot state, such as
an id or a time the system generated: "the order id is a UUID". The
expected value is a string that names a kind, read after trimming and
ignoring case, so the pattern's own word can be the literal (`expected:
{ literal: "UUID" }`), or a capture such as `{kind:word}` can fill it.
The kinds are `string` and `text` (a JSON string), `number`, `integer`
(a number with no fraction), `boolean`, `list` and `array`, `object` (an
object that is not an array and not `null`), `null`, `uuid` (8, 4, 4, 4,
and 12 hexadecimal digits joined by hyphens, in any case), `date`
(`YYYY-MM-DD` that names a day of the calendar), `timestamp` (a date and
a time with seconds and an optional fraction, joined by `T`, `t`, or a
space, then `Z`, `z`, or an offset of `+` or `-` with `hh:mm`, `hhmm`,
or `hh`, that names a real day and time; RFC 3339 allows the lowercase
letters and the space, ISO 8601 the three offsets, and a leap second is
refused), and `url` (an absolute `http` or `https` URL that the WHATWG
URL parser accepts, written with `//` after the scheme, and with no
whitespace, no C0 or C1 control character, and no format character such
as a zero-width space, which a reader cannot see). An expected value
that is not a string, or a name that is no kind, breaks the claim, and
the reason lists the kinds. `is-a` and `lacks-field` are the two
compares whose sides are of different JSON types by design, so neither
breaks for that.

`defineStep` refuses an `is-a` claim whose literal is not a string
that names a kind, since it would break on every line, and one whose
literal names a kind its `view` always makes, with no `at`: `string` or
`text` through `view: "text"`, and `list` or `array` through `view:
"lines"` or `view: "comma-list"`. Such a claim holds whenever the view
applies, so it states nothing. A capture's value is known only on a
line, so `nuka check` reports a line whose `{word}`, `{string}`, or
anonymous capture fills an `is-a` claim's plain string key with a name
that is no kind (`claim-kind-unknown`).

`fits-aria-snapshot` lets a sentence state what a page shows by role and
name, and leaves unasked whatever the sentence does not name: "the room
page shows the heading Room 7, and a Score button inside the form". The
expected value is a sentence key the line fills (its docstring, or a
capture for a tree of one line), written as an
ARIA snapshot, the YAML that Playwright's `ariaSnapshot()` prints for a
page's accessibility tree. The actual value is not a value at the
claim's path: `observe` returns the page or a locator under that key,
and nukadoko takes its ARIA snapshot right after `observe` returns,
through the `ariaSnapshot()` of the value's class:

```ruby
args { string :tree }
poll timeout_ms: 5000
claims [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }]

def observe(page:) = { page: page }
```

```ts
args: z.object({ tree: z.string() }),
observe: ({ page }) => ({ page }),
poll: { timeout_ms: 5000 },
claims: [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }],
```

```gherkin
Then the page shows
  """
  - heading "Room 7" [level=1]
  - form "Scores":
    - button "Score"
  """
```

The expected snapshot asks only what it names. Each of its nodes fits an
actual node of the same role with the same name, found at any depth; a
node with no name (`- button`) fits any name. A node's children are
found among the actual node's own children, in their order, with other
children between them, unless a `/children: equal` line asks for
exactly those children, or `/children: deep-equal` for exactly that
tree below the node. A text fits a text that is equal once each run of
whitespace is one space. A state in brackets (`[disabled]`,
`[checked=mixed]`, `[expanded]`, `[invalid]`, `[level=2]`,
`[pressed]`, `[selected]`) must be the state the actual line prints,
and a state set to `false` holds on a line that prints no such state. A
prop line (`- /url: /help`) must equal the actual one. Two or more
lines at the top fit any one node whose children hold them in that
order. The claim holds when the expected snapshot fits; when it does
not, the broken line names the first expected line that fits nothing,
the actual node it was looked for under, and the nearest actual node,
with the state or the prop that differs:

```text
... broken; expected line 2 (button "Submit") fits no child of form "Scores" (actual line 3); nearest: button "Skip" [disabled] (actual line 7)
```

When no node there has the expected line's role, the line names the
actual children at the place the expected line would go: those between
the child its previous sibling fit and the child its next sibling fit
(or the parent's end), since one of them is the line to edit. It names
one such child by its line (`; the child at that place is slider
"Points": "50" (actual line 7)`), and several by their lines:

```text
... broken; expected line 2 (spinbutton) fits no child of main (actual line 5), and no node there is a spinbutton; the 3 children at that place are actual lines 7 to 9
```

The line shows the actual side as the snapshot lines that misfit points
at, numbered, rather than the start of the page: from the child the
previous sibling fit (or the node the expected line was looked for
under, for a first child) to the nearest node, or through the children
at its place, at most 12 lines (`"  - heading \"Alpha\" [level=2]\n ..."
(lines 6 to 9 of ARIA snapshot of observe:page)`). The record keeps the
whole snapshot as `actual`, so a reader sees what else the page
showed. It is a text nukadoko took and never one step code wrote: a value whose class has no `ariaSnapshot()`, such as a string or
a plain object with a function of that name, breaks the claim and names
what it is (`observe:page is a string, and fits-aria-snapshot takes the
ARIA snapshot of a locator or page that observe returns`). A snapshot
the browser could not take leaves the claim `unjudged` with the first
line of the browser's message: a locator that matched no element before
the page's own timeout (30 seconds unless the step set another), or one
that matched more than one. The step's deadline bounds the snapshot as
it bounds `observe`. A timeout tied to a poll's end was refused: near
its end it would leave a reading a few milliseconds, and on Playwright
1.61.1 a snapshot of an element that is there failed under a timeout of
5 ms.

What the format can state and nukadoko cannot judge exactly is refused,
with its line and how to write it: a name or a text between slashes (a
pattern), the `[active]` state, which the snapshot nukadoko takes does
not print, a prop at the top beside a single node, which describes no
node, and a plain text that YAML reads as another value (`3.50` as 3.5,
`null`, `true`), which is quoted to state it as written. An expected
snapshot that names nothing (only comments, `- text: ""`, or a
`/children` line) fits every page, so it breaks the claim. Judging
reads both snapshots once; 420 trees cut from three pages were judged in
about 100 ms.

`defineStep` refuses a `fits-aria-snapshot` claim whose actual is a
value an earlier step returned, which is plain JSON and never a page,
one inside `each`, and one with a `view`, an `at`, or a `count`. It
refuses an expected value that is a literal, `{ from }`, or `{ observe
}`, one read through `expected_view`, and an args key that is not a
plain `z.string()`, since the expected snapshot is the text the line
states, and a tree a program wrote could be the actual one copied. The
docstring and a capture are known only on a line, so `nuka check`
reports a line whose expected snapshot does not read
(`claim-aria-snapshot-unreadable`) or names nothing
(`claim-aria-snapshot-names-nothing`), and under `--no-check` the run
breaks those claims with the same reasons.

Both sides are plain JSON before any compare runs: `null`, a boolean, a
string, a finite number (an integer no larger than
`Number.MAX_SAFE_INTEGER`), an array with no holes and no other keys, or
an object whose prototype is `Object.prototype` or `null` and whose own
properties are all enumerable data properties with string keys. Anything
else (a `Date`, a `Map`, a bigint, `NaN`, an `undefined` item, a
getter, a class instance, a `Proxy`) leaves the claim `unjudged`, and the
reason names what it is and where it sits: `observe:when is a Date, which
is not plain JSON, so the claim was not judged`. Such a value prints one
way in the record and compares another way (every two `Date`s are
structurally equal), so the record could not show what was compared, and
nothing is known about the criterion.

A comparison across two JSON types breaks and names both types, because a
string is never equal to a number for the reason the claim states
(`is-a` and `lacks-field` aside, whose expected side names a kind or a
field). An
expected text that nearly every string holds breaks, wherever it came
from: under `contains-text`, `starts-with-text`, or `ends-with-text`, a
text of only whitespace or nothing; under
`matches`, a pattern that matches the empty string. Under `has-fields`,
an expected object with no field, at the top or at any depth, breaks the
same way, since every object holds it, and the reason names where it
sits: `has-fields has an expected object with no field at items.0, which
every object holds`. Under `fits-text`, an expected text with nothing but
whitespace outside its `...` lines, its `[..]`, and its named stand-ins
breaks too.

`matches` tests the regular expression on a worker thread, which nukadoko
starts outside the step's recorded actions. A regular expression cannot be
interrupted on the thread that runs it, so without the worker a pattern
that backtracks, as one can for minutes on a short text, held the run past
its deadline and past SIGTERM.

Judging is bounded by the step's deadline as a whole (10 seconds for each
judging of a step with no deadline), not claim by claim: each claim, each
item of an `each`, and each pattern takes its time from what is left. A
pattern gets the time left, never none, and one still running when it
runs out is stopped; its claim, or its item, is `unjudged` with that
reason. nukadoko then stops judging, and each claim and each item it did
not reach is `unjudged` too, with a reason that says the deadline passed
and how many were not judged: `the step's deadline passed, so nukadoko
stopped judging: 400 of 400 items were not judged`. An `each` whose
judged items already broke one is `broken`, with the same reason. No
worker is started after the deadline passed, so a slow pattern under an
`each` of 400 items costs one stopped worker, not 400.

#### Each

`{ actual, each: { where?, claims } }` applies item claims to every item of
an array. Paths inside are relative to the item, and an item claim with no
`actual` reads the item itself. `where` selects the items the claims apply
to. When the array is empty, or `where` selects nothing, the claim breaks:
"every item" over nothing is not a measurement. A value that is not an
array breaks it too (`each reads an array, and the value is a string`),
and `nuka check` reports an `each` over a `from` value, read with no
`view`, whose producing step's `returns` parses it as something that is
never an array, as it does for a count (`claim-not-an-array`).

A `where` claim and an item claim overlap when the path one reads is
the start of the path the other reads. The path read is `actual`
followed by `at`, so `{ actual: "a.b" }`, `{ actual: "a", at: "b" }`,
and `{ at: "a.b" }` read one path, and a `view` or a `count` on either
side does not separate them: it reads the same value another way. A
`lacks-field` claim whose field is a literal reads that field under its
path, so a `where` claim that selects the items with no `deleted_at`
field (`{ compare: "lacks-field", expected: { literal: "deleted_at" }
}`) overlaps a claim on `deleted_at` or on the item itself, and not one
on `status`. A field the line fills is not known before the line binds,
so the place of such a claim is its path alone. A `where` claim
that overlaps an item claim and compares with `equal`,
`has-same-items`, `has-fields`, `lacks-field`, `fits-text`, `is-a`, `contains-text`,
`starts-with-text`, `ends-with-text`, `matches`, or `has-item` is refused at import. It selects the items by
the value the item claim then judges, or by a part of it the claim cannot
be told apart from, so "every item" would read as "every item that
holds".

An overlapping `where` claim that compares with `greater-than`,
`at-least`, `less-than`, `at-most`, or `not-equal` is judged at run
time, from the expected values in hand. When the two read one value (one
path, one view, and a count on both or neither; after a view, one `at`
too) and the `where` claim
implies the item claim, the
claim breaks and names both: the same order direction with a bound at
least as strict, or `not-equal` against the same value. An order
compare holds only on a number, and a `not-equal` only on a value of its
expected value's JSON type, and a `where` that cannot compare an item
breaks the claim, so an `is-a` item claim of a kind that is that type
alone (`number`; `string` or `text`; `boolean`; `list` or `array`;
`object`; `null`) is implied too: "every item over 10 has a number
price" holds whatever the prices are. `defineStep` refuses such a pair
when the kind is a literal, and for a `not-equal` when its expected value
is a literal too; the run breaks the rest. "Every item
over 10 costs more than 5" breaks with `each.where[0] selects the items
whose price is greater-than 10, and every such item holds
each.claims[0], greater-than 5, whatever the data, so the claim measures
nothing`. Any other pair is judged on the data: "every item over 10
costs at most 100" holds or breaks on the prices the items have. A `where`
claim that cannot compare an item at all (an undefined value, two JSON
types) breaks the whole claim and names the item, since leaving that
item out would narrow "every item" without a word.

The record keeps the declared `where` claims and item claims with their
expected values, the number of items, the number selected, and at most 20
item results, the broken ones first. Each item result says whether
`where` selected the item (`selected`), with the `where` claim records
that decided it, and a selected item carries its item claim records. A
broken item that is an object carries `identity` too: the first of its
`id`, `name`, and `key` fields that holds a string or a number, as
`{ "field", "value" }`. The run summary line names the `where` claims
and the item claims with their compares and expected values, and for a
broken `each` it ends with the first broken item and what it held:
`; item 1 (name "caller"): "#2" (observe:calls.1.counter) equal "#1"
(sentence:counter)`. For an `each` that nukadoko could not judge, the
line ends with the first selected item it could not judge, what it held,
and why.

#### Observe

`observe(fixtures, args)` is optional. It reads the system when no earlier
step returned the value, and returns an object whose keys the claims read.
Its fixture bag is a step's bag (see "Context API"), so it may use
`request`, `page`, or a project fixture, and it receives a copy of every
args key except the ones a claim names as its expected value, from the
sentence or from `from`, and except the `from` key a claim's actual
starts with when that claim takes its expected value from `observe`
("the strict gate exits 4 when a section did not answer" compares the
exit code an earlier step returned with a value `observe` works out from
the report). A key that reaches it, such as a path an earlier step
returned, is an input; a key withheld from it is what it will be compared
with. Reading a withheld key throws, and a JavaScript step file, which
the types do not reach, is held to the same rule. Withholding keeps the
value the other side reads out of `observe`'s hands. It does not stop `observe` from
returning a constant or a value it worked out itself; the record shows
that one as `measured: none` (see "The record").

`resultOf` throws inside a claim step, and so does a project fixture that
calls it while the claim step runs. `observe` reads the system. A value
from an earlier step reaches a claim step only through `from`, where the
record names the line it came from; read through `resultOf`, the same
value would carry the label `observe:`. A project fixture that kept an
earlier step's value before the claim step began is beyond what nukadoko
can see, and the label is `observe:` then too.

`nuka check` refuses a claim step whose `observe` receives a `from` value
that an expected `{ from }` of the same step reads, or one that holds that
value or sits inside it (`claim-compares-itself`): `observe` could return
its input, and the claim would compare a value with itself. The mirror is
refused the same way, whichever side is the actual: a claim whose actual
value is a `from` value and whose expected value is `{ observe }`, when
`observe` receives another key that holds that value or sits inside it.
The actual key itself is withheld, so only a second `from` key can carry
it, and the finding's fix is to take that key out of `from`. The
run applies the same rule, so a run under `--no-check` and `nuka do --use`
agree with the check: when an args key `observe` received reads the
value the other side reads, one that holds it, or one inside it, the
claim breaks, and its reason names the key. An `each` breaks before any
item when an item claim compares with `observe` and `observe` received
the array's place.

An `observe` that throws records the step as `unobserved`, with the error,
and judges no claim. That is a different result from a broken claim: a
guard inside `observe` that throws is visible as not having measured,
never as a claim that held or broke. `unobserved` means exactly that
`observe` threw. A step deadline that passes while `observe` runs, or
while a poll reads, is `timeout`, and each claim is `unjudged` with the
reason: the deadline is nukadoko's limit, not a reading of the system, so
nothing is known about the criterion. A poll's record keeps the readings
read before the deadline, and `observation` is `observed` when one of
them read a value. A fixture that cannot be set up is the step's own
error, as for any step, and a step with no `observe` is never
`unobserved`. When nukadoko cannot
judge a claim after `observe` returned, the claim's outcome is `unjudged`
with the reason, and the step fails with `claim_unjudged`, never
`claim_broken` and never a step error with no claims: nothing is known
about the criterion. That covers the worker that tests `matches`
stopping or failing to start (as under `node --permission` without
`--allow-worker`), a value no snapshot could take, the step's deadline
passing while it judges, and any other failure while a claim is judged.

#### Poll

`poll: { timeout_ms }` runs `observe` again, 100 milliseconds apart, until
every claim holds on two consecutive readings, or the timeout passes. The
last reading is then judged once and recorded with the number of
readings. One reading that holds is never enough: a page between two
renders can show the expected state for one frame. `poll: false`, or no
`poll`, reads once. `poll` needs an `observe`, since values from earlier
steps do not change between readings, and its timeout cannot exceed the
step deadline's limit. The step's deadline starts when the step begins
reading, and a poll whose timeout would run past it stops 100
milliseconds before it instead, so its last reading starts in time and is
judged. A poll that ran into the deadline would end with no reading
judged. A poll never reads past its own timeout either: its last reading
comes at that timeout and not 100 milliseconds after it, so the 100
milliseconds it stopped short of the deadline are still there to judge
that reading in.

A broken claim that polls reads until its timeout, while a passing one
stops after two readings, so a broken Then costs the whole timeout. Many
Thens read a state that cannot change once it is reached: a screen that
loaded shows a slider or a spinbutton, and goes on showing it. `settled`
beside `timeout_ms` names that state, so the poll stops waiting for a
claim that broke on it:

```ruby
args { string :tree }
poll timeout_ms: 5000, settled: [{ actual: "busy", count: true, compare: "equal", expected: { literal: 0 } }]
claims [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }]

def observe(page:) = { page: page, busy: page.locator("[aria-busy=true]").all_text_contents }
```

```ts
args: z.object({ tree: z.string() }),
observe: async ({ page }) => ({ page, busy: await page.locator("[aria-busy=true]").allTextContents() }),
poll: { timeout_ms: 5000, settled: [{ actual: "busy", count: true, compare: "equal", expected: { literal: 0 } }] },
claims: [{ actual: "page", compare: "fits-aria-snapshot", expected: "tree" }],
```

A settled condition is a comparison of a value `observe` returns with a
literal: `actual` (a key `observe` returns, never a `from`, `events`,
`files`, or args key, since only a value read again can change between
readings), `view`, `at`, `count`, `compare` (`equal`, `not-equal`,
`contains-text`, `starts-with-text`, `ends-with-text`, `has-item`,
`fits-aria-snapshot`, `is-a`, `greater-than`, `at-least`, `less-than`,
or `at-most`), and `expected: { literal }`. The literal is the step's own
declaration, and no sentence has to state it: a settled condition is not a
criterion, it says when a reading is final. A reading settles when every
settled condition holds on it. The poll stops on two consecutive readings
that agree: every claim held on both, as before, or both settled with a
claim broken. One settled reading is not enough, for the reason one
reading that holds is not: a page between two renders can show a state
for one frame. The last reading is then judged once, as it always is, so
the claim breaks. A settled reading never makes a claim hold, and a
reading on which every claim holds is confirmed as before, settled or
not. A settled condition that never holds, or holds only on readings
where the claims hold, leaves the poll as it was: it reads until every
claim holds or the timeout passes. A step that declares no `settled`
polls exactly as before.

The failure message says why the poll stopped, at the end of its first
line, the one `nuka run` prints, so a reading that settled is never read
as the timeout passing:

```text
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll stopped on reading 4, before its 5000 ms timeout, since readings 3 and 4 settled (screen equal "scoring")
claim broken: "spinbutton" (observe:control) equal "slider" (literal:slider); the poll read until its 5000 ms timeout, and no two consecutive readings settled (screen equal "scoring")
```

The record keeps `settled`: each condition as `nuka steps` prints it
(`conditions`), and, only when the poll stopped because the reading
settled, `stop`: the reading it stopped on and what each condition read
there (`actuals`, kept as a reading's are). Each reading has `settled`,
whether every settled condition held on it. `nuka steps` prints each
condition under the claims as `settled: <condition>`.

`defineStep` refuses a settled condition the run would judge one way on
every reading: a boolean literal (a judgment made in code, as for a
claim), a count or an order compare with a literal that is not a number,
a text compare with a literal that is not a text with something in it,
an `is-a` literal that names no kind, or a kind the view always makes,
and a `fits-aria-snapshot` literal that does not read or names no node,
or one with a `view`, an `at`, or a `count`. Such a condition never
holds, so it would never stop a poll and nothing would say so. It also
refuses a `settled` list that names every claim of the step with the
same actual, compare, and literal: a reading then settles only when every
claim holds, so the list never stops a poll.

`poll` tells `observe` whether its last reading held: it is called again
only while the claims do not hold. Any read-until-it-holds has this
property, and an `observe` that counts its calls can use it to return a
value that walks toward the expected one. So the step record keeps the
readings (`readings`): for each, its attempt number, its time, whether
every claim held on it, and each claim's actual value (`actuals`), or the
first line of what `observe` threw, and, for a step that declares
`settled`, whether the reading settled, and, for a step that reads a
page, what the pages had received (`pages`, see "What the pages had
received"). When an expected value comes from
`observe` too, each reading also keeps each claim's expected value
(`expecteds`, an `each` claim's as its declarations' expected values by
label), since the value that walks can be the expected one. Each
reading's value is its own snapshot, taken when it was read. A poll of up to 40 readings keeps them all. A longer
one keeps its first reading, its last, and every reading whose content
(whether it held, and what each claim read, in full before a long value
is cut, or what `observe` threw, and its `settled` and `pages`) differs from the reading just before it, up to 38 of these change
points: the earliest 19 and the latest 19. The record then says how many
readings it left out and how many of those were change points
(`readings_left_out: { readings, change_points }`), and the attempt
numbers show where the gaps fall. Change points are kept, not the first
and last few readings, because an `observe` that pads each candidate
with readings that repeat would push the candidates out of a fixed window.
40 bounds a record to 40 values per claim, and a value whose JSON is
longer than 1024 bytes is kept as its start and its length in bytes. A
reader sees a value that walks toward the expected one without opening
the step file.

`nuka check` requires a claim step whose `observe` reaches the `page`,
`context`, or `pageAs` fixture, directly or through a project fixture, to
state `poll`, as `poll: { timeout_ms }` or `poll: false`
(`claim-poll-unstated`). Whether such a step reads once or until the page
settles is a choice the step file has to make visibly.

#### What the pages had received

A Then that reads a page sends no request of its own, so nothing in its
own requests says which state of the system the page showed. A page draws
what the system answered it, and it often fetches again on its own: a
notice says the state changed, and the page swaps in the answer to a
`GET`. So the record of a claim step whose `observe` reaches `page`,
`context`, or `pageAs`, in a run with a system, names what each open
page had received from the system when the step read it:

```json
"pages": [{ "as": null, "page": 1, "url": "http://localhost:43223/room", "last_response": 0, "in_flight": [1] }],
"page_requests": [
  { "method": "GET", "url": "http://localhost:43223/state", "trace_id": "a899bf5d1c04fb3ac3b325e7e865ec35",
    "span_id": "05f6d495231cc78b", "sent_at": "2026-10-30T07:33:32.355Z", "finished_at": "2026-10-30T07:33:32.367Z",
    "sent_during": "earlier-step", "step": { "step_record_id": "step-20261030-073332-rqe9", "step": "aki-opens-the-room", "line": 8 } },
  { "method": "GET", "url": "http://localhost:43223/state?hold=1500", "sent_at": "2026-10-30T07:33:32.450Z", "finished_at": null,
    "sent_during": "earlier-step", "step": { "step_record_id": "step-20261030-073332-vk55", "step": "the-room-starts-a-refresh", "line": 9 } }
]
```

- `pages` has one entry for each page a browser context had open when
  the reading ended, the default context first and then each `pageAs`
  context in the order it opened: `as` (`null` for the default
  context), `page` (its place among that context's open pages, from 1),
  and `url`. Every open page is listed, because nothing in Playwright
  says which page step code read, and a wrapper around the page object
  would change the object the step reads. The reader matches the page by
  `as` and `url`.
- `last_response` is the latest request of the page whose response the
  page had finished receiving before the reading began, or `null` when
  it had none.
- `in_flight` is every request of the page that was in flight at some
  moment of the reading: its response had not finished when the reading
  began, or the page sent it while the reading ran. A reading is the
  `observe` call and the ARIA snapshots nukadoko takes after it.
- Both are indexes into `page_requests`, which holds each request they
  name: `method`, `url`, `trace_id` and `span_id` (the two ids of the
  `traceparent` the request went out with, from one read of it; both
  `null` when it went without one; both absent when it had not ended
  when the record was written, or Playwright did not give the header
  within 500 ms), `sent_at`, `finished_at`
  (`null` when the page had not finished receiving the response, or the
  request failed), `failed_at` when it ended without a response,
  `sent_during`, and `step`.
- `sent_during` is the boundary that was current when the page sent the
  request, the rule that puts the request's line in that step's
  http.jsonl: `this-step`, `earlier-step` (with `step`, the
  `step_record_id`, `step`, and `line` of that step), `hook`, or
  `pause` (a pause of `nuka run --step`). A page sends requests on its
  own as often as for a step, so `sent_during` says when the page sent
  it, never what made the page send it.
- `span_id` tells apart the requests of pages that share one step's
  trace: every page has the step's trace id, so when three
  pages each sent the same `GET` in one step, the program's three
  request lines carry one trace id and three span ids. The page's
  http.jsonl line names the same `traceparent` (see "Records"), and
  so does each line of the program's that writes it, such as an
  execution event's `trace` field.
- The step's `pages` are the reading its claims were judged on: the only
  reading of a step that reads once, and the last reading of a poll.
  Under `poll`, each reading has `pages` too, and a reading whose pages
  differ from the reading before it is a change point (see "Poll").

This is a measurement of order, never of what a page drew. "Before the
reading began" means that nukadoko had received Playwright's
`requestfinished` event for the request when the reading began. That a
reading came after a response finished does not show that the page drew
from it, and a request in flight does not show that the page was out of
date. In a measurement on Chromium 153.0.8010.12 and Playwright 1.61.1,
none of 300 readings that read text a page swapped in from a response
came before that response's `requestfinished` event. No outcome rests
on it: each claim is judged as it was before. A claim that held on a
reading with a request in flight can have held on a page that was about
to change, so the run summary's entry for that Then names each such
request:

```text
- `features/room.feature:10` the room shows "ready", read with a request in flight (GET http://localhost:43223/state?hold=1500 on page 1, sent during the step at line 9)
```

The requests are a page's documents, `fetch` calls, and XMLHttpRequests
to the system's origin (or, for a system at `localhost`, a name below it at
the same port): the kinds nukadoko stamps. An EventSource is left out,
because its response is a stream that stays open, so it would be in
flight on every reading. A WebSocket sends no request to count, and a
service worker's request belongs to no page. The order comes from
Playwright's `request`, `requestfinished`, and `requestfailed` events,
which every engine sends, so a Firefox or WebKit page has `pages` too,
with `trace_id` and `span_id` `null`, since its requests go without a
`traceparent`.
The DevTools session that stamps the requests could report the same
order on Chromium, but asking Chromium for its Network events on a second
session made a page that loads 200 images and makes 50 fetches take 457
ms against 414 ms (the median of six runs each). The ids are read from
the request once it ended: Playwright did not answer within a second
for 4 of 10 requests still waiting for their responses. A run without a
system has no `pages`.

`nuka check` reports nothing about it. Whether a request is in flight
when a step reads depends on the program's timing in the run, so no fact
about a step file ends only one way.

#### What the pages showed

A claim holds or breaks on the values `observe` returned, and the record
keeps them. A person who reviews the verdict also wants the page around
those values: the rest of the screen, a banner, a spinner, the item next
to the one counted. The only screenshot a scenario had was `final.png`,
taken when the scenario ends, and a page that changes on its own can show
another state by then. In a measured run, a Then held on a badge that read
"Saving..." while `final.png` showed the same badge reading "Saved" 400 ms
later, so the picture contradicted the verdict it sat beside.

So a claim step whose `observe` reaches `page`, `context`, or `pageAs`
takes a view of each open page right after the reading its claims were
judged on (the last reading, under `poll`), before the claims are judged,
and records it as `judged_view`:

```json
"judged_view": {
  "pages": [
    { "as": null, "page": 1, "url": "http://localhost:44935/", "title": "Cart",
      "screenshot": { "file": "judged/page.png", "after_reading_ms": 39 },
      "aria": { "file": "judged/page.aria.yml", "after_reading_ms": 44 } }
  ]
}
```

- `pages` lists every page a browser context has open, in the order
  `pages` uses (see "What the pages had received"), with `as`, `page`,
  `url`, and `title` (`null` when the page did not give it in time).
  The URL, the title, and the ARIA snapshot are redacted, and the
  screenshot covers what shows a secret, as at a pause of a walk (see "A
  walk with a person").
- `screenshot` is a viewport screenshot and `aria` the page's ARIA
  snapshot, files in `judged/` in the step record's directory, named
  `page.png`, `page.aria.yml`, `page-2.png`, and `page.<name>.png` for
  a `pageAs` context. Each is `null` when the capture failed or did not
  finish within 5 seconds, and a screenshot is `null` too when what shows
  a secret was not found in time.
- `after_reading_ms` is how long after the reading ended the browser
  gave that file. The view is taken after the reading, never during it,
  so a page that keeps changing can show a later state; each file says
  how much later. Every page's screenshot is taken before any ARIA
  snapshot, since the screenshot is what a person opens first and each
  capture moves the next one further from the reading. In the measured
  run a screenshot came 39 to 59 ms after its reading and the ARIA
  snapshot 4 to 9 ms after that.
- `aria_in_claims: true` says a claim of the step compared an ARIA
  snapshot (`fits-aria-snapshot`): that claim already holds the tree it
  judged, read within the reading, so the view takes no second one and
  each page's `aria` is `null`.

The view is evidence beside the claims, never what they judged: the
claims are judged on the reading as before, and a view that cannot be
taken leaves `judged_view` out without changing an outcome. Its calls run
inside the step's trace chunk, in a trace group named `nukadoko: view of
the judged reading`, so the trace viewer shows them apart, and the step
record's `actions` leave that group out: they are nukadoko's calls, not
the step's. A Then that reads no page, or whose reading did not end, has
no view; a Then that read no page has its step's `http.jsonl`, which holds
the responses `observe` read, and the run summary links that instead.
`nuka do` records the view the same way.

A view costs time and space: 50 to 100 ms for each Then that reads a page,
and about 10 KB for a screenshot of a simple page at 1280x720. `judgedView:
false` in the config turns it off (see "Environments and secrets").

`final.png` (see "Records") is the scenario's end, taken when its browser
contexts close, and never the moment a Then judged. A reviewer checks a
verdict against `judged_view`.

#### Self-comparison

`nuka check` resolves where each side of a bound claim comes from: the
sentence key, the producing line and path, or the `observe` path. A place
is that origin and the full path, with `view`, `at`, and `count` counted
as steps of it and an array index as a path segment like any key, so `actual:
"r", at: "count"` and `expected: { from: "r.count" }` read one place. An
item claim under `each` reads a place inside any item of the array. The
check reports a claim whose two sides are certainly the same place
(`claim-compares-itself`), because such a claim holds whatever the
behaviour is. Where it cannot be certain, as for any item against one
fixed index, it says nothing. The run compares the two places again with
the values in hand, item by item, and breaks a claim whose two sides read
one place, with a reason.

The check sees places, not values. Two different places that always hold
the same value (an `observe` that reads one thing twice, a constant) pass
it, and the record shows them for a reader to weigh.

#### mutates

A claim step is `mutates: false` by construction: it has no action, so
`defineStep` refuses a `mutates` key on one, and the record says `false`.
This does not overturn the reasoning of the `then-mutates` warning it
replaces. That warning said a sentence in Then position that changes
state is in tension with its position, and a person had to decide which
was wrong. The tension is still there, and its answer is the same: a
sentence that acts belongs to a step that runs, in When position. What
changed is that the question is now a fact the step file states (whether
the step has `run` or `claims`), so `nuka check` reports a step that runs
in Then position as a definite error (`then-without-claims`) instead of a
warning about a declaration it had to trust. An `observe` that writes is
not hidden either: the step record measures it like any other step's
writes (see "Records"). A read-only environment (`policy: "read-only"`)
therefore never refuses a claim step. Its `observe` runs under that
policy as a step that declares `mutates: false` does, and every request,
process, and file it reached is in its step record. Refusing an
`observe` for what it seems to do would need the HTTP method as a proxy
for a write, which this tool does not let overrule a declaration.

#### Where a claim may stand

- `then-without-claims` (error): a feature line in Then position (`Then`,
  and `And` or `But` after a Then) binds a typed step that runs. A step
  that only reads or records a value belongs in a Given or a When.
- `claims-outside-then` (error): a claim step is bound in Given or When
  position, or on a `*` line, which Gherkin gives no position. Only a Then judges, so a broken claim there would
  read as a setup that broke instead of a criterion that failed.
- `scenario-without-then` (warning): a scenario judges no claim. It has
  no Then (a scenario of only `*` lines included), or none of its Then
  lines binds a claim step. It stays a warning, since a scenario that
  only drives a flow can be what the author meant, but the run records
  it: the scenario's entry in `run.json` says what judged it
  (`judged_by`), and the run summary lists it as a `no-claim` entry under
  "What this run does not show". The run decides that from what it judged, not from what the
  lines bind: a scenario whose Then claim step never ran, observed
  nothing, or judged no claim for any other reason is listed too.

Compat steps are not covered by these two codes. They are the migration
door (see docs/typescript/doors.md "Compat steps (the migration door)"), and a compat step cannot
declare claims, so a compat Then stays a compat Then, still reported by
the `then-compat-step` warning. Moving it to a typed step means writing
its claims.

#### The record

A claim step's record has these fields of its own (see "Records"):

- `claims`: each claim in the order the step declares it. A comparison
  carries `actual` (after `view`, `at`, and `count`; absent when the
  place held nothing or a value no snapshot could copy; for a count of
  execution events, the count when it is one number, and `actual_range`
  in its place when it is a range, with `counted`, the lines it counted),
  `actual_from`,
  `view`, `at`, and `count` when the claim names them, `compare`, `expected` (absent on the
  same terms), `expected_from`, `expected_view` when the claim names it,
  `expected_text`, `outcome` (`held`, `broken`, `unobserved`,
  `unjudged`, or `for-judgment` for a `judged-as` claim that read its
  value, with `value_digest` in run.json; see "Judgments"), a `reason` when it broke for something other than the
  comparison itself (an undefined value, two JSON types, an expected text
  every string holds, a view that could not apply, a side compared with
  itself, a value the line states that no claim reads) or when nukadoko
  could not judge it (a value that is not plain
  JSON, a `Proxy`, a value nested too deep, an input `observe` could
  not receive as a copy, a value the args schema changed, a value a
  parameter type's transformer rewrote, the step's deadline passing
  while it read), `measured`, and `expected_measured` when the expected value
  came from `from` or `observe`. An `each` claim carries `actual_from`,
  the `each` declarations (each with `expected_measured` on the same
  terms), counts (`items` is the array's length whenever the array was
  read, whatever ended the claim), and item results, and the same
  `outcome`, `reason`,
  and `measured`.
- `observation`: `observed` when the step read its values, `unobserved`
  when it could not. The step's `error` then says why.
- `attempts`: how many times the step read its values. Each `observe` call
  counts; a step with no `observe` reads its `from` values once, and a
  step that read nothing (its `observe` never ran, or nukadoko refused
  to judge it first) records `0`.
- `readings`, under `poll` only: the readings the step kept (see "Poll"),
  and `readings_left_out` when it did not keep them all.
- `settled`, under a `poll` that declares `settled` only: its
  `conditions`, and `stop` when the poll stopped because the reading
  settled (see "Poll").
- `pages` and `page_requests`, for a step whose `observe` reaches
  `page`, `context`, or `pageAs`, in a run with a system: what each
  open page had received from the system on the reading the claims were
  judged on (see "What the pages had received").
- `judged_view`, for a step whose `observe` reaches `page`, `context`, or
  `pageAs`: what each open page showed right after that reading, a
  screenshot and an ARIA snapshot, and how long after the reading each
  was taken (see "What the pages showed").
- `events_read`, for a step with `events`: each key's reading of an
  earlier step's execution events (see "A claim on a count of events").

`measured` names the recorded channel whose content equals the raw actual
value, the place `actual` reads before a `view` and the `at` after it
(an `at` with no `view` is part of the place), and before a `count`, so
a count names the channel that held the list: `{ "step_record_id",
"channel" }`, where the
channel is a path inside that step record: a process's
`observed.processes[0].stdout`, `.stderr`, or `.exit_code`, a response's
`http.jsonl[1].response_body` or `.status`, or a changed file's
`observed.files[0].content`. An exit code or a status matches only a
number, and a status of 0 (a request with no response) is no channel. A
number that another channel of the same record also holds, a second
exit code or status of that value or the number written on its own in a
text (`"line":1` in a JSON report beside an exit code of 1), names no
channel: content cannot tell which of them the value came from, and
`null` says less than a source that may be false. No value names a
channel while a text channel of the same record was cut, is not text,
or was not read, since what it held is unknown and it may be the
source. A
claim that reads a `from` value looks in the producing step's record
alone; a claim that reads `observe` looks in the claim step's own alone.
It is `null` when no channel holds that value. It is information about
where the value came from, never a condition of the claim. It matches by
content: it says that a channel holds the same value, not that `observe`
read it there. A constant that `observe` printed through a process of its
own, or one that equals what such a process printed, names that channel
all the same, and the step record's command lines show which it was.
A claim on a `files` key is the exception to matching: nukadoko made the
list from the producer's processes, so `measured` names them by where it
read them (see "Files an earlier step changed"), and is `null` when it
made no list.

`measured: null` is what a constant looks like: a value that step code
wrote, or worked out, is in no channel. It is also what a part of a
channel looks like, since a channel matches only as a whole: a title read
out of a JSON response body, or one line of a program's output, is
`null` too. So `null` does not mean the claim is hollow. It tells a
reader where to look, and the run summary prints it on every claim's line
as `measured: none`, or `measured: <channel>` (with `of <step record id>`
for a channel of another step). A `fits-aria-snapshot` claim's actual is
the ARIA snapshot nukadoko took, which no recorded channel holds, so its
`measured` is `null` too; its label, `ARIA snapshot of observe:<path>`,
is what says nukadoko took it.

`expected_measured` is the same search for an expected value that came
from `from` (in the producing step's record) or `observe` (in the claim
step's own), and it is absent for a value the sentence states or a
literal, which the feature holds. The search skips the channel `measured`
names: a claim whose two sides are one channel compares that channel with
itself. `expected_measured: null` is what a constant on the expected side
looks like: a When step that returns `wanted: 0` beside the exit code it
measured gives its Then an expected value no channel holds, even when the
program did exit 0. The run summary prints it after `measured` as
`expected measured: none` or `expected measured: <channel>`, and for an
`each` names the declaration (`expected measured: claims[0] none`).

A broken claim fails the step with `error.kind` `claim_broken`, and the
message names the claim:

```text
claim broken: "food: 5.5\nrent: 100" (from:run-tally@16.stdout as text) equal "food: 5.5\nrent: 101" (sentence:expected); first difference at line 2: actual "rent: 100", expected "rent: 101"
```

A broken `equal` on a text that has more than one line or is too long
to show whole, or on two arrays or two objects, ends with where the two
values first differ: the line or the character of a text, the path of
keys and indexes inside an array or an object, and what each side holds
there. A broken `has-fields` ends the same way with the first expected
field that does not fit: its path, and what each side holds there,
`nothing` for a field the actual object lacks, or both lengths for an
array of another length (`; first field that does not fit at tags:
actual 2 items, expected 1 item`). A broken `lacks-field` ends with the
field the object holds and its value (`; field "password" is present and
holds null`). A broken `has-same-items` ends with the items the two
lists do not share, paired as the compare pairs them: an expected item
that pairs with no actual item is missing, and an actual item that pairs
with no expected item is extra. Each kind gives its count, then its
first three items, each with its value and its index on its own side,
then how many more (`; 1 actual item is extra: ["4","chair","2"] (item
3)`). A broken `equal` on two lists with an item inserted or removed
names the items the two do not share in order, in place of the first
difference, since every item after an inserted one differs by place.
It keeps the longest run of equal items, in order, so an inserted item
is one extra item. Between two items it keeps, a stretch that holds as
many items on each side holds items changed in place: the line names
how many, and the first with its index, its expected index when that is
another, and where it first differs. Any other stretch holds missing
and extra items, named as for `has-same-items` (`; 1 actual item is
extra: ["4","chair","2"] (item 1); item 4 (expected item 3) changed at
2: actual "2", expected "1"`). Two lists that differ only in items
changed in place keep the first difference, which names the field, and
two that hold the same items in another order say so before it (`; the
same items in another order, first difference at 0: actual "b",
expected "a"`). Two lists whose part between the items equal in place
at their start and their end makes more than 250,000 pairs of items
end without these parts: with the first difference for `equal`, and
with the outcome for `has-same-items`. A broken `fits-text` ends with how
far the expected text fit and the first expected line that fits nothing
after that, with the actual line where it stopped, or `nothing` past the
end; when every expected line fits, it names the first actual line left
over (`; expected lines 1 to 2 fit, and expected line 3 fits nothing from
actual line 2: actual "wrote dist/a.js", expected "wrote dist/c.js"`), or
the first two named stand-ins that break it, with what each read and the
actual lines it read them in (`; every expected line fits, but [..:run]
reads "r1" and then "r2" in actual lines 1 and 4: actual "created run r1
at 12:00", then "finished run r2"`, or `[..:old] and [..:new] both read
"r1"`). One line per broken claim, with the first item that broke under an `each`
on the line below it, named by its index and its `identity` when it has one,
or, under an `each` that nukadoko could not judge, the first item it could not judge.
A claim nukadoko could not judge fails the step with `claim_unjudged`
instead, and its line starts `claim unjudged:`. The run summary lists
every claim of every Then under "Claims", one line each, in the same
words with the outcome after them.

The Allure results show each claim as a child step of its step, named by
the same line, passed when it held, failed when it broke, and broken when
the step observed nothing or nukadoko could not judge it, with the values
and their sources as
parameters (see "Allure results"). The cucumber-messages stream attaches
the claims to the step as `claims.json`, with media type
`application/vnd.nukadoko.claims+json`, and a broken claim's step result
carries an `exception` of type `nukadoko.ClaimBroken` with the same
message (see "Messages stream").

`nuka do` runs a claim step the same way: it reads its values, judges
every claim, and writes the same record.

### Keyword semantics

Gherkin keywords carry a fact because nukadoko trusts the **`mutates`
declaration**. The tool does not derive this fact again from execution or
override a conflicting declaration. Real suites require the following
layers. The same sentence can appear correctly in both Action and Outcome
positions. Suites often use `And` to chain actions after `Then`. A step
that wraps an arbitrary command cannot have one accurate `mutates` value
for every occurrence. Therefore, a per-step Boolean cannot describe a
per-occurrence fact:

- `mutates` states the step's **declared intent**. Its default is `true`,
  and read-only steps declare `false`. A claim step is `false` by
  construction (see "Claims").
- **During static analysis**, position is checked by what a step is, not
  by `mutates`: a Then binds a claim step, and a claim step stands only
  in Then position (`then-without-claims` and `claims-outside-then`,
  both errors). Whether a step runs or claims is a fact its file states,
  so the check needs no declaration to trust. The `then-mutates` warning
  that read `mutates` in Then position is gone, because every step that
  runs is now reported there as an error; "Claims" says why its reasoning
  still holds.
- **Read-only environments refuse a declared-mutating step before it
  runs.** This rule includes a part reached through `call` (see "Parts").
  This is the only place where the declaration gates execution.
- **At run time**, the step record stores what the execution did, as far
  as the tool can measure it exactly (see "Records"). It stores no verdict
  about writes. What it stores does not decide a read-only environment's
  policy. Nukadoko trusts `mutates: false` whatever the step record holds.
- Gherkin classifies an `And` or `But` step with the pickle step type of
  the preceding primary keyword (Given, When, or Then). Gherkin's pickle
  compiler defines this behavior. Therefore, an action written as `And`
  after `Then` is in Then position, and a step that runs there is
  `then-without-claims`. An action that follows a claim goes under a new
  `When`. A `*` line has no position at all, so a claim step there is
  `claims-outside-then`.
- Measurement cannot decide this fact. The HTTP method is a proxy for
  write semantics, not the semantics itself. GraphQL, RPC-over-POST, and
  many vendor query APIs use POST for a semantically pure read, and a
  server can change state on a GET. The external system defines whether a
  call changes server state. Nukadoko observes only the lower HTTP layer.
  Each protocol uses different data to distinguish reads from writes.
  Examples include a GraphQL body's `query` or `mutation`, an RPC method
  name, and a vendor path convention. A general mechanical rule cannot
  make this distinction. The rule is therefore: measure what can be
  measured exactly, mark what cannot, and never infer a write from a
  method. The step record keeps what a step sent and received. It does
  not say whether the server state changed.
- A reader can use the step record to disprove an incorrect declaration
  after execution. This boundary marks the end of the tool's authority
  over mutation semantics.
- Nukadoko does not perform that comparison on what it measures of a
  request. `nuka run`, `nuka check`, and the run summary do not claim
  that a request's method and a declaration conflict. Such a claim would
  treat the HTTP-method proxy as a settled fact. It would report every
  GraphQL read, RPC-over-POST read, or vendor POST read as a false
  positive. For the same reason, nukadoko does not enforce mutation
  semantics at run time. A person reviewing the pull request reads the
  declaration and the step record side by side.
- The one comparison nukadoko makes is with what the program itself says
  it did. A `db` execution event whose change persisted, on a table
  that holds state (see "Lists"), is the program's own account of a
  write, not a proxy for one, so `nuka run` sets it beside a step that
  declares `mutates: false` as the note `undeclared-write`. The note
  decides nothing: the step still runs, its cell keeps its outcome, a
  read-only environment still trusts the declaration, and the person
  decides whether the declaration or the program is wrong.
- Compat (untyped) steps have no `mutates` declaration (see
  docs/typescript/doors.md "Compat steps (the migration door)"), and they
  cannot declare claims. The
  `then-compat-step` warning from `nuka check` identifies
  this coverage gap when a compat step is bound in Then position: nukadoko
  cannot see what such a step judges. Run-time observation records the same
  measurements as it does for any step, but they gate nothing.

## Program

The criteria live in `nukadoko.config.ts`: the features, the steps, the
fixtures, the parameter types, and the secrets.
The program under test lives in the same file, as `program`: a function
that returns how nukadoko builds the program, prepares its state, starts
it or reaches it, and the environment variables its processes get.

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      build: ["bundle install"],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { RAILS_ENV: "test", DATABASE_URL: "sqlite3:{dir}/test.sqlite3" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: ["npm run build"],
    prepare: ["node dist/migrate.js"],
    serve: { command: "node dist/server.js", ready: "/health" },
    env: { PORT: "{port}", DATABASE_PATH: "{dir}/app.sqlite3" },
  }),
});
```

The program is apart from the criteria, although both are in one file,
because a run compares criteria across commits (`nuka run --base`, see
"Verdicts"), and the program goes with the code.
The mapping that a run compares is the config without `program`: a
change to how the program builds is not a change to any criterion.
nukadoko reads the program from the tree it builds: the tree the run
was started in, and under `--base` the base tree too, which builds the
base's code from the base's config.

A config with no `program` has no program to start.
The run starts no system, `run.json` holds `systems: []`, and each step
record's `system_name` is `null`.
That is the right shape for a command-line tool whose steps run commands
with `runCommand`: such a project needs nothing new, as long as its
steps run only files git tracks. Under `--base`, the base and old trees
hold nothing git ignores, so a step that runs build output such as
`dist/cli.js`, or a path it builds to `<root>/node_modules`, finds
nothing there and breaks in that system, a cell that reads like a product
result. Such a project needs a program whose `build` makes that
output in each tree (`build: ["npm run build"]`, no `serve`). When a
step file imports that output, build it at head before `nuka run` too,
since the check before a run loads head's step files before any build.
A step that runs a package's command resolves it from head's root, which
both trees sit inside.

### The fields

| Field | What it holds |
| --- | --- |
| `build` | commands run once per tree per run, in the tree's root, before any system (`npm run build`, `bundle install`, `go build ./...`) |
| `prepare` | commands run once per system, in the tree's root, with the system's env (`bin/rails db:prepare`) |
| `serve` | `{ command, port, ready, timeout_ms }`: the server nukadoko starts, waits for, and stops (below) |
| `url` | an `http:` or `https:` URL, or a function of the system that returns one, for a program nukadoko does not start (below) |
| `env` | the variables the system's processes and the steps' process get, with placeholders (below) |
| `lists` | `{ routes, flags }`: one command per kind of place the program has, each printing one JSON object per place, read in a system nukadoko serves with an events file (see "Lists") |
| `setup` | `(system) => unknown`, run once per system after `serve` answers and before the first scenario, to create the system's test tenant, seed data, or switch a flag; `system` is `{ name, root, dir, signal, url, port, env, services, conditions }`, and what it returns reaches every step as the `setupResult` fixture (see "Steps reach"); `{ run, timeout_ms }` gives it a limit of its own (below) |
| `environments` | named overrides of any field above, plus `policy`, `envFiles`, `version`, and `conditions` (below) |
| `defaultEnvironments` | the environments a run without `--env` starts, in this order: names of `environments`, or `default` (below) |
| `services` | the program's services by name, each with its own `build`, `prepare`, `serve` or `url`, `env`, and `lists`, and `root` and `external` (see "Services") |
| `primary` | the service whose URL the steps reach, required when `services` names two or more (see "Services") |
| `stepsReach` | `"url"` or `"any"`, `"any"` by default: how far the code that runs with the scenarios may reach into the program (see "Steps reach") |

`serve` and `url` are two ways to reach the program, so writing both is
refused.
A program with neither is valid: its system runs `build` and `prepare`
and has no URL, for a tool whose steps run what `build` made.

A command is an argv array, or a string split on whitespace.
Neither goes through a shell, and a string has no quoting rule: a word
that holds a space is written as an array.
A shell would make what runs depend on the host's shell, and a quoting
rule would need a shell-words parser, which is a dependency.
A project that needs a pipe or a `&&` writes `["sh", "-c", "..."]`.
Every command runs in the tree's root.
On Windows a bare program name such as `npm` is looked up through `PATH`
and `PATHEXT`, and a `.cmd` or `.bat` file runs through `cmd.exe`, the
same way `runCommand` starts one.
A `build` or `prepare` command that exits with a code other than 0 stops
the system before anything after it runs.
An entry of `build` or `prepare` is a command, or `{ command, timeout_ms }`
for a command that needs a limit other than the default (see "Limits").

`program` is a function, called once when the config loads, that
returns the program; it is a function so that the program's values are
not part of the config's mapping (see "Verdicts").
A `program` that is not a function, that throws, or that returns a
Promise is refused, and so is a key the shape does not have; a key that
differs from a real one only in case names the real one.
Each refusal is `config-invalid`, names the config, and stops every
command that reads it, `nuka check` included.
A program file of an earlier release (`nukadoko.program.ts`,
`nukadoko.program.mts`, or `nukadoko.program.rb`) at the project root
is refused with `program-file-moved`, so that a program it describes is
never left unstarted without a word.

### Services

A program that runs more than one service names each under `services`,
and `primary` names the one the steps reach.
A service holds the fields a program of one holds for its own code
(`build`, `prepare`, `serve` or `url`, `env`, and `lists`), and `root`,
the directory its code is in, relative to the project root or absolute.
`setup`, `environments`, and `defaultEnvironments` stay at the top
level, and the top level's `env` reaches every service, under the
service's own.
A program that writes no `services` is one service named `main`, so a
program of one reads as it always did.

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: lambda {
    {
      primary: "shop",
      services: {
        shop: {
          root: "../shop",
          build: ["npm ci"],
          serve: { command: "npm start", ready: "/health" },
          env: { PORT: "{port}", BILLING_URL: "{service.billing.url}" }
        },
        billing: {
          serve: { command: "bin/rails server -p {port}", ready: "/up" },
          env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" }
        },
        crm: { external: true, url: "https://sandbox.crm.example" }
      },
      environments: {
        local: {},
        staging: {
          services: {
            shop: { url: "https://shop.staging.acme.example" },
            billing: { url: "https://billing.staging.acme.example" }
          }
        }
      },
      defaultEnvironments: ["local"]
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    primary: "shop",
    services: {
      shop: {
        root: "../shop",
        build: ["npm ci"],
        serve: { command: "npm start", ready: "/health" },
        env: { PORT: "{port}", BILLING_URL: "{service.billing.url}" },
      },
      billing: {
        serve: { command: "bin/rails server -p {port}", ready: "/up" },
        env: { RAILS_ENV: "test", SHOP_URL: "{service.shop.url}" },
      },
      crm: { external: true, url: "https://sandbox.crm.example" },
    },
    environments: {
      local: {},
      staging: {
        services: {
          shop: { url: "https://shop.staging.acme.example" },
          billing: { url: "https://billing.staging.acme.example" },
        },
      },
    },
    defaultEnvironments: ["local"],
  }),
});
```

Here `nuka run` builds shop in its clone next to the repository, starts
shop and billing, each able to reach the other, and runs the scenarios
against shop.
`nuka run --env staging` runs the same scenarios and the same steps
against the two deployed services and starts nothing.

- `primary` is required when `services` names two or more, and names
  one of them.
  The steps' `page`, `context`, `pageAs`, `request`, and `baseURL` use
  its URL, and `setup` runs against it.
  A step reaches another service through the `services` fixture, by
  name (see "Context API").
- A service's name is lowercase letters, digits, `_`, and `-`.
- Every service's port and URL are known before any of them runs a
  command, so `{service.<name>.url}` and `{service.<name>.port}` name
  another service's in `env` and in `prepare`, `serve`, and `lists`
  commands (see "Placeholders").
- The services' `build` and `prepare` commands run one service after
  another, in the order `services` lists them.
  Then every `serve` starts at once, and each waits for its own `ready`.
  The first one to fail stops the system, and the rest with it.
- Each service keeps its state and its log in a directory of its own,
  `systems/<environment>/<service>/`, which is its `{dir}`, with its own
  `program.log` there.
- A system that does not start says which service kept it from starting:
  the message of `program-start-failed` starts with `service <name>:`,
  and ends with the last lines of that service's log.
  The system's entry in `run.json` and that service's carry the same
  reason as `error`.
- An environment writes a service's fields under its own `services`,
  by name, over the top level's (see "Environments").
  A program of one writes its fields at the top level, as before.

Where a service's code is decides how `nuka run --base` builds it, and
`root` says where it is:

| `code` | When | Under `--base` |
| --- | --- | --- |
| `tree` | `root` is inside the repository, or not written (the project root) | built again from the base's tree, at the same place in it |
| `checkout` | `root` is outside the repository, such as another service's clone next to it | the same directory for head's system and the base's, built once a run |
| `external` | `external: true` | reached at the same `url`, since nukadoko knows no code of it |

A service's `root` is read from head's project in every tree, so
`../shop` names the same clone for head's system and the base's.
A service with `external: true` writes `url` and nothing nukadoko would
run: `root`, `build`, `prepare`, `serve`, `env`, and `lists` are refused
with `config-invalid`.
A request to it carries no `traceparent` (see "Trace context and the
program's log").

A `root` that names no directory is `program-service-root-missing`, an
error of `nuka check`.
`nuka run` and `nuka do` refuse with it before anything builds, even
under `--no-check`, so a run in CI that has no clone of another service
stops with that name rather than with a build that failed in a
directory that is not there.
An environment that reaches the service at a `url` needs no clone.

### serve

nukadoko starts `serve.command`, waits until `ready` answers, sends the
system's requests there, and stops the program after the system's pass.

- `port` is `"auto"` (the default) or a number.
  `"auto"` takes a free port for each system: nukadoko listens on port 0,
  reads the port the operating system gave, and closes it before the program starts.
  A number is checked first: when something already answers on it, the
  system fails, since every request would reach a server nukadoko did not
  start and the scenarios would pass or fail on its behalf.
- The program learns its port only from a placeholder: `{port}` in the
  command (`bin/rails server -p {port}`) or in `env` (`PORT: "{port}"`).
  nukadoko sets no variable a program did not ask for, because `PORT` is a
  convention and not every program reads it.
- The system's URL is `http://localhost:<port>`.
- `ready` is a path on the system's server, `/` by default.
  It starts with one `/`: `//example.com/up` would name another host,
  and so would a `\` after the first `/`, which a URL parser reads as a
  second one, so both are refused when the file is read.
  nukadoko sends `GET` to it every 100 ms, each request with 2 seconds to
  answer, until one answers with a 2xx status.
  Only a 2xx answer counts as ready.
  A redirect is neither followed nor counted: a ready path that sends a
  visitor to a login page, or to another host, would otherwise answer for
  a program that cannot take requests yet.
  Any other status, or no answer, is asked again at the next poll, and
  when `ready` does not answer in time, the message names the last
  answer, with where a redirect pointed.
  A port that accepts connections is not enough: Rails and many other
  servers listen before they can answer, and a scenario that starts then
  fails for a reason the criteria do not name.
- `timeout_ms` is how long the program has to answer `ready`, 60,000 by
  default.

The program runs in a process group of its own on POSIX, as every
command of a system does.
Stopping it sends SIGTERM to the group and gives the whole group up to
5 seconds, until no process of it is left, and then sends SIGKILL to what
is left, so a child the program started (`npm start` starts the server
as one) can write its last lines after the process nukadoko started has
exited, and does not keep the port.
A process of the group that exited but that its parent has not collected
(a zombie, under a PID 1 that does not collect orphans, as in many
containers) counts as gone on Linux, and as still there elsewhere, where
the group then waits out its 5 seconds.
So does a process that has begun to exit on Linux: it closes its files
before it becomes a zombie, and it runs no code after that.
A `build` or `prepare` command's group gets SIGKILL as soon as the
command exits, so a child the command left running neither outlives it
nor keeps its output open, which would keep the phase from ending.
A service that has to outlive its `prepare` command, such as a database
server, starts in a session of its own (`setsid`), as a daemon does;
nukadoko does not stop such a service.
On Windows a signal ends only the process it names, so the whole tree
ends with `taskkill /t /f`.
`taskkill /t` finds the tree through the process nukadoko started, and
Windows has no process group to find it otherwise, so once that process
has exited, a process it left running is out of reach.
On Windows `serve.command` is therefore the server itself, or a
launcher that keeps running while the server does, as `npm start` does,
and never a launcher that starts the server and exits: nukadoko can
neither find nor stop the server such a launcher leaves behind.
The launcher's exit is the program's exit: before `ready` answers it
fails the system, and after that the stop reports `program-exited`.
A child that a `build` or `prepare` command leaves running on Windows
is out of reach the same way.
On every platform `serve.command` stays in the foreground. A command
that daemonizes, as `rails server -d` does, exits before `ready`
answers, which fails the system, and the daemon it started runs in a
session of its own, out of reach of the stop, so it keeps running and
holds its port after nukadoko exits. Run the server without its daemon
flag.
A program nukadoko started does not outlive nukadoko: when the process
exits by any path it can handle, a signal or a crash included, every
system's process group still running is killed.
SIGKILL is the exception: no process can handle it, and each system's
process group is a group of its own, so it outlives a SIGKILL to
nukadoko; `kill -- -<pgid>` stops it.
A process that a step, a hook, a fixture, `setup`, or a `url` function
spawns is in no system's group, and nukadoko does not stop it when it
exits.

The system fails when a `build` or `prepare` command fails, when the
program exits before `ready` answers, when `ready` does not answer in
time, when `setup` throws, or when a phase passes its limit.
nukadoko stops what it started, and the message names the command, how
it ended, and the last 20 lines of the system's `program.log`.
The message, the `program-exited` warning, and the line a ready system
prints name the log by its path from the project root, as every path in
the project nukadoko prints does, a refusal of the config or the program
file included; `run.json` names it from the run directory.
When the program exits during the pass, the system's stop reports
`program-exited`, a warning: the requests after that found nothing
listening, and the failed steps alone would not say why.

### Limits

Every phase of a system has a limit, so a phase that never ends fails the
system and names itself, where a run would otherwise wait with nothing on
the terminal to say on what.

| Phase | Limit by default | To give it another |
| --- | --- | --- |
| each `build` or `prepare` command | 600,000 ms | `{ command, timeout_ms }` in place of the command |
| `serve`, until `ready` answers | 60,000 ms | `serve.timeout_ms` |
| `setup` | 60,000 ms | `setup: { run, timeout_ms }` |
| a `url` function | 60,000 ms | `url: { resolve, timeout_ms }` |
| each `lists` command | 60,000 ms | `{ command, timeout_ms }` in place of the command |

```ruby
Nukadoko.config(
  program: -> {
    {
      build: [{ command: "bundle install", timeout_ms: 1_200_000 }],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      setup: { run: ->(system) { seed_admin(system.url) }, timeout_ms: 120_000 },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: [{ command: "bundle install", timeout_ms: 1_200_000 }],
    prepare: ["bin/rails db:prepare"],
    serve: { command: "bin/rails server -p {port}", ready: "/up" },
    setup: { run: (system) => seedAdmin(system.url), timeout_ms: 120_000 },
  }),
});
```

Each `timeout_ms` is a whole number of milliseconds from 1 to
2,147,483,647, the longest delay a Node.js timer keeps.
A longer one would fire after 1 ms and fail its phase at once, so loading
the config refuses it with `config-invalid`, naming the field
and the limit.

A phase past its limit fails the system with `program-start-failed`, and
the message names the phase, its command, the limit, and the end of the
system's `program.log`, as any other failure to start does.
A command past its limit is stopped as `serve` is: SIGTERM to its process
group, up to 5 seconds for the whole group to end, and SIGKILL to what is
left.
`setup` and a `url` function run in nukadoko's own process, where
nothing can stop a function from outside.
One past its limit is abandoned: the system fails without waiting for it,
and `program.log` ends with a line that says the function was abandoned
at its limit.
The `signal` in the function's argument, an `AbortSignal`, is aborted
then, and when a signal to nukadoko stops the start while the function
runs.
A function that honours it stops; one that does not goes on until it
ends or nukadoko exits, and a process it spawned is not stopped by
nukadoko even then (see "serve").

### Placeholders

`env` values and the words of `prepare`, `serve`, and `lists` commands
may name a placeholder:

| Placeholder | Its value |
| --- | --- |
| `{port}` | the service's port: the one nukadoko gave `serve`, or the port of `url`, as written or the scheme's (443 for `https:`, 80 for `http:`) |
| `{url}` | the service's URL: `http://localhost:{port}`, or the `url` the file names |
| `{service.<name>.url}`, `{service.<name>.port}` | the URL and the port of the service `<name>` of the same system (see "Services") |
| `{dir}` | the service's directory, `.nukadoko/runs/<run_id>/systems/<environment>/<service>/`, as an absolute path |
| `{root}` | the directory the service's commands run in, as an absolute path: its `root` in the tree the program is built from, the tree's root when it writes none |
| `{system}` | the system's name: the environment it runs |
| `{token}` | 32 random hexadecimal characters made for this system |
| `{events}` | the absolute path of the empty file a system nukadoko serves gets for its program's execution events, outside the run directory (see "Execution events") |
| `{condition.<name>}` | the value the system's environment declares for that condition under `conditions`, as text: `true`, `false`, or the string |

Each service fills its own fields with its own values, so `{port}` in
billing's `env` is billing's port, and `{service.shop.url}` is how
billing names shop's.
`build` runs once per tree, before any system exists, so a `build` command
may name `{root}` alone.
A `lists` command runs only in a system nukadoko serves, which has every
value but a `{condition.<name>}` its environment does not declare.
Every system with a URL has a port, so an environment that swaps `serve`
for a `url` keeps a top-level `PORT: "{port}"`.
`{service.<name>.url}` and `.port` that name a service the program does
not write, or one with no URL, are refused the same way, as is a
placeholder a service has no value for; an external service fills
nothing, so it is not checked.
A placeholder the system has no value for is refused by name before
anything runs: `{port}` or `{url}` in a system with neither `serve` nor
`url`, `{events}` in a system nukadoko does not serve, or
`{condition.<name>}` in one whose environment does not declare that
condition, the default system included, which declares none.
The fix names only what the system lacks: `{root}` alone, or a move to
`prepare`, for a `build` command, `serve` or `url` for a system with
neither, `serve` for `{events}`, in place of the `url` of a system that
has one, and the condition under the environment's `conditions` for
`{condition.<name>}`.
A system that is no environment of the file, the default system when `environments` has no `default` entry, has no `conditions` to declare one in, so its fix names the environments that declare the condition instead.
`nuka do` there also prints a `do:` line, the same call with `--env` and the first of them.
The recipe alone says which placeholders a system has, so the refusal does
not wait for the system.
`nuka check` reports `program-placeholder-unfilled`, an error, for each
gap of each system a `nuka run` with the same `--env` flags would start:
each environment `--env` names, or without `--env` the ones a run
without it selects (every environment that declares `conditions`, or
the default system when none does).
A system nothing in the invocation starts is not checked, so an
environment written for another use does not refuse a run of the others.
`nuka run` and `nuka do` refuse with the same code for the systems they
start, before any `build`, `prepare`, or version probe runs, so a
`build` shared by a later system does not run either.
Any other text in braces stays as written, so a JSON value or a shell
brace in a command needs no escape.
`{world}` is the one exception, because it is what `{system}` was called
before: a field that writes it is refused by name with its own code,
`program-placeholder-renamed`, whose fix names the field and `{system}`.
`nuka check` reports it, and `nuka run` and `nuka do` refuse with it,
ahead of every gap, since a renamed name is no gap at all: nothing fills
it, so the program would be handed those characters as they stand.

`{condition.<name>}` is how a program reads the switch its environment
declares, so the switch the program runs with and the side a cell counts
for are one value: `env: { BANNER: "{condition.banner}" }` hands the
program `false` in an environment that declares `banner: false`.
`build` runs before any system, so it has no condition.

`{token}` is for a value the program and the steps must share and nobody
else may read, such as a seeded admin's password or a signing key.
It is redacted wherever a record could show it, as
`{{secret.SYSTEM_TOKEN}}`: in `program.log`, in every step record, and in
`run.json`.

`{dir}` is where a system keeps its state: a SQLite file, a pid file, an
upload directory.
Two systems never share it, so two runs at once, or two environments of
one run, never write the same database.
Retention removes it with its run.

### env

`env` is a map of variable names to values, placeholders filled.
The system's processes (`build` aside, which runs before the system) get
the environment `nuka` itself runs in, with `env` over it.
They do not get the config's env files, which hold the steps' secrets
and not the program's.

The steps get `env` too, so a step, a `runCommand` child, and the server
read `DATABASE_PATH` the same way.
A variable whose value names `{events}` is the one exception: only the
program gets it (see "Execution events").
During the system's pass, `process.env` holds `env`, and the previous
values come back after the pass.
The `env` fixture is the env files, then `env` over them.
Under `--concurrency` each worker applies the same values.
A step file is imported before any system's `env` is set, in a run at
`--concurrency 1` and in every worker alike, so a module that reads
`process.env` while it loads sees the same values in both.
A step reads the system's `env` when it runs, from `process.env` or the
`env` fixture, not when its file loads.

### Systems

A system is one pass of a run against one program.
A run starts one system for each environment it selects, of the tree it
was started in, and under `--base` one more for each environment where
the base tree or the old tree has a cell to run, or the base system a row
to run for `paths` (see "Verdicts").
Every scenario of the pass reaches the same program, so the state one
scenario writes is there for the scenarios after it; a scenario that
reads state creates it first and claims only on what it created.

- `nuka run` starts the system before the environment's BeforeAll hooks,
  since a hook may already talk to the program.
  It stops the system after the AfterAll hooks and after the `"process"`
  scope fixtures are torn down, since a fixture's teardown may too.
- Under `--concurrency`, the parent process starts the system, and every
  worker sends its requests there.
- `nuka do` starts the system for its one execution and stops it after.
  The system's directory is `system/` inside the step record's directory.
- When a system does not start, the run reports `program-start-failed`
  with the message above, runs no scenario and no BeforeAll or AfterAll
  hook in that environment, and exits 1.
  `nuka do` reports the same finding, exits 1, and writes no
  `record.json`; the record's directory keeps each service's
  `program.log`, under `system/<service>/`.
- A signal (SIGINT, SIGTERM, or SIGHUP) while a system starts stops the
  start at once.
  `nuka run` and `nuka do` exit through their signal handling, which
  kills every program still running, so a server that has not answered
  yet is not left behind.
  Under `--concurrency` the parent, which starts the system, kills what
  the start is running, starts no worker, and reports `run-incomplete`
  instead of `program-start-failed`: the program did not fail.
- A system prints one line on stderr as each `build`, `prepare`,
  `serve`, `setup`, and `lists` phase starts, so a long wait says what it waits
  on.
  A system that ran a command or `setup` prints one more once it is
  ready, with what each phase took, the URL, and the log.
  A path under the project, such as a command's `{dir}` or `{root}`,
  is printed relative to the project root, as every path nukadoko
  prints is:

```text
system default: build started: npm run build
system default: prepare started: node dist/migrate.js
system default: serve started: node dist/server.js, waiting for http://localhost:41873/
system default: build 2.1s, prepare 0.4s, serve 1.9s, http://localhost:41873  (log .nukadoko/runs/run-20261024-101500-a1b2/systems/default/main/program.log)
```

In a system of several services, each phase's line names its service,
and the last line names each service's URL and the system's directory:

```text
system default: shop: build started: npm ci
system default: shop: serve started: npm start, waiting for http://localhost:41874/health
system default: billing: serve started: bin/rails server -p 41875, waiting for http://localhost:41875/up
system default: shop http://localhost:41874, billing http://localhost:41875  (.nukadoko/runs/run-20261024-101500-a1b2/systems/default)
```

What `setup` and a `url` function print, through `console` or straight
to stdout or stderr, goes to stderr and to `program.log` (the primary
service's for `setup`, the service's own for its `url` function), after
a `# setup` line for `setup`.
Every one of these lines is redacted first, `{token}` included, since
these functions run in nukadoko's own process and would otherwise write
to the terminal as they are.
Only what the function's own work prints is taken, the timers it set and
the requests it sent included: a step, another system starting at the same
time, and nukadoko itself print where they always do.
Once the function settles or is abandoned, what its work still prints
goes where it was written, redacted the same way, and never to
`program.log`.

The system's URL, its primary service's, is the base URL of `page`,
`context`, `pageAs`, and `request`, and it is the `baseURL` fixture.
`run.json`'s `environments[].base_url` names it.

Each service's `program.log` holds what every command of that service
printed, stdout and stderr, each line redacted as it is written, with a
`$ <command>` line before each command.
A `build` that ran for an earlier system of the run in the same
directory writes one line that names that system.

`run.json` names every system in `systems`, in the order the run started
them:

```json
"systems": [
  {
    "name": "default",
    "tree": "head",
    "primary": "main",
    "url": "http://localhost:41873",
    "error": null,
    "timings": { "setup_ms": 120, "stop_ms": 37 },
    "services": [
      {
        "name": "main",
        "code": "tree",
        "root": ".",
        "url": "http://localhost:41873",
        "commands": [
          { "phase": "build", "argv": ["npm", "run", "build"] },
          { "phase": "prepare", "argv": ["node", "dist/migrate.js"] },
          { "phase": "serve", "argv": ["node", "dist/server.js"] }
        ],
        "timings": { "build_ms": 2104, "prepare_ms": 412, "serve_ms": 1893 },
        "log": "systems/default/main/program.log",
        "error": null,
        "program_log": { "stamped": 12, "lines": 31, "late": 2, "tagged": 33 },
        "events": { "file": "systems/default/main/events.jsonl", "lines": 140, "owned": 131, "late": 1, "unowned": 9, "unreadable": 0, "undefined_kinds": {} }
      }
    ]
  }
]
```

- `tree` is the tree the program was built from: `head`, the tree the run
  was started in, or under `--base`, `base` or `old` (see "Verdicts").
  A base system whose ref has no program, and was built and started
  from head's, has `program_from_head: true`.
- `primary` names the service the steps reached, and `url` is its URL.
- `error` is why the program did not start, `null` when it did; for a
  system of several services it starts with `service <name>:`.
- `timings` holds a key for each phase of the system as a whole that ran:
  `setup_ms` and `stop_ms`.
- `services` lists each service in the order the program writes them,
  `main` alone for a program of one (see "Services"):
  - `code` is where its code is, `tree`, `checkout`, or `external`, and
    `root` is the directory its commands run in: relative to the tree's
    root for `tree` (`.` for the root), as the program names it for
    `checkout`, and absent for `external`.
  - A `checkout` also has `commit`, the commit its directory had checked
    out when the system started, and `dirty`, whether its repository had
    an uncommitted change then, an untracked file included; both are
    `null` when the directory is in no git repository or has no commit
    yet.
    A dirty checkout fails nothing: the run summary names each checkout
    on a line of its own, with its short commit and `with uncommitted
    changes` when it was dirty.
  - `url` is where it answered, `null` for a service with no URL.
  - `commands` lists what the service ran, placeholders filled and
    redacted.
    A `build` appears in the first system that ran it.
  - `timings` holds a key for each of its phases that ran: `build_ms`,
    `prepare_ms`, `serve_ms`, and `lists_ms`.
  - `log` is relative to the run directory, `null` when the service ran
    no command.
  - `error` is why this service kept the system from starting, `null`
    otherwise.
  - `program_log` is counted when the system stops (see "Trace context
    and the program's log"): `stamped`, the requests the steps sent to
    the service with a `traceparent`; `lines`, the lines that went into
    a step's slice; `late`, the lines that carry a step's trace id and
    arrived after its record was written; and `tagged`, every line of
    the log that carries a trace id of the system, a hook's included.
    It is `null` for a service at a `url`, and absent for a service with
    no URL or a system that did not start.
  - `events` counts the file `{events}` names when the system stops (see
    "Execution events"): every line, the lines that carry a step's
    trace id, those that arrived after their step's record, those that
    carry none, those that did not read, and the lines of each kind the
    format does not define.
    It is `null` for a service at a `url`, and absent for a service that
    does not name `{events}` or a system that did not start.
    Every service that names `{events}` gets a file of its own and is
    counted here: a step's `observed.events`, its claims on execution
    events, and its `path` read every such service's lines under the
    step's trace id.
  - `lists` holds each list the service read, by kind, with how many
    entries it holds or why it was not read (see "Lists").

Each step record names its system in `system_name`, the `name` of a
`systems` entry, or `null` when no system ran.
The compat World a compat step reads and writes is `world`, a different
field.

### Environments

`environments` names the deployment targets and the variants of the
program: a staging server, a preview per pull request, the same app with
a feature turned on.
An entry may hold any field above, plus four that only an environment
holds:

- `policy: "read-only"` refuses a step that declares it mutates.
- `envFiles` follow the config's `envFiles`, and later files win.
- `version` is a probe, `() => string | Promise<string>`, called once per
  run with a 10-second budget; each step record stores what it answered
  as `target_version`.
- `conditions` names the switches of the program this environment runs,
  each `true`, `false`, or a string with no whitespace and no `@`, such as
  `{ banner: true, locale: "ja" }`. The strings `"true"` and `"false"`
  are refused: a string meets `@with:<condition>` whatever it says, so
  `"false"` would read as on, and the boolean is what is meant. A scenario's `@with:` and
  `@without:` tags are read against them, and they decide which runs
  prove a scenario (see "Verdicts"). They set nothing in the program: the
  environment's `env` and env files do that, and `{condition.<name>}`
  (see "Placeholders") hands them a condition's value, so the program and
  the declaration cannot disagree.

The rules for the first three are under "Environments and secrets".
A field an environment writes replaces the top level's, except `env`,
whose keys merge with the environment's winning, so an environment that
changes one variable does not repeat the rest.
`serve` and `url` are one choice: an environment that writes either one
replaces the top level's.
An environment that writes `url` keeps none of the top level's `build`,
`prepare`, or `root`: they are for the code the top level starts, and a
`url` reaches code nukadoko does not start, so a run against a deployed
server builds nothing and needs no clone of its code.
An environment that wants a command there writes its own `build` or
`prepare`.
An environment writes a service's fields under its own `services`, by
name, by the same rules, service by service:
`staging: { services: { shop: { url: "https://shop.staging.acme.example" } } }`
reaches shop at that URL there and leaves the other services as the top
level writes them.
`--env <name>` selects an environment. A run without `--env` runs the
environments the top-level `defaultEnvironments` names, in its order,
when the program writes it; each is an environment of the program, or
`default`, and a name it does not define, a repeated name, or an empty
list is refused when the file is read. Without it, a run without `--env`
runs every environment that declares `conditions`, in the order the
program lists them, and the top level under the name `default` when
none does. `defaultEnvironments` is how a deployment target declares the
switches it runs with and still stays out of every local run.
`--env` may repeat; each environment is a system of its own (see
"Running").

```ruby
Nukadoko.config(
  program: -> {
    {
      serve: { command: "bin/rails server -p {port}", ready: "/up" },
      env: { PORT: "{port}", CHECKOUT_V2: "{condition.checkout_v2}" },
      defaultEnvironments: ["checkout-v1", "checkout-v2"],
      environments: {
        "checkout-v1": { conditions: { checkout_v2: false } },
        "checkout-v2": { conditions: { checkout_v2: true } },
        staging: { url: "https://staging.acme.example", policy: "read-only", conditions: { checkout_v2: true } },
      },
    }
  },
)
```

```ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "npm start", ready: "/health" },
    env: { PORT: "{port}", CHECKOUT_V2: "{condition.checkout_v2}" },
    defaultEnvironments: ["checkout-v1", "checkout-v2"],
    environments: {
      "checkout-v1": { conditions: { checkout_v2: false } },
      "checkout-v2": { conditions: { checkout_v2: true } },
      staging: { url: "https://staging.acme.example", policy: "read-only", conditions: { checkout_v2: true } },
    },
  }),
});
```

Here `nuka run` runs `checkout-v1` and `checkout-v2`, and `nuka run --env
staging` runs the deployment target, which declares the switch it runs
with and is not in `defaultEnvironments`.

### A program nukadoko does not start

`url` names a program that runs somewhere nukadoko does not: a deployed
server, a preview per pull request.
A function receives the system's `{ name, root, dir, signal, tree }`
before anything is reached, so one entry covers every preview (`signal`
is aborted when the function is abandoned, see "Limits"):

```ruby
environments: {
  "pr-1234": { url: ->(system) { "https://#{system.name}.preview.acme.example" } },
},
```

```ts
environments: {
  "pr-1234": { url: ({ name }) => `https://${name}.preview.acme.example` },
},
```

The gem passes the same fields with no `signal`, and stops a function past
its limit where it is.

`tree` is `"base"` for the base system of `nuka run --base`, which runs the
base's code, and `"head"` for every other system.
A function that knows where the base is deployed returns that URL for it,
and one that does not returns nothing (`undefined`, `null`, or `""`): the
base system then starts nothing, and its cells say it has no URL to reach.
A fixed `url` is where head's code runs, so a base system never reaches
it: its cells say the same, and nothing is built.
A function that answers the base with the URL head's system of the same
environment reached does not branch on `tree`, so the base system starts
nothing there either, and its cells say `` the url function returned head's
URL for the base tree; branch on `tree` ``.
These hold for a service whose code is in the tree.
A checkout's code and an external service's are the same for head and
the base, so their fixed `url`, or the URL head reached, serves the
base system too (see "Services").
For head, a function that returns nothing fails the system with
`program-start-failed`.

`url` is an `http:` or `https:` URL with no user and no password.
Anything else written as a string is refused when the file is read, with
`config-invalid`: a request to another scheme never reaches the system,
so no request would carry a `traceparent` and no step would say why,
and `fetch` refuses a URL that holds a password, which every record that
names the system's URL would show.
What a function returns is held to the same rule when the system starts,
and fails the system with `program-start-failed`.
Neither refusal quotes the URL.

Such a system starts nothing, so its `program.log` holds only what its
`url` function, `setup`, and `prepare` commands printed, never the
program's own log: nukadoko cannot read the log of a program it does not
run.
The system's `log` is `null` when none of them printed anything.
Its requests still carry a `traceparent`, and its entry in each step's
`observed.program_log.services` is `null` (see "Trace context and the
program's log").
It has no file of execution events either: `{events}` is refused by
name, and each step's `observed.events` is `null` (see "Execution
events").
`env` still reaches the steps, and `{token}` is still made.
A read-only `policy` belongs on such an environment whenever the server
holds data someone else needs.

### Steps reach

A system that nukadoko starts has the program's own command line at hand,
so a step can seed data with `bin/rails runner` or `bundle exec rake`.
A system that is only a URL does not: nothing of the program is on the
machine the scenarios run on.
A suite written against the first kind does not run against the second,
and the mistake appears one step at a time, in a scenario that passed
yesterday.

`stepsReach` says which kind of system this is.
`"any"`, the default, leaves every helper as it is.
`"url"` says a service URL is the only way in, so the code that runs with
the scenarios reaches the program through `baseURL`, through
`services.<name>.url`, and through nothing else:

```ruby
stepsReach: "url",
environments: {
  scratch: { serve: { command: "bin/rails server -p {port}" }, stepsReach: "any" },
  staging: { url: "https://staging.acme.example" }
}
```

```ts
stepsReach: "url",
environments: {
  scratch: { serve: { command: "bin/rails server -p {port}" }, stepsReach: "any" },
  staging: { url: "https://staging.acme.example" },
},
```

The top level's value holds for every system, and an environment's own
value replaces it, so a project can declare `"url"` once and let the
system a team starts itself keep the command line.

In a system that declares `"url"`, `runCommand` (`Nukadoko.run_command` in
the gem) throws `CommandRefusedError` instead of starting a process,
wherever it is called: in a step, in a project fixture, in a hook, and in
the system's own `setup`.
The refusal names the helper, where it was called, the environment that
declared the rule, and the request to send instead.
Nothing is started, and the step record keeps the command it would have
started with `refused: "steps-reach-url"` and no exit code: a measurement
of a process that never ran would be a lie.
The cell of such an execution is `broke`, whatever the execution came to,
so a step that catches the refusal and goes on proves nothing, and the
run reports `command-refused` once per scenario and environment, naming
every refused place of it.

`nuka check` reaches the same mistake before anything runs.
A step whose body, or whose project fixture's body, calls `runCommand`
while a system the run starts declares `"url"` is a
`steps-reach-command` note: the text says the call is written, never that
a scenario reaches it, so a body that branches on the system is not
reported as broken.
A job that must not ship such a call runs `nuka check --fail-on
steps-reach-command`.

Only the helper that starts a process is refused.
A browser Playwright launches is how a step reaches a URL, and
`measureMcp` wraps a transport the step already built, so neither is.
A step that spawns a process through its language's own library is out of
sight on purpose: nukadoko never saw it, so it can neither refuse it nor
record it, and such a step is already reported as
`observed.unmeasured`.

What the steps can no longer do from the command line, the program does
for them through an interface of its own, reached at its URL: a test API
that creates a tenant, seeds its data, and switches its flags, mounted in
the test and staging builds and nowhere else (see "A test API" in
[web-app.md](web-app.md#a-test-api)).
A system's `setup` is where a run uses it: it runs once, before the first
scenario, and what it returns reaches every step as the `setupResult`
fixture (see "Context API").
One system is then one tenant, so two runs against one shared environment
do not read each other's data:

```ruby
setup: ->(system) {
  answer = Net::HTTP.post(URI("#{system.url}/test/tenants"),
                          JSON.generate({ flags: system.conditions }),
                          "content-type" => "application/json")
  { tenant: JSON.parse(answer.body)["tenant"] }
},
```

```ts
setup: async ({ url, conditions }) => {
  const created = await fetch(`${url}/test/tenants`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ flags: conditions }),
  });
  return { tenant: ((await created.json()) as { tenant: string }).tenant };
},
```

`system.conditions` is what the environment declares under `conditions`
(see "Environments"), so the flags a scenario's `@with:` and `@without:`
tags read are the flags `setup` switched for this system's own tenant.

`setup` may return nothing, as before, and a value it returns must be a
JSON value: it crosses to a `--concurrency` worker and into `run.json` as
JSON.
A value that is not, such as a `Date` or a class instance, fails the
system with `program-start-failed`, naming the path of the part that
cannot cross (`setup returned a value that is not JSON at
.customer.created`).
In the gem a hash with symbol keys is accepted, and `setup_result` reads
it back with string keys, as every value a project hands the engine has.
In the npm package the shape is the project's own to declare, once, so
every step that reads it is checked against the same shape:

<!-- engine: typescript -->
```ts
declare module "nukadoko" {
  interface SetupResult {
    tenant: string;
  }
}
```

What a system ran against is in `run.json` beside the system, as
`systems[].setup_result`, redacted like every other recorded value: the
one fact that says what a failed run was looking at on a shared
environment.

A step that reaches a second service of such a system does it at that
service's URL too.
`services.<name>.url` is a request's base; for a page, `pageAs`'s own
`options` carry it, since Playwright fixes a context's `baseURL` when it
creates the context:

```ruby
def run(page_as:, services:)
  page = page_as.("accountant", { baseURL: services[:billing].url })
  page.goto("/invoices")
  { invoices: page.locator("#invoices li").all_text_contents }
end
```

```ts
async run({ pageAs, services }) {
  const page = await pageAs("accountant", { baseURL: services.billing.url });
  await page.goto("/invoices");
  return { invoices: await page.locator("#invoices li").allTextContents() };
}
```

### Trace context and the program's log

Every HTTP request a step sends to the system carries a W3C `traceparent`
header, so the program's own log can say which step sent it.
The value is `00-<trace id>-<span id>-01`: one trace id for each step,
and a span id for each request.
Every trace id of one system starts with the same eight hexadecimal
characters, made for that system.
A hook gets a trace id of its own, so its lines belong to no step.
A Before, AfterStep, or After hook's requests carry it through every
client below, as a step's do.
BeforeAll and AfterAll run outside every scenario, in no step's or
hook's boundary, so their requests go without a `traceparent`.

- The header goes on requests through `fetch`, `node:http`,
  `node:https`, the `request` fixture, `page.request`, and
  `context.request`, and on a Chromium page's documents, `fetch` calls,
  XMLHttpRequests, and EventSources.
- A process `runCommand` starts gets the step's trace context in its
  environment, as `TRACEPARENT`, the OpenTelemetry convention for
  carrying it through the environment: `00-<the step's trace id>-<a span
  id made for the process>-01`.
  A command-line tool that copies it into the `traceparent` header of
  its requests to the system makes the program's lines for those requests
  the step's (see "Execution events").
  It is set when the run has a system, and only when the env the step
  passes holds no `TRACEPARENT`, or the one nukadoko's own process
  holds: a step that spreads `process.env` into `env` passes that one
  on without choosing it, and a CI runner that is itself traced sets one.
  A `TRACEPARENT` the step set itself is kept.
  The process's entry in `observed.processes` names the value nukadoko
  set, as `traceparent`.
- An MCP call a step sends through a transport `measureMcp` wrapped
  carries the step's trace context in `params._meta.traceparent`, with a
  span id made for the call, and over HTTP to the system the same value as
  its header (see "MCP calls").
- Only a request to the origin of one of the system's services, the
  scheme, host, and port of its URL, gets one, and every service of the
  system but an external one counts: one trace runs through every
  service a step reaches, so a request shop passes on to billing with
  the header is the step's in billing's log too.
  A request to another origin is a third party's, a CDN or a payment
  provider, and a header it did not expect can change what it does,
  which is why an external service gets none either (see "Services").
  For a system at `localhost`, a name below `localhost` at the same port
  is the system's too: such a name resolves to the loopback address
  (RFC 6761), so it reaches the port nukadoko gave the program, and a
  project gives each person in a scenario a host name of their own there
  to keep their cookies apart.
- A request that sets its own `traceparent` keeps it, and so does a
  request context whose `extraHTTPHeaders` set one
  (`config.requestContext`, `config.browserContext`).
  A `node:http` request gets the header at the moment its headers are
  sent (its first `write`, its `end`, or `flushHeaders`), so a
  `traceparent` the step sets after creating the request is the one that
  goes out.
  A `node:http` request whose headers were given as an array is sent as
  the call returns, so it goes without one.
  A step's `stamped` count holds only the requests that went out with
  nukadoko's value.
- A redirect to another origin does not take the header there, with one
  exception.
  `fetch` follows a redirect itself, so nukadoko adds the header to each
  hop as undici sends it, through undici's `undici:request:create`
  diagnostics channel, and only to a hop to the system.
  The step's own arguments go to `fetch` untouched, so a `fetch` given
  a Request, or an `init` that is not a plain object, is stamped the same
  way (see "Records").
  `node:http` and `node:https` do not follow a redirect.
  A Chromium page's redirect to another origin goes without the header,
  since the DevTools session matches only the system's origin.
  The exception is a Playwright request context (the `request` fixture,
  `page.request`, `context.request`): Playwright follows the redirect
  inside its own process and sends the call's headers on, and nothing
  lets nukadoko change a hop.
  The call's http.jsonl line then names both origins,
  `"traceparent_sent_to": ["http://localhost:41873",
  "https://sso.example"]`, so the record shows where the id went; an
  origin between the first hop and the last is not known.
- A line of http.jsonl names the value the request went out with, as
  `traceparent`, whoever set it: nukadoko's starts with the system's eight
  characters, and a step's own is written as it was sent.
  Every line that has `traceparent` also has `traceparent_sent_to`, the
  origins that received it: for `fetch` each hop that carried it, for
  `node:http` and `node:https` the request's own origin, and for a
  Playwright request context the first hop's origin and the response's.
  A redirected request's `url` is where its response came from, never by
  itself where the id went.
  A page's line has both, read off the request once its response
  arrived, so the value is the one the browser sent, nukadoko's or the
  page's own; `traceparent_sent_to` is the origin of its `url`, since
  each hop of a page's redirect is a request and a line of its own.
  A page's line whose header Playwright did not give within 500 ms has
  neither.
- A page's requests are stamped through the Chrome DevTools Protocol, so
  only on Chromium.
  Firefox and WebKit have no such protocol through Playwright, and their
  pages' requests go without the header.
  A popup's first requests go without it as well: the popup is already
  loading when the context announces it.
  A page the step opens with `context.newPage()` is stamped from its
  first request.
  The DevTools session asks to pause a document, a `fetch`, and an
  XMLHttpRequest, and Chromium pauses an EventSource as an
  XMLHttpRequest, so the filter names no EventSource type: Chromium
  141 refuses a filter that names one, and the refusal would leave every
  request of the page without the header.
  When a page's session cannot be opened or its filter is refused, each
  step whose page then sends one of those requests to the system gets
  one `page_request` entry in `observed.unmeasured` that names the
  reason (see "Records").

Playwright has two ways to add a header to a page's requests, and both
were measured and refused.
The measurement used Chromium 149.0.7827.55 and Playwright 1.61.1: a page
that loads an image with `cache-control: max-age=3600`, navigated to
twice, then a page on a second origin that fetches from the system, which
answers simple CORS requests only.
`context.setExtraHTTPHeaders` sent the header to the second origin too,
and turned the cross-origin fetch into a preflight `OPTIONS` request,
which failed, so the page's fetch failed.
`context.route` turned the browser's HTTP cache off, so the second
navigation loaded the image again, and a scenario would measure a page
that differs from the one a person gets.
The DevTools session nukadoko uses instead loaded the image once, sent
the cross-origin fetch with no preflight, kept the page's cookies, and
left a route the step adds itself working.
It costs 2 to 3 ms for each request it stamps, which is why it leaves
images, scripts, and stylesheets alone.

When nukadoko serves the program, each step record gets the lines of
each service's `program.log` that carry the step's trace id.
A line belongs to the step whose trace id it carries, wherever and
whenever it appears in the log.
The trace id a line carries is the first place in it, in either case,
where the system's eight characters begin 32 hexadecimal ones, so a line
belongs to one step at most.
When the line was written or read decides nothing, so a server that logs
the trace id with a span id of its own, as an OpenTelemetry log bridge
does, is read the same as one that logs the whole `traceparent`, and a
line from an earlier step's request never goes to a later step.
Redaction leaves every trace id of the system, and every `traceparent`
value that holds one, as it is, in `program.log`, the slices, http.jsonl,
and the records: nukadoko made those ids at random, so they hold no
secret, and a short secret that happens to occur in one would otherwise
change the id a line carries.
A secret's spelling that overlaps an id is still redacted outside it.
So a line is read for the same trace id as the program printed it.
The lines of each service go to `program-log.<service>.txt` beside the
step record, redacted, `program-log.main.txt` for a program of one, and
`observed.program_log` counts them:

```json
"program_log": {
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "stamped": 3,
  "services": {
    "shop": { "lines": 33, "file": "program-log.shop.txt", "stamped": 3 },
    "billing": { "lines": 4, "file": "program-log.billing.txt", "stamped": 0 },
    "crm": null
  }
}
```

- `trace_id` is the step's trace id: every request the step sent to the
  system carries it.
- `stamped` is how many requests the step sent to the system with a
  `traceparent`, to every service together.
- `services` holds every service with a URL, by name: `null` for a
  service nukadoko does not start, whose log it cannot read, and
  otherwise the service's slice:
  - `lines` is how many lines carried the trace id when the step's
    record was written, 0 when none did.
    A line billing wrote for a request shop passed on carries the same
    trace id, so it is in billing's slice.
  - `file` is `null` when `lines` is 0.
  - `stamped` is how many requests the step sent to this service with a
    `traceparent`.
  - `truncated: true` appears when the service's lines came to more
    than 16 MiB; the file then holds the lines up to that size, and
    `lines` counts them all.

A line can reach the log after the step read its response, since the
program writes it around the time it answers and it comes through a
pipe.
So a step that stamped a request reads the log as it waits, until no
line carrying its own trace id has arrived for 30 ms after the later of
the step's end and the last such line, and no longer than 300 ms in all,
then writes its slice from the lines that carry its trace id so far.
Each service's log is read at once this way, so a system of several
services holds the step no longer than a system of one.
The quiet counts from the step's end, so a request that took longer than
30 ms to answer still leaves time for the line the program wrote as it
answered; each step that stamped a request takes at least those 30 ms.
Only the step's own lines count, so a log that other work keeps busy, a
hook's or another worker's requests or a background job, does not hold
the step for the whole 300 ms.
A step that gave a `runCommand` process its trace context, as above,
waits the same way: the program writes the line of a request whose
client went away once it notices, which can be after the process has
closed.
A step that did neither does not wait.
Under `--concurrency` the parent writes the log, and each worker reads
it for its own steps.

A line that carries a step's trace id and arrives after the step's slice
was written is still that step's: a server that logs a request's last
line after it streamed the body, or work the request left running.
The step's record is final and is not rewritten, the same rule as a
request that starts after its step ended (see "Records").
When the system stops, after the program has, one pass over each
service's whole `program.log` finds those lines and writes them to
`program-log-late.<service>.txt` beside the step record, redacted.
The step in `run.json` carries `program_log_late`, by service:
`"program_log_late": { "billing": { "lines", "file" } }`, with
`"truncated": true` past 16 MiB, and the run summary names the lines
once, on the step's `after-record` entry under "What this run does not
show" (see "Records").
`nuka do` writes the same file and names it in a `program-log-late`
note on stderr.

The system's stop also decides the system's `unrecorded-log` entry in
`run.json`'s `limits` and under the run summary's "What this run does
not show", from the whole log.
A log in which no line carries a trace id of the system does not tag its
lines, and the entry says so once, so a reader knows why each slice is
empty:

```text
- **The program's log** (`unrecorded-log`, 1): what of it no step's record holds
  - system default: carries no trace ids, so each step's slice of it is empty
```

A line that arrived after its step ended is named on that step's own
entry, so the system adds no count of its own while some lines came in
time.
nukadoko does not know why a line came late, so it names no cause for
it.
When none of the steps' lines arrived in time, the system gets an entry
that counts them and names one possible cause, since output buffered on
a pipe looks like that: Ruby and Python buffer standard output when it
is not a terminal, and write it in blocks, or when the program stops.

```text
  - system default: 6 lines carrying a step's trace id arrived after that step ended (`program-log-late.main.txt`), and none in time, which is what a program that buffers its output on a pipe looks like; fix: if that is the cause, set `STDOUT.sync = true` in Ruby, or `PYTHONUNBUFFERED=1` for Python
```

A system of the base or the old tree counts its late lines on its own
entry too, since only head's steps get entries of their own.
In a system of several services, each entry names the service too, as
`system default, service billing:`, since each service's log is read on
its own.

A service at a `url` has no log nukadoko can read.
Its entry in each step's `observed.program_log.services` is `null`, its
`program_log` in `run.json` is `null`, and the entry says:

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

Its requests still carry a `traceparent`, so the server's own log or
tracing finds a step's requests by the ids on its http.jsonl lines.
A run with no system URL stamps nothing, and `observed.program_log` is
absent.

A program tags its lines by reading the header of the request each line
is about.
Rails writes the test environment's log to a file, so the program
sends it to standard output, where nukadoko reads it, and tags each line
with the request's `traceparent`:

<!-- engine: neither -->
```ruby
# config/environments/test.rb
config.logger = ActiveSupport::TaggedLogging.logger($stdout) if ENV["RAILS_LOG_TO_STDOUT"].present?
config.log_tags = [ ->(request) { request.headers["traceparent"] } ]
```

The program's `env` sets `RAILS_LOG_TO_STDOUT: "1"` (below).
A request with no `traceparent`, such as nukadoko's `ready` check or
one from `bin/rails test`, gets no tag, since Rails leaves out a blank
tag.
A Node server does the same with each line it writes for a request:

```js
const log = (req, text) => console.log(`[${req.headers.traceparent ?? "-"}] ${text}`);
```

A server that OpenTelemetry instruments reads `traceparent` already; any
form works as long as the id is in the line's text.

Measured on a Rails application whose acceptance suite has 16 scenarios
and writes 188 step records, all through Chromium pages on names below
`localhost`: 582 requests carried a `traceparent`, 146 steps sent at
least one, and each of those steps' slices held every line of each of its
requests, a `Completed` line for every `Started` line, 8,223 lines in
all.
Waiting for late lines took 1.7 s over the run: none in 64 steps, 10 ms
at the median, and 50 ms at most.
Run in turn, back to back, the run took 77.5 and 79.3 s, against 73.6
and 74.4 s for the same suite with no request stamped and the Rails log
written to its file.

What this does not reach, in one list:

- A service worker's requests go without a `traceparent`: nukadoko
  stamps a page's own requests, and a service worker sends its requests
  apart from any page.
- A Firefox or WebKit page's requests go without one, and so do a
  Chromium popup's first requests (above).
- A Chromium page whose DevTools session failed sends its requests
  without one; the step names it in `observed.unmeasured` (above).
- A BeforeAll or AfterAll hook's requests go without one: those hooks run
  in no boundary.
  So do the `fetch`, `node:http`, and `node:https` requests a fixture's
  setup or teardown sends, which run outside the step's body (see
  "Records").
- With `port: "auto"`, nukadoko closes the free port it found before the
  program starts, and it does not prove that the server answering
  `ready` there is the one it started: a process that took the port in
  between would answer for it.
  A fixed `port` is checked before the program starts (see "serve").

### Execution events

A program nukadoko serves can report what it did inside each request,
each database statement, transaction, job, outgoing call, flag, and
error, as one line per operation in the line format of
[docs/execution-events.md](execution-events.md).
Each step record then holds the lines its own requests caused, from
every process of the program, a job worker's included, and says which of
its work has not reported its end.
A Then can claim a count of them, on the lines the program wrote and
never on a value step code returned (see "A claim on a count of
events").

The program names the file with `{events}`.
The examples use `EXECUTION_EVENTS`, the variable the same writer reads
in production; the program chooses the name:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby server.rb", ready: "/up" },
      env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node server.js", ready: "/up" },
    env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
  }),
});
```

- `{events}` is the absolute path of an empty file, `events.jsonl`, that
  nukadoko makes when the system starts, before its first `prepare`
  command runs.
  The file is in a directory of its own in the machine's temporary
  directory, made with mode 0700, and the file with mode 0600, never in
  the run directory: the program writes it directly, secrets included,
  and a run directory is what CI uploads.
  Only redacted copies of its lines reach the run directory.
  The directory is removed when the system stops, and when nukadoko exits
  before that.
- Each service that names `{events}` gets a file of its own, so two
  services never append to one file and each line's service is where it
  was read, not something a line has to say (see "Services").
  A service that does not name it gets none, whatever the others name.
- nukadoko sets no variable the program does not name.
  A system where no service names `{events}` gets no file, and
  its step records have no `observed.events`.
- A system nukadoko does not serve has no such file: `{events}` in a system
  at a `url`, in a system with neither `serve` nor `url`, or in a `build`
  command is refused by name before anything runs (see "Placeholders").
- The steps get the rest of `env` (see "env"), without any variable
  whose value names `{events}`, and so does every process a step
  starts, since it inherits the step's environment.
  A line a step's own code appended would read as one the program
  wrote, and a claim would take a value the step chose for one the
  program reported.
- Under `--concurrency` the parent makes each service's file, and every
  worker reads them for its own steps.

A line belongs to the step whose trace id its `trace` field holds, read
as the format defines it: a `traceparent` or a bare trace id that starts
with the system's eight characters.
The program log's rule, the first such id anywhere in the line's text,
is not used here, since a value inside an event can hold an id too.
A line that does not read as one line of the format belongs to no step,
so no step's events take data from it.
When its text carries a step's trace id by the program log's rule, that
step counts it in `unreadable`: the line may have been any of its lines.
A line two writes spliced together is the usual one.

A step reads every service's file the way it reads the program's log
(see "Trace context and the program's log"): forward, as it waits, until
no line of its own has arrived in any of them for 30 ms after the later
of the step's end and its last such line, and no longer than 300 ms in
all.
The files are read together, since a request to one service can make
another service write, and reading one alone would stop waiting while
the other's lines were still on their way.
A service's lines go to `events.<service>.jsonl` beside the step record.
Each line there is the line as it parsed, redacted with the step's
secrets, trace ids kept whole, and written again as JSON, so a redacted
value is still JSON and the file shows exactly what was read.
`observed.events` counts them, once for the step and once per service:

```json
"events": {
  "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
  "stamped": 1,
  "services": {
    "shop": {
      "lines": 5,
      "file": "events.shop.jsonl",
      "kinds": { "db": 2, "job": 2, "request": 1 },
      "stamped": 1,
      "stamped_spans": ["00f067aa0ba902b7"],
      "unreadable": 0,
      "unowned": 0,
      "process_requests": 0
    },
    "billing": {
      "lines": 1,
      "file": "events.billing.jsonl",
      "kinds": { "request": 1 },
      "stamped": 0,
      "stamped_spans": [],
      "unreadable": 0,
      "unowned": 0,
      "process_requests": 0
    }
  },
  "process_spans": [],
  "whole": true,
  "open": []
}
```

- `trace_id` and `stamped` are the ones `observed.program_log` holds:
  one trace id for the step, and every request it sent to any service of
  the system with a `traceparent`.
- `services` holds one entry per service whose file nukadoko reads, in
  the order the program writes its services, and `null` for a service
  the steps reached whose events are not read (a service at a `url`, or
  one that names no `{events}`).
  A program of one service has the one entry, `main`.
- `stamped` on a service is the requests the step sent to that service,
  and `stamped_spans` their span ids, in the order sent, at most 1000
  over every service, so a later reading of the record can match each
  request to its `request` line.
- `lines` is how many readable lines of that service's file carried the
  trace id when the step's record was written.
- `file` is `null` when `lines` is 0.
- `kinds` counts those lines by `kind`.
  A writer's own `x_` kind, a kind the format does not define, and a
  later version's line are each counted under the kind the line names.
- `unreadable` is how many lines of that service's file whose text
  carries the trace id did not read.
- `unowned` is how many readable lines the step's read of that service
  passed whose trace is no step's: a request nukadoko did not stamp,
  such as the `ready` check or a BeforeAll hook's, or a trace the
  program made itself.
- `process_spans` are the span ids of the `TRACEPARENT` values the
  step's `runCommand` processes got (see "Trace context and the
  program's log"), at most 1000, and each service's `process_requests`
  counts its `request` lines that carry one of them: the requests a
  process sent to that service with the value it got.
  They are the step's lines.
  `whole` matches none of them to a request, since a process may send
  any number of requests or none: what bounds them is the end of the
  process (`processes-unbounded`, below).
- `mcp_spans` are the span ids of the MCP calls the step sent with
  nukadoko's `traceparent` in `params._meta` (see "MCP calls"), at most
  1000, absent when there are none.
  A call over HTTP to the system went out in a stamped request with the
  same span id, so its span is in `stamped_spans` too, and its
  `request` line closes it.
  A call that went another way has no line that closes it
  (`mcp-unbounded`, below).
- `whole` and `open` are one answer for the step, over every service's
  lines: the trace is one, and only the files are several.
  A line a service wrote for a request another service passed on carries
  the same trace id, so it counts here like any other.
- `whole` is `true` when the step stamped at least one request, ran
  a `runCommand` process, or sent an MCP call, every MCP call it sent
  went out in a stamped request, every process it ran closed with no process
  of its group left (`"group": "ended"`, see "Records"), nukadoko reads
  the events of every service the step sent a request to, every request
  it stamped has its `request` line in that service's file, matched by
  the span id the step sent (a line with a bare trace id counts for one
  request of the service that wrote it), every job enqueued in the trace
  has at least as many `perform` lines as `enqueue` lines in the file of
  the service that enqueued it, no line of the trace was unreadable, each
  service's lines fit its file, and no file was replaced.
- `open` names each reason `whole` is `false`, one gap word each, in
  this order, and a gap about one service carries its `service`.
  Two services with the same gap give two entries, ordered by service
  name:
  - `no-requests`: the step sent the system no request with a
    `traceparent`, ran no `runCommand` process, and sent no MCP call,
    so it caused no work a line could report the end of, and no line can say that it
    caused none (a Then that only reads the page is the usual one);
  - `processes-unbounded`: a `runCommand` process the step ran may
    still send the system requests: it still ran when the step's record
    was built, it left a process of its group running
    (`"group": "running"`), or it ran on Windows, where nukadoko sees
    no process group.
    A program may send the system any number of requests or none, so no
    count says that all of them reported, whether or not the step also
    stamped requests of its own;
  - `mcp-unbounded`, with `calls`: that many of the step's MCP calls
    reached their server by a way no line reports the end of: over
    stdio, or over HTTP to another origin than the system's.
    The server may still work for such a call, and may send the system
    any number of requests for it;
  - `service-unrecorded`, with `service`: the step sent that service a
    request and nukadoko reads none of its execution events, since it
    names no `{events}` or runs at a `url`.
    No line says where its work ended;
  - `no-lines`, with `service`: the step stamped requests to that
    service, and no line of its file carries the trace id: no writer, a
    wrong variable, or lines that came late;
  - `request-unreported`, with `service` and `requests`: that many of
    the requests the step stamped to that service have no `request`
    line;
  - `jobs-pending`, with `service` and `job_ids`: the jobs that service
    enqueued in the trace with fewer `perform` lines than `enqueue`
    lines.
    Enqueue and perform are matched per service and `job_id`, so a job
    one service enqueues and another performs stays pending: a `job_id`
    is the program's own, and two services may each have one;
  - `unreadable`, with `service` and `lines`: the count that service's
    `unreadable` holds;
  - `truncated`, with `service`: the step's lines of that service came
    to more than 16 MiB, and its file holds the first of them;
  - `file-replaced`, with `service`: that service's file was replaced or
    made shorter while the system ran, and nothing after that was read.

`whole: false` never says that nothing more happened: the program's work
may still be going on, or a line may be lost, and `open` says which.
A step that sent nothing to the system, ran no `runCommand` process,
and sent no MCP call is never whole, since no line can say that it caused no work.
A step that ran one is whole once each process it ran has closed and no
process of its group is left: nothing it started can send another
request, and the step's slice has waited for the lines of the requests
it sent as it waits for a stamped request's (see "Trace context and the
program's log").
A process that leaves its group, as a daemon does with `setsid`, is not
seen.
A line its later work writes in the step's trace reaches the step's
`events-late.<service>.jsonl`, and a claim that counted the step's lines
before it arrived is found when the system stops (`after_system_stop`,
below).

A line of a step that arrives after its record was written is still
that step's: a request line the program writes after a streamed body,
or a job that performs later.
The record is not rewritten.
When the system stops, after the program has, one pass over each
service's whole file writes those lines to `events-late.<service>.jsonl`
beside the step record, redacted the same way.
The step in `run.json` carries `"events_late"`, one entry per service
whose late lines it has, each `{ "lines", "file" }` with
`"truncated": true` past 16 MiB, the run summary names the lines on
the step's `after-record` entry under "What this run does not show", and `nuka do` names each file
in an `events-late` note on stderr and in its record's `events_late`,
which it writes after the system stops.

The same pass writes each service's copy of its file,
`systems/<environment>/<service>/events.jsonl`, beside that service's
`program.log`, every line redacted the same way, a
line that did not read kept as its redacted text, and counts the file
into that service's entry in `run.json`:

```json
"events": { "file": "systems/default/main/events.jsonl", "lines": 18, "owned": 15, "late": 1, "unowned": 1, "unreadable": 2, "undefined_kinds": {} }
```

- `lines` is every line of the file; `owned`, the readable lines that
  carry a trace id of the system; `late`, those that arrived after their
  step's record; `unowned`, the readable lines that carry none;
  `unreadable`, the lines that did not read; and `undefined_kinds`, the
  lines of each kind the format does not define, by kind.
- `file` is `null` when the copy could not be written.

A service gets an `unrecorded-events` entry in `run.json`'s `limits` and
under the run summary's "What this run does not show" when its program
wrote no line at all, or when its file holds lines no step record holds.
There is one entry per service, and a system of more than one service
names the service on each.
A late line is named on its step's own entry, and on the service's only
for a system of the base or the old tree:

```text
- **The program's execution events** (`unrecorded-events`, 1): what of them no step's record holds
  - system default, service shop: 2 lines are not one readable line of the format; the whole file is in `systems/default/shop/events.jsonl`
```

```text
  - system default: the program wrote no line to the file `{events}` names, so no step's record has an event
```

A system at a `url` has no file nukadoko can read.
Each step's `observed.events` is `null`, each service's `events` in
`run.json` is `null`, and the entry says:

```text
  - system staging: not read, since the program runs at https://staging.acme.example, which nukadoko did not start
```

The same pass folds each step's path: what the lines of its trace say
the program did, counted by what each line did and no finer.
A line that arrived after the step's record counts as one in the
record does.
The step in `run.json` carries it as `path`, beside `events_late`.
The path of the request in the format's example
([docs/execution-events.md](execution-events.md), "Example") is:

```json
"path": {
  "requests": [{ "service": "main", "method": "POST", "route": "/rooms/:room_id/scores", "status": 303 }],
  "entries": [
    { "kind": "db", "service": "main", "table": "rankings", "op": "update", "count": 1 },
    { "kind": "db", "service": "main", "table": "scores", "op": "insert", "count": 1 },
    { "kind": "job", "service": "main", "name": "ScoreRecalcJob", "phase": "enqueue", "count": 1 },
    { "kind": "job", "service": "main", "name": "ScoreRecalcJob", "phase": "perform", "count": 1 },
    { "kind": "flag", "service": "main", "name": "score_input_slider", "side": "off", "count": 1, "gates": ["boolean"] }
  ],
  "maybe": 0,
  "open": []
}
```

- `requests` holds the `service` whose file reported it, and the
  `method`, `route`, and `status` of each
  `request` line, in the order the step sent the request (its span's
  place in `stamped_spans`), then the lines with a bare trace id and the
  requests of the step's `runCommand` processes, as they arrived.
- `entries` counts every other line by the service whose file held it
  and the fields its kind keeps, in
  this order of kinds: `error` by `class` and `handled`, `db` by
  `table` and `op`, `http` by `method`, `origin`, `path`, and
  `status`, `job` by `name` and `phase`, and `flag` by `name` and
  `side`, with `gates`, each `gate` its lines named, as the cells of
  `flags` name them.
  Within a kind, the entries are in the order of their values, the
  service first.
  So a write to one service's database is a different entry from a write
  to another's, and a request a service passed on counts where it was
  served.
  A record written before a system could run several services has
  entries with no `service`, and a key with no `service` is never the
  same key as one that has it.
- A path leaves out a database read, a `tx` line, row ids, and
  `actor`.
  Reads stay out for now: a count of queries moves with every cache, so
  it would differ between two runs of one criterion when nothing else
  did.
  A path does not read commit state either, so a write that rolled back
  counts as written.
- A path keeps a write to a table that the tables list of the service
  that wrote it marks as holding bookkeeping or infrastructure, and its
  `db` entry says so in
  `holds`: `{ "kind": "db", "service": "main", "table": "events", "op": "insert", "count": 1, "holds": "bookkeeping" }`.
  No sentence is about such a write, but another reader of that table
  may be (see "What a table holds").
  Each service's list marks its own lines alone, so two services with a
  table of one name may hold different things in it.
- `maybe` counts the lines of the trace that may be any line: one that
  did not read and whose text carries the trace id, one of a kind the
  format does not define, and one of a later version.
  A writer's own `x_` kind is not counted.
- `open` names the trace's gaps by the rules of `observed.events.open`,
  over every line each service's file held when the system stopped, so a
  job that performed after the step's record leaves it open no longer.
- A step has no `path` when no service of its system has an events file,
  and when it did not run.

The flag entries of the head steps' paths make `run.json`'s `flags`,
one row per service, flag, and side, so a reader deciding whether to
turn a flag on for everyone finds which criteria ran on each side and
what their rows came to:

```json
"flags": [
  {
    "service": "main",
    "name": "quick_reorder",
    "side": "on",
    "criteria": [
      {
        "feature": "features/orders.feature",
        "line": 7,
        "name": "a customer the switch was turned on for sees the reorder button",
        "verdict": "held",
        "cells": [
          { "environment": "reorder-off", "role": "required", "outcome": "pass", "gates": ["actor"] },
          { "environment": "reorder-on", "role": "required", "outcome": "pass", "gates": ["boolean"] }
        ]
      }
    ],
    "counts": { "held": 1, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  }
]
```

- The side is the one each line names, never an environment's
  `conditions`: a condition is a declaration, and a scenario can turn a
  flag on for one actor in a system declared off.
  An execution whose steps evaluated both sides puts its criterion in
  both rows, as the one above does.
- There is one row per `service`, `name`, and `side` that a head step's
  lines name, by service, then name, then side.
  Two services that evaluate a flag of one name are two rows: each
  program has its own switch, and a reader turning one on is reading
  about one service.
  `service` is the service whose file held the lines, and it is absent
  on a row read from a record written before a system could run several
  services.
  `flags` is absent when the lines name none, so a run of a program that
  reports no flag reads as it did before.
- When a head system reads the program's flags list (see "Lists"), every
  side it declares has a row too, under the primary service, whose list
  it is, and a side no criterion evaluated has
  one with no `criteria`, so a reader finds the sides no step reached
  beside the ones that were.
  Each row then has `listed_in`, each environment whose list declares
  that side, in the run's order; it is empty for a side the lines named
  and no list declares.
  With no flags list read, no row has `listed_in`, and the rows are what
  the lines named.
- `only_side_evaluated: true` marks the row of a flag's one side when
  the criteria evaluated no other side of it: a reader about to turn the
  flag on learns that the other side was never run, whether or not a list
  declares it.
- `criteria` holds each criterion whose head executions evaluated the
  flag on that side, in the table's row order, with its row's `verdict`
  and the cells those executions belong to, in the table's column order:
  each cell's `environment`, `role`, `outcome`, and `line` as the table
  has them, and `gates`, each `gate` the cell's lines named, the format's
  words first and `null` for a line that named none.
  Gates are listed in the cell, not split into rows, so one flag and side
  stays one row.
- `counts` counts the criteria by `verdict`, and every criterion once.
  A criterion counts under its verdict only when one of its cells on the
  side is `required`.
  One seen on the side only in controls counts under `controls`, since
  its verdict is what its required cells on another side came to.
  The control's cell is listed with its outcome, which reads as the
  table reads it: a control that broke is never proof.
  The verdict is the row's, over all its cells, so a criterion whose
  required cell failed on the other side reads `failed` on this one too.
- A row is evidence, not a verdict on the flag: nukadoko does not say
  whether a flag may be turned on.
  `name` and `side` are the line's own words, so a reader joins a row with
  what the program records about the same flag where it runs by those two
  values.
- A system at a `url` gives no row, since nukadoko reads none of its
  lines.
  Nor does a line a hook's request caused, which carries no step's trace
  id, nor an execution of the base or the old system under `--base`, whose
  cells the table already reads, nor a removed criterion, which has no
  execution.

The run summary gives each row one line under "Flags", and names the
service only where the rows name more than one, so a program of one
service, and a run where one service alone reported a flag, read as they
did before:

```text
- `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

```text
- service `shop` `quick_reorder` `on`, 5 criteria: 3 held, 1 proven, 1 failed; gates `boolean`, `actor`
```

The run compares the steps' paths of two sides of each criterion, so a
person about to turn a change on for everyone reads what the program did
differently on the other side.
Under `nuka run --base`, each environment's base system and its head
system are a pair, for the rows the base system ran there: where a
service of both programs names `{events}`, every row whose head cell
there is required and ran (see "Verdicts").
A pair's keys carry the service, so a service that writes events on one
side only shows every key of its own as a difference, and a service
renamed between the sides reads as one gone and one new.
And when two environments of a run declare `conditions` that differ in
exactly one condition, the two are a pair.
`run.json`'s `paths` holds one entry per pair, the base pairs first:

```json
"paths": [
  {
    "between": { "kind": "base" },
    "a": { "system": "base", "environment": "reorder-on" },
    "b": { "system": "head", "environment": "reorder-on" },
    "unread": null,
    "counts": { "changed": 2, "open": 0, "same_so_far": 0, "marked_only": 0, "same": 0, "not_compared": 0 },
    "criteria": [
      {
        "feature": "features/orders.feature", "line": 3, "name": "a room page reads the room", "result": "changed", "explained_by": null,
        "a": { "scenario_record_id": "scn-20261029-225441-w8hc", "outcome": "pass" },
        "b": { "scenario_record_id": "scn-20261029-225435-t3mv", "outcome": "pass" },
        "steps": [
          { "line": 4, "text": "the client gets \"/rooms/7\"", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [{ "kind": "error", "class": "CacheMiss", "handled": true, "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } }] }
        ]
      },
      {
        "feature": "features/orders.feature", "line": 6, "name": "a score is placed", "result": "changed", "explained_by": "criterion_change",
        "a": { "scenario_record_id": "scn-20261029-225440-n2kq", "outcome": "pass" },
        "b": { "scenario_record_id": "scn-20261029-225436-c7rd", "outcome": "pass" },
        "steps": [
          { "line": 7, "text": "the client posts to \"/scores\"", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [{ "kind": "db", "table": "audit_log", "op": "insert", "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } }] }
        ]
      }
    ],
    "not_compared": []
  },
  {
    "between": { "kind": "condition", "name": "quick_reorder", "a": false, "b": true },
    "a": { "system": "head", "environment": "reorder-off" },
    "b": { "system": "head", "environment": "reorder-on" },
    "unread": null,
    "counts": { "changed": 1, "open": 0, "same_so_far": 1, "marked_only": 1, "same": 4, "not_compared": 0 },
    "criteria": [
      {
        "feature": "features/orders.feature", "line": 18, "name": "a reorder goes through", "result": "changed",
        "a": { "scenario_record_id": "scn-20261029-211959-i4q4", "outcome": "broke", "line": 19 },
        "b": { "scenario_record_id": "scn-20261029-212001-me8v", "outcome": "pass" },
        "steps": [
          { "line": 19, "text": "customer \"kim\" reorders order 7", "ran": "both", "gaps": { "a": [], "b": [] }, "open": [],
            "changed": [
              { "kind": "request", "method": "POST", "route": "/reorders", "status": 201, "a": { "at_least": 0, "at_most": 0 }, "b": { "at_least": 1, "at_most": 1 } },
              { "kind": "request", "method": "POST", "route": "/reorders", "status": 403, "a": { "at_least": 1, "at_most": 1 }, "b": { "at_least": 0, "at_most": 0 } }
            ] },
          { "line": 20, "text": "the client posts to \"/scores\"", "ran": "b" }
        ]
      }
    ],
    "not_compared": []
  }
]
```

- `between` names what the two sides differ in.
  `{ "kind": "base" }`: side `a` is an environment's base system, and
  side `b` its head system.
  A base pair compares each row whose head cell in its environment is
  required and ran, since the base system runs no other.
  `{ "kind": "condition" }` names the one condition, with its value on
  each side.
  Side `a` is the environment where it is `false` or not declared
  (`null`) while the other's is `true`, and otherwise the earlier one in
  `environments`.
- Both sides run head's pickle from one feature file, since the base
  system's tree holds head's features directory, so steps align by their
  line.
  The old system runs the ref's feature file, so it is never a side.
  A side is read from its cell's first execution, since `--repeat` and
  proof runs add more: a criterion's `a` and `b` name that execution,
  with its cell's `outcome` and `line`, or, for a row the base ran for
  paths alone, with its `for_paths`.
- A count on a side is a range: `[n, n + maybe]` for a step whose path
  has no gap, and `[n, unbounded]` under any gap.
  Two facts of the format narrow that.
  Under `jobs-pending` alone every request line is in, since a request's
  line is written after its own work, so a request count stays bounded.
  A step that sent the system nothing and has no line has an exact empty
  path.
  A flag counts as seen or not.
- Two counts are the same when both are exact and equal, `changed` when
  their ranges cannot meet, and `open` otherwise.
  So a count a side's missing lines could still reach never reads as a
  change, and one no missing line can reach still does.
  `gaps` names each side's gaps for the step.
  A difference on a table either side's entry marks has that entry's
  `holds`.
- A criterion's `result` reads every difference but those with
  `holds`: it is `changed` when a step has a changed entry or ran on
  one side only, `open` when every difference is open, `marked_only`
  when its only differences have `holds`, and `same` otherwise.
  So a criterion is not sent to a reader first for what no sentence is
  about, and one whose bookkeeping differs is never `same`.
  An open criterion is `same_so_far` instead when each open count has
  one range on both sides and each of its steps has the same gap words
  on both: nothing the run saw differs, though a side's missing lines
  could still make it differ.
  `counts` counts each `result` apart.
  A step with `ran: "a"` or `"b"` ran on that side alone, since the
  other side's execution stopped before it; what it did is that step's
  own `path`.
  `steps` holds only the steps with a difference, and a `same`
  criterion has none.
- Against the base, a `changed` criterion has `explained_by`, what
  accounts for its difference.
  `intent`: a row of the change's intent declares each of its
  differences, and each such difference names the row in `intent` (see
  "The change's intent").
  `criterion_change`: the criterion is `new` or `changed`, so a person
  approves new sentences for it with the change, and those sentences are
  what the change means it to do.
  `null`: it is `unchanged`, and no intent row declares what it did
  differently, so nothing the change declares asked for it.
  That is either a change the author meant without a sentence that says
  so, or a regression, and a refactor, whose criteria all stay
  `unchanged`, must have none.
  Only a `changed` criterion has the field: an `open` one could still
  read the same, and a `marked_only` one differs only where no sentence
  is about.
  A pair of environments has no such field, since no sentence changed
  between its sides.
- A flag's side is what a pair of environments switches, not a change,
  so no `flag` entry is compared there: the summary's heading names the
  condition.
  Against the base, a flag's side is what the program did, so a flag
  whose side changed is a difference like any other.
- `not_compared` names each criterion that was not, with why, such as
  `did not run in reorder-off`, or `did not run at the base` for a row
  the base system did not run.
- `unread` says why no criterion of the pair was compared, such as a
  side's system at a `url`, whose events nukadoko does not read, or, for
  a base pair, `the base's program names no {events}, so the base
  system wrote no execution events`, the usual reason when the change
  under review is the one that adds `{events}`.
  A base system that did not start in an environment, since no row ran
  there, makes each criterion of the pair `did not run at the base`.
  A pair whose two systems read no events gives no entry, and `paths` is
  absent when no pair was compared.
- The comparison is evidence, not a verdict: no finding gates on it,
  until the change declares its intent (below).
  It reads `run.json`'s own fields, so it can be made again from a
  `run.json` alone.

The run summary gives each pair of environments a heading under
"Changed paths", after "Removed criteria", and the base pairs one
heading together, `base → head`.
Each heading has a count line, which counts a criterion once, as what it
came to where it says the most, and lists each criterion whose path
changed or is open, at most 20 per heading.
Under `base → head`, a criterion with the same lines in several
environments is listed once, naming them, and a flag whose side changed
reads as one difference, such as ``flags `quick_reorder` `off` → `on` ``.
Under `base → head` too, a second line counts the `unchanged` criteria
compared, each once, as what it came to where it says the most.
When each is `same`, the line says so, `Each of the 2 unchanged
criteria compared did the same at the base and at head.`, the sentence a
refactor's reader looks for.
The listed criteria fall in four groups, each under a line of its own,
in this order: the `unchanged` criteria that changed (`explained_by:
null`), then those whose differences the intent declares, then the
`new` or `changed` ones that changed, and then those that may differ
(`open` and the same so far).
A difference an intent row declares ends with the row, `(intent row 1)`.
So what nothing in the feature files accounts for is read first, and
what a person approves new sentences for is read apart from it.
A criterion is ranked by the highest kind among its changed entries and
what its one-side steps did, in the order errors, writes, outgoing
calls, jobs, requests, flags, a writer's own kinds, and then by the
table's order.
A criterion the same so far comes last, in one line that names the gap
words both sides share, so a reader is not sent to it first.
A difference with `holds` is never among a criterion's lines and never
ranks it.
After the list, each criterion with such differences is listed once more
under its own line, in the table's order, at most 20 per heading, each
difference with what its table holds, and a criterion whose only
differences are there counts as `different only in bookkeeping or
infrastructure writes`:

```text
### base → head

2 criteria compared: 2 changed.
Of the 1 unchanged criterion compared, 1 changed.

Unchanged criteria that did something else at head, which nothing in the feature files asks for:

- `features/orders.feature:3` a room page reads the room, in `reorder-off`, `reorder-on`
  - line 4 `the client gets "/rooms/7"`: errors `CacheMiss` handled 0 → 1

New or changed criteria, whose new sentences account for what they do differently:

- `features/orders.feature:6` a score is placed, in `reorder-off`, `reorder-on`
  - line 7 `the client posts to "/scores"`: writes `audit_log` insert 0 → 1

### `reorder-off` → `reorder-on` (`quick_reorder` false → true)

7 criteria compared: 1 changed, 1 the same so far, 1 different only in bookkeeping or infrastructure writes, 4 the same.

- `features/orders.feature:18` a reorder goes through
  - line 19 `customer "kim" reorders order 7`: requests `POST /reorders` 403 → 201
  - line 20 ran only in `reorder-on`, since `reorder-off` stopped at line 19 (`broke@19`): 2 writes, 2 jobs, 1 request
- `features/orders.feature:10` a parked score is placed: the same so far, with `jobs-pending` on both sides

Bookkeeping and infrastructure writes that differ, which no sentence is about, though another reader of those tables may be:

- `features/orders.feature:3` a room page reads the room
  - line 4 `the client gets "/rooms/7"`: writes `events` insert 1 → 2 (bookkeeping)
```

What this does not reach, in one list:

- A line a step's own code writes to the file reads as the program's.
  Nothing a step is handed names the file, but it is in the machine's
  temporary directory, and a step that finds it there is not told
  apart.
- A request a page sends after the step that loaded it returned carries
  the next step's trace id, so its lines are the next step's.
- A system at a `url`, and a program that writes its lines somewhere
  other than the file `{events}` names.
- A line a process of the program writes after the system stopped, such
  as a worker that outlives the stop, is in no file: the stop's pass has
  read the file, and the file is removed.
- A job one service enqueues and another performs stays pending, since
  enqueue and perform are matched per service: a `job_id` is the
  program's own, and two services may each have one.
- The summary's "Changed paths" lines name an entry in the program's own
  words, without its service, so two services that write a table of one
  name read alike there; `run.json`'s key names the service.
- The change's intent narrows a line by the fields a path keeps, not by
  its service, so a row about a write to one service's table counts a
  write to another service's table of that name too.
- A path counts what each line did and no finer: not a read, a row's
  ids, an actor, whether a write persisted, where a write ran (in the
  request or in a job), or the order of requests beyond their counts.
  A writer's own kind (`x_decision`) is counted by its kind alone,
  unless the change's intent names its fields.
  An outgoing call's `origin` on a loopback host is kept without its
  port, which a test run picks as it runs.
  A comparison of paths reads a side from its cell's first execution,
  even when the executions of a side under `--repeat` disagree.
- Against the base, a base whose program names no `{events}` and
  ran no row in an environment leaves no record that says so, so its
  criteria there read as not run at the base.

#### The change's intent

A difference on an unchanged criterion is a change the author meant
without a sentence that says so, or a regression, and the comparison
alone cannot tell which.
So a change can declare, before the work it judges, what it means to do
differently, in `INTENT.md` at the repository's top: one Markdown table
of target × observation × before → after, each cell in the words of
the execution events format.
[docs/intent.md](intent.md) is the format, written so a tool other than
nukadoko, such as an application's own comparison of every contract's
decision, reads the same file against the lines it makes.

```markdown
| Target | Observation | Before | After |
| --- | --- | --- | --- |
| x_result.reason=plan:team x_result.seats>=10 | x_decision x_result.features | ["projects","sso"] | ["projects","sso","audit_log"] |
| @overage | http method=POST path=/usage_records | 0 | 1 |
| | x_decision x_result | | |
```

`nuka run --base <ref>` reads the file as head's working tree holds
it, when its text differs from the ref's: a file the base already holds
unchanged is an earlier change's intent.
`run.json`'s `intent` then says what each row came to:

```json
"intent": {
  "file": "INTENT.md",
  "declared_in": { "commit": "dbb15c8abd7b1e0c4f2a9d6e8b3c5a7f0e1d2c3b", "subject": "Declare the intent: team with 10+ seats gets the audit log", "first": true },
  "changed_after": [],
  "uncommitted": false,
  "problems": [],
  "rows": [
    { "row": 1, "line": 7, "target": "x_result.reason=plan:team x_result.seats>=10", "observation": "x_decision x_result.features",
      "before": "[\"projects\",\"sso\"]", "after": "[\"projects\",\"sso\",\"audit_log\"]", "result": "not_happening",
      "as_intended": [{ "feature": "features/entitlements.feature", "line": 11 }],
      "not_happening": [{ "feature": "features/entitlements.feature", "line": 7 }] }
  ]
}
```

- `declared_in` is the first commit since the ref that wrote the file,
  and `first` says whether it is the change's first commit, before the
  work it judges.
  `changed_after` names each later commit that changed it, since a
  change of intent is itself something the reviewer approves.
  `declared_in` is `null` when only the working tree holds the file,
  and `uncommitted` says the working tree's file is not HEAD's.
- A row aims at a compared criterion that carries every tag its target
  names, and, when its target or a field with no value reads a line's
  values, whose steps on either side hold such a line.
  A row of the base pairs' comparison declares a difference that goes as
  it says: a count from `before` to `after`, or, for a field with no
  value, the lines that held `before` going and as many that hold
  `after` coming in one step.
  A row whose before and after are both empty declares no difference:
  it says that what it observes does not change.
- A row is `as_intended` where each criterion it aimed at did what it
  says, `not_happening` where one did not, and `not_reached` when it
  aimed at no compared criterion: the scenarios do not cover it, which
  another comparison may.
- A step's path counts a writer's own kind by every field a row reads
  on it, at the base and at head alike, and by its kind alone otherwise
  (see "Execution events"); each value is redacted.
- Under an intent, the run fails on each criterion with a difference
  nothing declares (`intent-unintended`), each row `not_happening`
  (`intent-not-happening`), and each problem reading the file
  (`intent-unread`), each with the criterion or the line.
  A row `not_reached` gates nothing.
  So a refactor declares a table with no row, or rows of no change, and
  any difference fails it.
- Judging a row reads each criterion's tags and the file, which
  `run.json` does not hold whole, so it is made again only by a run.

The run summary gives the intent a section, "Intent", before "Changed
paths": when it was declared, each later change of it, each row with
what it came to, and how many criteria did what nothing declares:

```text
## Intent

`INTENT.md` was declared in `dbb15c8abd7b` (Declare the intent: team with 10+ seats gets the audit log), the change's first commit.

1 row: 1 intended but not happening.

- row 1 `x_result.reason=plan:team x_result.seats>=10` `x_decision x_result.features`: `["projects","sso"]` → `["projects","sso","audit_log"]`; intended but not happening in `features/entitlements.feature:7`; as intended in `features/entitlements.feature:11`

2 criteria compared with the base did something the change does not declare, listed first under "Changed paths".
```

#### A claim on a count of events

A Then can claim what the program did inside an earlier step:
"nothing was written", "the score row was inserted once".
The claim step names the count in `events`, and a claim reads its key
as its actual:

```ruby
# features/steps/nothing_was_written.rb
class NothingWasWritten < Nukadoko::Step
  pattern "nothing was written"
  events writes: { of: [OpenRoom, PlaceScore], count: { kind: "db", op: %w[insert update delete other], committed: true } }
  claims [{ actual: "writes", compare: "equal", expected: { literal: 0 } }]
end
```

```ts
// features/steps/nothing-was-written.ts
import { defineStep, z } from "nukadoko";
import openRoom from "./open-room.ts";
import placeScore from "./place-score.ts";

export default defineStep({
  pattern: "nothing was written",
  args: z.object({}),
  events: {
    writes: { of: [openRoom, placeScore], count: { kind: "db", op: ["insert", "update", "delete", "other"], committed: true } },
  },
  claims: [{ actual: "writes", compare: "equal", expected: { literal: 0 } }],
});
```

- `of` is the step whose execution events the key counts, or a list of
  candidate steps.
  Exactly one of them runs earlier in the scenario, as with a `from`
  key's producers, and the latest line that ran it is the one counted.
  When none ran, the claim is `unjudged` (`producer-not-run`); when
  two of them ran, the claim is `unjudged` and names both.
  `nuka check` reports both before a system starts, as the errors
  `events-producer-missing` and `events-producer-ambiguous`.
  A missing producer behind an earlier line that matches no step is
  held back, since that line may be the producer mistyped, and its own
  `undefined-step` error already fails the check.
- `count` selects lines by kind and by the values of the kind's fields,
  with the kinds and the fields of
  [docs/execution-events.md](execution-events.md):
  `{ kind: "db", table: "scores", op: "insert", committed: true }`.
  A field takes one value or a list of values, any of which matches,
  and `null` only where the format makes `null` a fact.
  A value can come from the sentence, `{ sentence: "table" }`, under
  the rules an expected sentence key follows (see "Where the expected
  value comes from"); the claims then need not read that capture.
  A `db` selection whose `op` may be a write states `committed`,
  since a write that rolled back would otherwise count as written, and
  states no `committed` beside `op: "read"` alone.
  A `db` selection that names no `table` leaves out the tables the
  program's tables list marks as holding bookkeeping or infrastructure
  (see "What a table holds"), and one that names a table counts it,
  whatever it holds.
  A writer's own `x_` kind, a kind or a field the format does not
  define, and a value outside a field's values are refused at import;
  in a TypeScript step file the selection's type refuses them first.
- `service` names one service of the program, and the key then counts
  that service's lines alone: `{ of: PlaceScore, count: { ... },
  service: "billing" }`.
  Without it the key counts every service's lines under the step's
  trace, so "nothing was written" means that no service wrote.
  A `service` no service of a system the run would start has is the
  error `events-service-unknown`, which `nuka check` reports before
  anything runs; its message names the program's own services, since a
  count of a service that is not there counts nothing and every claim
  on it reads 0.
  The name has the shape of a service's name: lowercase letters,
  digits, `_`, or `-`.
- A claim on the key reads the count alone, with no `view`, `at`,
  `count`, `each`, or path inside it.
  It compares with `equal`, `not-equal`, `greater-than`, `at-least`,
  `less-than`, or `at-most`, and its expected value is a number the
  sentence states: a capture such as `{n:int}`, or a literal the literal
  rule allows (digits, a number word, `once`, or `twice` under any
  compare, and `never`, `no`, `none`, or `nothing`, which fix 0, under
  `equal` alone).
  An events key has no name of a `from` key or an args key, and a claim
  reads every key.
  Each of these is refused at import.

When the step judges its claims, it reads the lines of the earlier
step's trace, from where that step's slice of the file began, with the
lines no step owns from then on.
It waits while that step's events may still become whole, that is,
while their `open` holds `no-lines`, `request-unreported`, or
`jobs-pending`, and stops when they are whole, when a gap that more
lines cannot close is open, or when the wait ends.
The wait is the claim step's `timeout`, or 10 seconds, or the
project's `stepTimeout` when that is shorter.
It never waits for a claim to hold: `poll` reads `observe` again, and
never the events.

The count is a range: `[yes, yes + maybe]` on a whole reading, and at
least `yes` with no upper bound on one that is not.
`maybe` counts the lines that may match, by cause: a line of the trace
that did not read, a line of a kind or a version the format does not
define, a line whose field the selection reads is missing or invalid,
a `db` line that may be on a table the count leaves out (`holds_unknown`:
the tables list was not read, or the writer could not name the table),
a write whose commit state is unknown (see docs/execution-events.md
"Whether a statement's change persisted"), and a line no step owns.
A claim holds or breaks only when every count in the range gives that
answer, and is `unjudged` otherwise, with the first gap word in its
reason:

```text
the events of place-score@4 are not whole (jobs-pending): job 3f2a9c4100000000 was enqueued and has not performed, so the count is at least 1, with no upper bound, and equal 1 is not known
```

A reading is not whole while the system has reported no line of the
selected kind (`kind-unreported`): a program that does not report the
kind would make an absence of it hold.
A system at a `url` gives `system-unread`, and a program that names
no `{events}` gives `inlet-unnamed`, and the claim is `unjudged` in
both, with `were not read` in its reason.
`nuka check` names both for the systems a run with the same `--env`
flags starts.
A system nukadoko serves whose program names no `{events}` is the
error `events-inlet-missing`, since the fix is in the project's own file.
The base and old trees of `nuka run --base` do not stop on it: a
tree's program goes with the ref's code, so a ref from before the
change that names `{events}` is the usual case, and there each claim on
a count of execution events is `unjudged` with `inlet-unnamed` while
the tree's other claims run.
A system at a `url`, or a project with no program, is the warning
`events-unread`: such a system is often one the project does not run,
such as a shared staging server, and its other scenarios still run there.

The claim step's record holds each reading in `events_read`, by key,
and every line its readings counted, redacted, in `events-read.jsonl`
beside it:

```json
"events_read": {
  "writes": {
    "of": { "step_record_id": "step-20261029-183140-n9ob", "step": "open-room", "line": 4 },
    "trace_id": "4bf92f3577b34da6a3ce929d0e0e4736",
    "count": { "kind": "db", "op": ["insert", "update", "delete", "other"], "committed": true },
    "range": { "at_least": 0, "at_most": 0 },
    "counted": [],
    "whole": true,
    "open": [],
    "maybe": { "unreadable": 0, "undefined_kind": 0, "unknown_version": 0, "field_unknown": 0, "holds_unknown": 0, "commit_unknown": 0, "unowned": 0 },
    "lines": 2,
    "unreadable": 0,
    "unowned": 0,
    "file": "events-read.jsonl",
    "waited_ms": 1
  }
}
```

- `of` is the step whose events were read, and `trace_id` its trace
  id; both are `null` when no earlier line ran one.
- `count` is the selection, with each value from the sentence filled
  in, and `service` the one service the key named, absent for a count
  over every service's lines.
- `range` is `{ "at_least", "at_most" }`, `at_most` `null` when the
  reading is not whole.
- `counted` groups the lines `at_least` counts by what each one
  reports, most lines first:
  `{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1 }`.
  The fields of a group are in the table below.
- `left_out`, present when the count left a line out, groups the lines
  on a table the tables list marks, as `counted` does, each group with
  what its table holds:
  `{ "kind": "db", "fields": { "op": "insert", "table": "events" }, "lines": 1, "holds": "bookkeeping" }`.
  A line is left out only where `at_least` would have counted it, so
  a write that rolled back is in neither.
- `whole` and `open` are as for `observed.events`, with the gaps of a
  reading added: `producer-not-run`, `system-unread`, `inlet-unnamed`,
  and `kind-unreported`.
  They are the trace's, over every service, even for a key that names
  one: a gap at another service may be work that service has yet to
  send, so a count of one service's lines is not whole while the trace
  is not.
- `lines` counts the readable lines of the trace the reading counted,
  `unreadable` the lines whose text carries the trace id and did not
  read, and `unowned` the readable lines no step owns in the window it
  read.
- `file` is `null` when the readings counted no line, and
  `"truncated": true` says the lines came to more than 16 MiB.
- `waited_ms` is how long the reading waited.

A group's fields name the work a line reports, and never a value that
one line holds alone, such as an id or an outgoing call's path.
So the groups follow the program's vocabulary, and the record lists
every group.
Each field is one the format requires, so every line counted holds it:

| Kind | Fields of a group |
| --- | --- |
| `request` | `method`, `route`, `status` |
| `db` | `op`, `table` |
| `tx` | `phase` |
| `job` | `name`, `phase` |
| `http` | `method`, `origin`, `status` |
| `flag` | `name`, `side` |
| `error` | `class`, `handled` |

A `db` group has no commit state: the selection's `committed` fixes it
for every line the count counts.

The claim's record holds the count as `actual` when the range is one
number, and as `actual_range` when it is not, never both, and the
reading's `counted` and `left_out` as its own.
`actual_from` is `events:<step>@<line> count <selection>`, with
` in service <name>` for a key that names one, and
`measured` names the claim step's own `events_read.<key>`:

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; measured: events_read.writes
```

After the outcome and the reason, the line names the lines the count
counted, whether the claim held, broke, or is unjudged: a count that
held may still have counted lines the claim is not about.
A page whose GET asks a feature flag, and records that it asked, breaks
"nothing was written" on a table the claim is not about:

```text
1 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) broken; counted 1 line: db insert into events; measured: events_read.writes
```

When the program's tables list marks `events` as holding bookkeeping,
the count leaves that line out, and the line names it after what the
count counted, with what its table holds:

```text
0 (events:open-room@4 count db where op in [insert, update, delete, other], committed true) equal 0 (literal:nothing) held; left out 1 line: db insert into events (bookkeeping); measured: events_read.writes
```

Several groups each name their lines,
`counted 3 lines: 2 db insert into scores, 1 db update rankings`, and
past the third group the line says how many lines the rest hold,
`..., and 4 more lines in 2 groups`.
A count that counted no line adds nothing, and one that left out no line
adds no `left out`.

A count that is not one number shows its range in that place:

```text
at least 1, with no upper bound (events:place-score@8 count db where table scores, op insert, committed true) equal 1 (literal:once) unjudged: the events of place-score@8 are not whole (jobs-pending): ...
```

A line of the trace can still arrive after the claim was judged: a
writer that writes a request's line before the work inside it, or a
wait that ended first.
When the system stops, nukadoko counts each reading again, over every
line of the trace.
A claim on a count that the whole count judges otherwise than the claim
was judged gets `after_system_stop` in `run.json`:

```json
"after_system_stop": { "lines": 2, "range": { "at_least": 1, "at_most": 1 }, "outcome": "broken", "reason": "1 line of the trace of step \"open-room\" arrived after this claim was judged on 1 line, and the stop counted 1 more line: db insert into events; over all 2 lines, the count is exactly 1, so the claim breaks" }
```

The reason names the lines the whole count counted that the claim's
count did not, in the words of the claim's line.

The step record is not rewritten.
The execution's cell is `broke`, with the reason `a claim at line 6 was
judged before every execution event it counts had arrived` (see
"Verdicts"): the claim was judged on lines still on their way, so the
cell proves nothing either way.
Its scenario may have passed, so `nuka run` reports the execution as
the finding `claim-judged-early`, and the run summary's line for the
claim adds `after the system stopped, <reason>, and the cell is broke`.

What this does not reach, in one list:

- A step that sent the system no request, ran no `runCommand` process,
  and sent no MCP call never has whole events (`no-requests`), and
  neither has one whose process still ran when its record was built, left
  a process of its group running, or ran on Windows
  (`processes-unbounded`), or one that sent an MCP call over stdio or to
  another origin (`mcp-unbounded`), so a claim on its count holds only
  where every count from the lower bound up would hold it, such as
  `at-least`.
- A process that leaves its process group, as a daemon does with
  `setsid`, is not seen: the step reads as whole once the rest of the
  group has ended, and a line the daemon causes after a claim was judged
  is found only by the system's stop.
- A line no step owns may be the counted step's, so it widens the
  range: a program that writes lines without the request's trace leaves
  an absence unproven.
- A line written after the system stopped is in no count.
- A selection that names no table leaves out a write to a marked table
  even where a criterion is about it: a step that means such a table
  names it.

### MCP calls

A program can offer an agent its work through the Model Context Protocol
(MCP): tools to call, resources to read, prompts to get.
A step that calls them as an agent would uses the protocol's own SDK
`Client`, and nukadoko adds no client of its own.
`measureMcp` from `nukadoko` (`Nukadoko.measure_mcp` in the gem) wraps the
client's transport, and each call a
step sends through it is part of that step's record:

```ruby
# nukadoko.config.rb
require "mcp"

Nukadoko.fixture(:notes) do |use, base_url:|
  transport = Nukadoko.measure_mcp(MCP::Client::HTTP.new(url: "#{base_url}/mcp"))
  client = MCP::Client.new(transport: transport)
  client.connect
  use.(client)
  transport.close
end
```

```ts
// nukadoko.config.ts
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { defineConfig, measureMcp } from "nukadoko";

export default defineConfig({
  fixtures: {
    notes: async ({ baseURL }, use) => {
      const client = new Client({ name: "acceptance", version: "1.0.0" });
      await client.connect(measureMcp(new StreamableHTTPClientTransport(new URL("/mcp", baseURL))));
      await use(client);
      await client.close();
    },
  },
});
```

- `measureMcp(transport)` returns the transport with its `send`,
  `onmessage`, and `onclose` measured.
  It reads only the members every MCP transport has (`start`, `send`,
  `close`, `onmessage`, `onclose`), so it fits a transport of any SDK
  version, stdio and streamable HTTP alike, and nukadoko imports no SDK.
  Every other member is the transport's own: a stdio transport's `pid`,
  an HTTP transport's `sessionId`, and `instanceof` stay as they were.
- `Nukadoko.measure_mcp(transport)` measures `send_request` and
  `send_notification`, the two methods the mcp gem's client calls on its
  transport, and hands every other method to the transport.
  `send_request` returns the answer, so a call is answered, or raised,
  before the step goes on; a line in Ruby has no `unanswered` and no
  `after_step_end`.
  A request the client sends from a thread of its own (a call given
  `cancellation:`) runs outside the step and is recorded nowhere.
- It is an import, not a member of `ctx`, for the reason `runCommand` is
  one: a client is usually connected in a scenario fixture, outside every
  step, and called from several steps, so each `send` finds the step that
  runs at that moment.
  A message sent outside every step (the client's `initialize` in the
  fixture above) is sent as it was given and recorded nowhere.
- A step's call carries the step's trace context in
  `params._meta.traceparent`, the key MCP documents for W3C Trace Context,
  with a span id made for the call (see "Trace context and the program's
  log").
  A message that already holds one keeps it, and one whose `params` is
  not an object goes as it was.
  A server that copies the value into the trace of its own work makes its
  log lines and execution events for the call the step's.
- Over HTTP to the system's origin, every request the transport sends for
  a call carries the same value as its `traceparent` header.
  That request is a stamped request of the step (`stamped`,
  `stamped_spans`), and the program's `request` line for it closes the
  call, so a count of what the call wrote can be exact.
- Over stdio, or to another origin, the value goes only in `_meta`.
  No line reports the end of such a call: the step's events stay open with
  `mcp-unbounded` (see "Execution events").
  A stdio server's work is the step's only when it sends the system a
  request with that value as its `traceparent` header.
  It cannot write events of its own: nukadoko's process never holds the
  path `{events}` names, so no process a transport starts is given it.
- A step's call counts as work a line can report the end of, so a step
  whose only work was an MCP call has no `no-requests` gap.
- `measureMcp` decides no verdict.
  A result with `isError: true` and a JSON-RPC error are answers the step
  reads, and the step's code decides what they mean.
- A client connected to `new StdioClientTransport(...)` written inside
  the `connect` call, or made by `MCP::Client.new(transport:
  MCP::Client::Stdio.new(...))` in Ruby, has a transport nothing can wrap;
  `nuka check` names it as the note `mcp-transport-unmeasured` (see
  "Checks and notes").

Each call is one line of `mcp.jsonl` beside the step record
(`evidence.mcp`), and `observed.mcp` counts the lines (see "Records").
A line of a call over HTTP to the system:

```json
{
  "method": "tools/call",
  "id": 2,
  "tool": "add_note",
  "params": { "text": "{\"name\":\"add_note\",\"arguments\":{\"text\":\"milk\"},\"_meta\":{\"traceparent\":\"00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01\"}}", "bytes": 129 },
  "traceparent": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
  "header_sent_to": ["http://localhost:45915"],
  "duration_ms": 7,
  "result": { "text": "{\"content\":[{\"type\":\"text\",\"text\":\"note 1\"}],\"structuredContent\":{\"id\":1}}", "bytes": 74 }
}
```

- `method` is the JSON-RPC method, and `id` the request's id as sent.
  A notification has no `id` and has `"notification": true`.
- `tool` names the tool of a `tools/call`, `prompt` the prompt of a
  `prompts/get`, and `uri` the resource of a `resources/read`,
  `resources/subscribe`, or `resources/unsubscribe`.
- `params` and `result` are JSON text, redacted with the step's secrets
  and kept as a body is (at most 16 KiB each, with `bytes` and
  `"truncated": true` past that; see `evidence.http`).
  `params` holds `_meta` as it went out.
- `traceparent` is the value in `params._meta`, nukadoko's or the step's
  own, and `header_sent_to` the origins that got it as a header, absent
  when none did.
- `duration_ms` runs from the send to the answer.
- `is_error: true` marks a result whose `isError` is `true`: the tool ran
  and reported an error.
  `error` is a JSON-RPC error, its `code` (`null` when it is not a
  number) and the first line of its `message`, with no `result`.
- `unanswered` is `"step"` when no answer had come when the step's record
  was written (the boundary waits for one as it waits for a request, up to
  one second), `"run"` when the run ended first, and `"closed"` when the
  transport closed first.
  `send_error` is the first line of what the transport's `send` threw,
  and the wrapper throws that error on unchanged.
- A call a step's code starts after its record was written is still that
  step's: its line has `"after_step_end": true`, and the step in `run.json`
  counts it in `after_step_end.mcp`.

What this does not measure: a request the server sends the client
(sampling, an elicitation), a notification the server sends, and a call
sent through a transport `measureMcp` did not wrap.
Each is the transport's own traffic, and the step record has no line for
it.

### Lists

A program has places a scenario can reach, such as its routes and its
flags, and tables that hold different things.
The execution events say which of them a step reached; only the program
can say which it has, and what each of its tables holds.
`lists` in the program names one command per kind of place, and
each command prints the program's places of that kind, one JSON object
per line:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      serve: { command: "ruby server.rb", ready: "/up" },
      env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
      lists: {
        routes: "ruby scripts/routes.rb",
        flags: ["ruby", "scripts/flags.rb", "{url}"],
        tables: "ruby scripts/tables.rb",
      },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    serve: { command: "node server.js", ready: "/up" },
    env: { PORT: "{port}", EXECUTION_EVENTS: "{events}" },
    lists: {
      routes: "node scripts/routes.mjs",
      flags: ["node", "scripts/flags.mjs", "{url}"],
      tables: "node scripts/tables.mjs",
    },
  }),
});
```

| Kind | A line | Its fields |
| --- | --- | --- |
| `routes` | `{"method":"PUT","route":"/rooms/:id","handler":"rooms#update"}` | `method` and `route`, each as a `request` line names it: the method in uppercase, and the route's template; `handler`, optional, what the route runs, in the program's own words |
| `flags` | `{"name":"quick_reorder","sides":["off","on"]}` | `name`, and `sides`, every side a `flag` line may name for the flag |
| `tables` | `{"table":"events","holds":"bookkeeping"}` | `table`, as a `db` line names it; `holds`, optional, what the table holds: `state`, the default, `bookkeeping`, or `infrastructure` (see "What a table holds") |

- A list names each place in the words the execution events use, and
  nukadoko compares the two as text, exactly.
  A method in lowercase would match no `request` line, whose method is
  uppercase, so a list that holds one is refused.
- A key a program makes up for itself starts with `x_`, and nukadoko
  reads it for nothing.
  Any other key the kind does not have is refused, so a misspelt
  `handler` is not read as one that is absent.
- A line of whitespace alone is passed over, and a CR before a line
  feed is too.
- An entry printed twice is one entry.
  A route printed twice with two handlers keeps both, since a `request`
  line names its method and route and not which handler ran, and a flag
  printed twice keeps every side either line declares.
  A table printed twice with two holdings is refused, naming both lines,
  since what a table holds decides what a count counts and neither line
  can win.

A Rails application prints its routes with no dependency.
The command is one argv word to `bin/rails runner`, so no shell reads it:

```ruby
lists: {
  routes: [
    "bin/rails",
    "runner",
    'Rails.application.routes.routes.reject(&:internal).each { |r| r.verb.split("|").each { |verb| puts({ method: verb, route: r.path.spec.to_s.delete_suffix("(.:format)"), handler: r.defaults.values_at(:controller, :action).compact.join("#").presence }.compact.to_json) } }',
  ],
},
```

```ts
lists: {
  routes: [
    "bin/rails",
    "runner",
    'Rails.application.routes.routes.reject(&:internal).each { |r| r.verb.split("|").each { |verb| puts({ method: verb, route: r.path.spec.to_s.delete_suffix("(.:format)"), handler: r.defaults.values_at(:controller, :action).compact.join("#").presence }.compact.to_json) } }',
  ],
},
```

A route that answers more than one method has one line per method, and
a mounted application, which has no controller, has no `handler`.

Each command runs once per service, in a service nukadoko serves whose
program names `{events}`, and `lists` is a service's own key.
The `routes` and `flags` commands run in the systems of the tree the run
was started in, and the `tables` command in such a system of every tree
(see "What a table holds").
`run.json`'s `routes` and `flags` read the primary service's routes and
flags lists, the one the steps reach, while each service's tables list
marks the lines of that service alone:

- It runs after `serve` answers `ready` and `setup` has run, so a
  command may ask the running program, as a client of its API does.
- It runs in the tree's root with the system's env, its words fill the
  placeholders a `prepare` command's do, what it prints on stderr goes
  to `program.log`, and what it prints on stdout is the list.
- It has 60,000 ms to finish (see "Limits").
- A service at a `url`, a service with neither `serve` nor `url`, and a
  service with no events file read no list.
  The base and old systems of `nuka run --base`, and `nuka do`, read no
  routes or flags list: each is read against the lines of a run's steps,
  which no other system has.
- An environment's `lists` replaces the top level's whole, so
  `lists: {}` reads none in that environment.

A list is read whole or not at all.
When its command cannot start, exits with a code other than 0, passes
its limit, prints more than 16 MiB, or prints one line that is not one
entry of its kind, the system still runs its scenarios, and no row of the
table turns red.
The system's record says why the list was not read, the run raises
`program-list-unread`, a warning that names the command and, for a line,
its number and what is wrong with it, and nothing of the list counts.
A base or old system's warning names its tree, `system default (base)`,
and `nuka do` raises the same warning for the tables list of its system.
Read in part, a list would leave out what the line it could not read
named, and a request to that route would read as one the list does not
name.

`run.json`'s system records each list it read, by kind:

```json
"lists": {
  "routes": { "entries": 31, "error": null },
  "flags": { "entries": null, "error": "lists.flags command bin/rails runner script/flags.rb exited with code 1" },
  "tables": { "entries": 14, "error": null }
}
```

- `entries` is how many places the list holds, each counted once.
- `error` is why the list was not read, and `entries` is then `null`.
- `lists` is absent from a system that read none.

#### The routes no step requested

When a head system reads a routes list, `run.json` gets `routes`: one
entry per method and route that a list names or that a head step's
`request` line names, so the routes no step requested stand among the
ones that were:

```json
"routes": [
  {
    "method": "PATCH",
    "route": "/rooms/:id",
    "handlers": ["rooms#update"],
    "listed_in": ["default"],
    "requests": 0,
    "statuses": [],
    "criteria": [],
    "counts": { "held": 0, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  },
  {
    "method": "PUT",
    "route": "/rooms/:id",
    "handlers": ["rooms#update"],
    "listed_in": ["default"],
    "requests": 1,
    "statuses": [200],
    "criteria": [
      {
        "feature": "features/rooms.feature",
        "line": 7,
        "name": "a room is replaced",
        "verdict": "held",
        "cells": [{ "environment": "default", "role": "required", "outcome": "pass", "requests": 1, "statuses": [200] }]
      }
    ],
    "counts": { "held": 1, "proven": 0, "failed": 0, "unproven": 0, "moved": 0, "controls": 0 }
  }
]
```

- `requests` counts every `request` line a head step owns that names
  the method and route, a late one included, read from the `requests`
  of the steps' paths as `flags` reads their flag entries, and
  `statuses` holds each status those lines name, once, ascending.
  Every such line is in exactly one entry.
- A request counts the same in a Given as in a Then.
  A `request` line says which route the program matched and what it
  answered, never that a step claimed anything on the answer, so an
  entry claims requests and nothing more: a route a criterion requested
  may still be one no claim reads.
- `listed_in` names each environment whose list holds the route, in the
  run's order.
  An entry whose `listed_in` is empty is a route the program's lines
  named and no list that was read names, and the entry whose `route` is
  `null` holds the requests the program matched to no route.
- `handlers` joins the routes that run the same code: a PATCH no step
  requested whose handler a PUT reached is told from a route whose code
  no request reached.
- `criteria` and `counts` follow the rules of `flags` (see "Execution
  events"), with the route in place of the side, and each cell holds the
  `requests` and `statuses` of its executions' steps.
- The entries are in the order of their route, the `null` one last, and
  then of their method.
- `routes` is absent when no head system read a routes list, so a list
  that was not read never reads as one whose every route went
  unrequested; the system's `lists` and the `program-list-unread` warning
  say why.

#### What a table holds

A tables list says what each table of the program holds, in the
program's own declaration:

- `state`: what the program is for, such as its rooms, its scores, and
  the settings of its feature flags.
  A table the list does not name holds state, and so does every table
  when the program names no tables list.
- `bookkeeping`: a record the program keeps of its own work, such as a
  telemetry table each page writes, or an audit trail.
- `infrastructure`: what the program's frameworks keep in order to run
  it, such as applied migrations, a job queue, a cache, or a pub/sub
  channel.

A sentence such as "nothing was written" is about state.
A page whose GET records the visit, or fills a cache on a miss, writes
to a table no sentence is about, and without the list every Then that
counts writes would name the tables it means by hand.
So what a table holds decides three things:

- A count of execution events whose `db` selection names no `table`
  leaves out each line on a table that holds bookkeeping or
  infrastructure, and its record and its line name each line it left
  out (see "A claim on a count of events").
  A selection that names a table counts it, whatever it holds.
- `nuka run`'s note `undeclared-write` names a step that declares
  `mutates: false` and whose trace holds a committed write to a table
  that holds state (see "Checks and notes").
- A step's path keeps every write, and an entry on a table that holds
  bookkeeping or infrastructure says so, so a comparison of paths
  ranks a difference there below the rest (see "Execution events").

Bookkeeping and infrastructure are two values, though a count and the
note treat them alike, since a person reads them apart: a telemetry row
may be what another part of the program reads, such as a guard that
turns a flag off on what the telemetry counts, and a row of applied
migrations is read by nothing a criterion is about.

A list may print every table, or only the ones that hold something other
than state.
What a table holds is the program's to decide, so the command prints it
from where the program already says it, never from a list kept in the
config.
A Rails application that keeps its telemetry in the model `Event`
prints:

<!-- engine: neither -->
```ruby
# script/tables.rb, run as bin/rails runner script/tables.rb
bookkeeping = [Event.table_name]
infrastructure = [ActiveRecord::Base.schema_migrations_table_name, ActiveRecord::Base.internal_metadata_table_name]
ActiveRecord::Base.connection.tables.each do |table|
  holds = bookkeeping.include?(table) ? "bookkeeping" : infrastructure.include?(table) ? "infrastructure" : "state"
  puts({ table: table, holds: holds }.to_json)
end
```

The tables list is read wherever a count of execution events is judged:
in every system nukadoko serves whose program names `{events}`, of
every tree, the base and old systems of `nuka run --base` included, and
in `nuka do`'s system when its step counts execution events.
A claim judged at the base reads the base tree's own list, as head's
reads head's, and a `--concurrency` worker reads its system's.

- A tables list the program names and the system did not read
  leaves what each table holds unknown, never state.
  A `db` line a selection that names no table would count may then be
  on a table the count leaves out, so it may match (`holds_unknown`),
  and the claim is `unjudged` rather than counted either way.
- A line whose writer could not name its table (`table: "unknown"`)
  may be on a table the list marks, so it may match too, when the list
  marks any table.
- `run.json`'s system records the list in `lists`, as any list, and the
  `entries` of `tables` count the tables it names.

### A Ruby program

The commands are whatever the project runs, whichever engine reads the
config. A Rails application:

```ruby
# nukadoko.config.rb
Nukadoko.config(
  program: -> {
    {
      build: ["bundle install"],
      prepare: ["bin/rails db:prepare"],
      serve: { command: "bin/rails server -p {port} -P {dir}/server.pid", ready: "/up" },
      env: {
        RAILS_ENV: "test",
        DATABASE_URL: "sqlite3:{dir}/test.sqlite3",
        RAILS_LOG_TO_STDOUT: "1",
      },
    }
  },
)
```

```ts
// nukadoko.config.ts
import { defineConfig } from "nukadoko";

export default defineConfig({
  program: () => ({
    build: ["bundle install"],
    prepare: ["bin/rails db:prepare"],
    serve: { command: "bin/rails server -p {port} -P {dir}/server.pid", ready: "/up" },
    env: {
      RAILS_ENV: "test",
      DATABASE_URL: "sqlite3:{dir}/test.sqlite3",
      RAILS_LOG_TO_STDOUT: "1",
    },
  }),
});
```

`-P {dir}/server.pid` keeps the pid file in the system's directory, so two
systems never refuse each other's start, and `DATABASE_URL` gives each
system a database of its own.
`/up` is the health check Rails generates.
`RAILS_LOG_TO_STDOUT` sends the log to standard output, with the two lines
of `config/environments/test.rb` above, so each step record gets the
Rails lines of its own requests.

## Running

### Scenarios (the scripted path)

```sh
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--concurrency <n>] [--repeat <n>] [--order file|shuffled[:<seed>]] [--proof-runs <n>] [--base <git ref>] [--records] [--json]
```

`@cucumber/gherkin` compiles the file into flat, self-contained pickles.
The compiler merges Background, expands Scenario Outline, and attaches tables.
nukadoko matches each pickle step against the committed patterns, then executes
the steps in order. It writes one step record for each step that began, and
when the run ends, one `run.json` that holds every scenario: its feature
path, line, and name, and each step's line, text, status, and step record.

Before it executes anything, `nuka run` reports what `nuka check` would
report for the scenarios it selected, and when one of those findings is an
error it writes the errors to stderr, writes no record, and exits `1`. The
findings are the ones `nuka check` gives for the same targets:
every project-wide finding (config, bindings, each step's own declaration,
fixture definitions, a step file that fails to import), plus the
scenario-level findings for the scenarios this run executes. A `:line`
target narrows only the scenario-level part, so a run of one scenario is
not refused over a sibling scenario it does not execute. Warnings do not
stop a run and are not printed. `--no-check` skips the check, for a
deliberate run of a scenario `check` refuses; the run-time refusals
described below still apply. `nuka check` stays the separate command for a
gate that has to stay seconds long and for `additionalFeatureDirs`.

`nuka run` takes zero or more targets. With none, it runs `featuresDir`,
the directory `nuka check` walks by default (without
`additionalFeatureDirs`, which only `nuka check` reads).
Each target can be a feature file, a
`file:line` selection, or a directory. A path ending in `.md` is refused
by name: nukadoko reads scenarios from `.feature` files only. A directory target is walked
recursively for `.feature` files. At every depth the walk skips
`node_modules` and any directory whose name starts with `.` (`.git`,
`.nukadoko`, `.vscode`, and the rest), the same directories step discovery
skips. The skip reports nothing: a `.feature` file inside one of those
directories is not checked and is not run. The selected files form one
deduplicated set, and a full-file selection includes any line selections for
that file. Files are told apart by their real path, so two targets that reach
one file by different paths, such as a linked directory and the directory it
points to, select it once, under the first path reached. All selected pickles belong to one invocation: one run_id, one
summary, one exit code, one messages stream, and one Allure results tree.
Files are visited in a fixed order, the repo-relative path
compared byte by byte rather than by locale, so which scenario ran in which
position stays stable across runs and a record or a report can be compared
against another one. `--concurrency` below keeps that visiting order and
gives up the position: the files are still handed out in it, and the
records land in the order the workers finish. `--order shuffled` puts the
files, and the scenarios inside each, in an order a seed names instead
(see "Order"). `:line` on a directory is
refused: it selects one scenario inside a single file, and a directory
names no single file for it to select inside. A directory holding no
`.feature` file the walk can see is refused too, the same tone
`nuka check`'s own `no-step-files-found`
uses: it names exactly what it scanned, because a run that did nothing must
say so loudly rather than exit 0 having run nothing at all.

`--tag <expression>` keeps the scenarios whose tags meet the expression,
`@name` or `not @name`. A scenario's tags are its own, its `Feature:`
line's, and its `Examples:` block's, as Gherkin compiles them. Repeated,
a scenario has to meet every expression. Any other expression (`and`,
`or`, parentheses) is refused before anything runs, so a selection never
rests on a guessed reading. The tags narrow the targets before the static
check, so the check covers what runs. A run whose tags leave out a
scenario is `partial`, and run.json's `tag_selection` and the summary's
header say how many scenarios the tags left out. A run whose tags leave
out every scenario fails with `nothing-selected`, as a run with nothing
to check does. `--tag` beside a `:line` target is refused: the line
already names its scenario, and the summary could not say which of the
two left the others out. The flag is for a suite whose scenarios need
different machines, such as a simulator that runs on one operating system
only, so the suite splits by tag and its directories can follow the
domain. Under `--base`, the rows are the scenarios the tags kept, and a
targeted file whose every scenario the tags left out still stands in the
comparison, so its criteria do not read as removed.

`--concurrency <n>` runs more than one feature file at a time. The default
is 1, and at 1 every other paragraph in this section describes what
happens.

nukadoko spreads the work across worker processes. The parent selects the
pickles, hands each worker whole feature files, and each worker executes
the files it was given with the same serial engine a `--concurrency 1` run
uses. The parent keeps the
run's identity throughout: one run_id, one stdout stream, one messages
stream, one Allure results tree, one summary, one exit code. A scenario
record therefore reads the same whether a worker produced it or a serial
run did, and the run summary still describes one run covering every line
of a feature.

The spec names worker processes because that choice decides what the flag
can promise, so swapping in threads or promises later would change the
promise too. A scenario spends its time in a browser, in an HTTP call, or
in the project's own JavaScript, and only the last of those blocks a
single event loop. Concurrency inside one process
would reach the first two and leave the third exactly as slow as it was,
and nukadoko cannot measure which of the three a suite it was handed is
made of. A flag that speeds up some suites and silently does nothing for
others is a promise the tool cannot keep. Separate processes reach all
three.

The unit of distribution is the feature file. Every scenario in one file
runs in one worker, in the run's order (file order unless `--order
shuffled`, see "Order"), so a Background and the scenarios after it keep
the relation they have at concurrency 1. Files are handed out in the
run's order too, so which worker gets which file does not drift between
runs of one order. `--concurrency` above 1 therefore has
nothing to do for a target naming a single file, and `nuka run` says so
rather than starting workers that would sit idle.

A `@nukadoko:serial` tag on a `Feature:` line runs that file while no other
file runs. This is the declaration for a suite whose files share something
nukadoko cannot see: one test account, one row, one queue. A fixture's
scope can never answer this question, because a scope reaches only what
nukadoko itself builds; the feature file is where the answer belongs,
beside everything else it already names. The tag is read on the `Feature:`
line only. On a `Scenario:` it would do nothing at all, since the scenarios
inside one file already run in one worker, so `nuka check` reports it
(`serial-tag-on-scenario`) instead of letting it read as a rule that is in
force.
Gherkin tags are free text, so the namespace prevents this tag from
colliding with a suite's existing meaning for a short name.

`--repeat <n>` runs every selected scenario `n` times in this one
invocation: the whole selection once, then again, so a failure that depends
on what ran before it meets the same neighbours on every pass. Each
execution is its own entry in `run.json`'s `scenarios`, its cell in
`table` counts the executions as `runs` and is `flaky@<line>` when they
disagree (see "Verdicts"), and a scenario that failed at least once gets a `repeat`
line after the failed list, `<passed> of <n> passed`: a scenario that
fails every time is not flaky, and the count is what a reader needs. The flag exists for a failure that reproduces one time
in several. Without it, the answer was a shell loop of `nuka run`, which
spreads the evidence over that many run ids, while the run summary reads
one. In the messages stream each execution is its own
`testCase`, not a retry of one, so a formatter that lists test cases lists
every execution. In Allure, every execution in one environment carries the scenario's own
identity, so a report shows one test with the other executions as its
retries, which is where a scenario that sometimes fails is easiest to read.
The run summary's cell reads `pass (3 runs)` or `flaky@12 (3 runs)`: green
three times is a different claim from green once, and a reviewer sees the
count. The
`repeated-scenario-prefix` note counts a scenario once however many times
it ran. Under `--concurrency`, each worker repeats
its own files, so the unit of distribution stays the file: a target naming
one file still runs at 1, and running one scenario on several workers at
once is not what this flag does.

Every run ends with one more measurement: scenarios that begin with the
same steps, and what the repetition cost (`repeated-scenario-prefix`, a
note). A shared opening is ordinary: several scenarios about one page
reasonably start by getting to that page. It turns into rot when the
opening is expensive and nothing has been lifted out of it, because the
cost grows with every scenario added. The note is measured rather than
read off the feature files. Before `run.json` is written, the run groups
its own scenarios by their leading steps, reads those steps' records for
what each took, and names the group, its steps, and the total. An opening
ends before the first When or Then, and two steps are the same step only
when their docstring or table is the same too. One note per family, so
one nested group is never counted again at three depths. The depth it
names does not depend on timing: the opening that covers the most step
executions (scenarios times shared steps), then the longer opening, then
the one that comes first in the feature files. Ranking by time named a
different opening from run to run on a fast suite, where the differences
were noise. Two gates keep it quiet: two scenarios at least, and at least
2% of the run's summed scenario time. That floor came from measuring a
real suite, where it removed exactly the groups whose cost rounded to zero
and gave up 0.2 of the 101.5 seconds the finding otherwise named. The
denominator is summed scenario time rather than wall clock, so this reads
the same at any `--concurrency`. A scenario that ran more than once in
the run (`--repeat`, or more than one `--env`) counts once, as its last
execution. It stops at the number. What to do about a shared opening
depends on whether its steps write state a later scenario reads, and the
step records carry each step's own `mutates` declaration. When every
shared step declares `mutates: false`, the note names the place a lift
goes: a `process`-scope fixture (see "Fixtures"). When one does not (it
declares `mutates: true`, is a compat step with no declaration, or has no
step record), the note names that step and says a `process`-scope
fixture would share what it writes between scenarios. Following that
advice on a writing opening broke two of seven scenarios in a measured
HTTP API project. Naming a saving would be claiming the lift is possible,
which nothing here measured. When every shared step comes from a
Background, the note says the steps already sit in one, and offers no
Background. It never changes a scenario's status or the exit code.

A run whose systems write execution events sets one declaration beside
them too: a step that declares `mutates: false` and whose trace holds a
write the program committed to a table that holds state is the note
`undeclared-write`. The declaration is what a read-only environment and
the advice of `repeated-scenario-prefix` trust, so a wrong one costs
wherever it is read. The note names the scenario, the step's line, the
step, and each table and op the program wrote:

```text
note	undeclared-write	features/rooms.feature:4	a room page reads the room: the step at line 4, get-room, declares mutates: false, and its trace holds writes the program committed to tables that hold state, 1 line: db insert into scores
```

It reads only the program's own lines, under the system's tables list
(see "What a table holds"): a `db` line whose change persisted, by its
own `committed` or its transaction's `commit`, on a table the list
does not mark as holding bookkeeping or infrastructure. A write that
rolled back, a write whose commit state no line decides, a write on a
table the writer could not name while the list marks any table, and
every write when the tables list was not read are not named, and a request's method is never read as a
write. A line that arrived after the step's record counts, as it does
in the step's path. Only head's executions are noted, once per step line
of a scenario and environment however many times `--repeat` ran it: a
base or old system runs another tree's steps, whose declarations are not
the change under review. It does not say which of the two is wrong, and
it never changes a scenario's status or the exit code.

`--base <git ref>` compares the run with the commit the ref names, such
as the base of a pull request: a new or changed criterion also runs
against the base's code, where a Then has to fail for the criterion to
be proven, and when the mapping changed, an unchanged one also runs
under the base's criteria and mapping, where it has to pass. The systems,
the trees they run in, and the verdicts they lead to are under
"Verdicts".

`--env` may repeat: `nuka run --env a --env b` is one run, with one
`run_id`, one `run.json`, one summary, and one exit code, that runs every
selected scenario once in each environment. `default` is a name `--env`
takes too, whether or not the config defines it: it is the environment a
run without `--env` uses when the program names no
`defaultEnvironments` and no environment declares `conditions`, and
the one `nuka do` without `--env` uses (the top-level settings, or
`environments.default` when the program defines one), and the name
`run.json` gives it, so
`--env default --env staging` runs both. The environments run one after
another in the order given, the whole selection in `a` and then the whole
selection in `b`, so two environments never share a target at once, and
each pass is the run it would have been alone: its own env files, secrets,
version probe, system, and policy, its own BeforeAll and AfterAll, and
its own `"process"`-scope fixtures, torn down before the next environment
starts, and its system stopped (see "Program"). An environment stays generic
configuration: what differs between two environments is whatever their
fields say, and the one thing nukadoko reads in it beyond running it is
`conditions`, which gives each cell a role and sets nothing (see
"Verdicts"). Each scenario entry carries its `environment`, and `table`
holds one cell per criterion and environment. The exit code is red when a
row is red. Naming one environment twice is refused before anything runs,
since its cells could not be told apart. The other flags compose with it as follows.
`--repeat <n>` repeats inside each environment, so a cell holds `n`
executions. A `:line` target selects the scenarios, and each selected one
runs in every environment. Under `--concurrency`, each environment is a
pass of its own: its parallel phase and then its `@nukadoko:serial` files,
before the next environment's workers start. A signal stops the run before
the next environment starts. Retention counts runs, and a run over two
environments is one run directory. The `repeated-scenario-prefix` note
counts a scenario once however many environments it ran in. In the
messages stream each execution is its own `testCase`, as under `--repeat`.
In Allure the environment is part of a result's identity, so a scenario
that passed in one environment and failed in the other is two tests, not a
retry. With more than one environment, a finding and a `repeat` line name
the environment after the scenario, and the progress log opens each pass
with an `environment <name>` line.

A `"process"`-scope fixture is built once per worker, and a compat
`BeforeAll`/`AfterAll` runs once per worker, because a worker is a process.
A proof round (see "Verdicts") starts a worker too, so it may run
`BeforeAll` and `AfterAll` again.
The "Fixtures" section already defines `process` scope as once per address
space, and this flag is where that definition becomes visible. Something
that must happen exactly once in the system, a database seed or a mock
server that owns a port, belongs in neither of those places at any
concurrency.

Two things change above 1, both deliberately. stdout lands in completion
order rather than file order, since the parent writes each record the
moment a worker reports it. The per-step progress lines on stderr are held
until their own scenario finishes and are then written together, because
lines from several scenarios interleaved are lines nobody can read.
Neither changes what a record contains.

Every scenario starts with no browser
state, so a scenario never depends on what the one before it left, and any
concurrency gives the same answer. A scenario that needs login state gets
it from a fixture or a Given step its feature names.

`--concurrency` is a flag and never a config key. How many scenarios a
machine can run at once is a fact about that machine, and a committed
config file is the wrong place to keep it.

Each run uses two output channels for two readers. stdout is for scripts,
and it carries only what one asked for: under `--records`, NDJSON with one
scenario per line, each line the scenario's entry in `run.json`, written as
the scenario finishes, and under `--json`, the `run.json` document described
below. A `--records` line holds no step's `program_log_late` or
`events_late`: late lines are found when the system stops, after the
scenario's line went out, so both appear only in `run.json`. Without either flag, stdout stays empty, on a terminal or not.
`run.json` is on disk either way, and the `run` line names it.
A person and an agent both read stderr, and an agent's shell is
no terminal and reads stdout together with stderr, so a line of JSON per
scenario there by default would bury the progress lines. The same rule
holds under `--concurrency`. Text project code
writes through `console.log` or `process.stdout.write` is delivered on
stderr. That covers a step, a Before or After hook, a BeforeAll or
AfterAll, a fixture's setup and teardown, a World constructor, a step file
while it loads, and a step that keeps running after its timeout. A child
process that project code spawns with `stdio: "inherit"` writes to file
descriptor 1 directly, so its output still lands on stdout. The same split holds for `nuka do`,
whose stdout is the one step record, and for a worker process under
`--concurrency`, whose own stdout is the envelope stream the parent parses.
Project code cannot end `nuka run` or `nuka do` with `process.exit`.
In `nuka run` and `nuka do`, a call to it throws an error that names the call and its code, so the step, hook, fixture, or World constructor that made it fails, and the run goes on to its own verdict and exit code.
A call from a timer or a promise that nothing awaited throws where nothing catches it, and the next step or hook to finish fails with it.
A step that catches the error itself goes on.
A `--concurrency` worker does not hold the call: the worker ends, and the run fails with `run-incomplete`.
stderr contains the
output for a person who watches the run: a boundary before each pickle, one
line after each step, the paths written by the run, and a one-line summary.
A step's line names its outcome with the word a step record uses:
`passed`, `failed`, or `skipped`.
A failed step's line is followed by two indented lines: the first
line of its error message, without terminal color codes, and the path of
its step record (`<stateDir>/runs/<run_id>/steps/<id>`). When the message holds a
Playwright `expect(...)` line (its first line, or the line after the
message an `expect(value, message)` call was given), the lines after that
`expect(...)` line that say what was compared follow the first line: `Locator:`, `Expected:`, `Received:`, and an `Error:`
such as `element(s) not found`, at most four, each cut to 200 characters,
and none from the `Call log:`. The matcher's name alone does not tell a
wrong page from a wrong expectation; the two values do. A step that never began
has no step record and gets the error line only. Between the two, one more
line names each `used` entry whose `result` is a process that exited
nonzero: an object with a number `exitCode` other than 0 and a string
`stderr`, the shape `runCommand` returns. The line reads `used    <step>
exit <code>  <first line of stderr>`, in `used` order. When stderr is
empty, as it is for a program that prints a refusal under `--json`, the
line reads `stdout: ` and the first visible line of stdout instead; a
stdout that is JSON is shown compacted onto one line and cut at 200
characters, because a pretty-printed one starts with a bare `{`. With
nothing visible on either stream it reads `(no output)`. The error line and this line skip the header
Node writes before an uncaught error (the location it was thrown from,
that source line, and a line of carets) and take the first visible line
after it, such as `Error: Cannot find module '../dist/cli.js'`, so a
crashed Node program is named by its error. Text before the location and
a `: ` is kept. Any other text keeps its own first line. A first line that
ends in a colon, such as `init exited 1:`, only introduces what follows, so
it is joined to the next visible line once (`init exited 1: Error: ...`),
with the same header skipped there. It says why a Then claimed against an
empty stdout: the program it ran did not start, or failed, and the step
that ran it still passed, because an exit code is a result, not a failure.
A broken claim's error line is its claim line (see "Claims"), which
already carries both values and where each came from.
The text comes from the step record, so a secret in it is already
redacted. After the
summary line, stderr prints each failed scenario as a finding,
`failed\tscenario-failed\t<feature>:<line>\t<name>: <first error line>`,
followed by a `  do:` line: `nuka run <feature>:<line>`, plus `--env <name>`
naming the environment the scenario ran in whenever the run selected
environments, by `--env`, by `defaultEnvironments`, or as the environments
that declare conditions (only a run of the implicit `default` names none),
quoted for a POSIX shell where a word needs
it. In a shuffled run the line also replays what ran before the scenario
(see "Order"). These lines appear for serial and concurrent runs. Under `--json`, stderr is empty: it carries none of the lines this
paragraph and the two above it name, nor the retention line, and the
document on stdout holds the result, since an
agent's shell reads both streams as one. A warning that something went
wrong (a file that was not written, a hook or a fixture teardown that
failed, the `nuka check` errors before a refusal) is a finding with its
code: on stderr in text, and in the envelope's `findings` under `--json`.

The run's result for a machine and for an auditor is
`runs/<run_id>/run.json`, written when the run ends, after its last
step record and its run summary, for serial and concurrent runs alike. It is
the `nuka run --json` envelope (see "The envelope"), so its
`schema_version` is the envelope's, and it holds everything a reader needs
to act on the run without opening another file:

```json
{
  "schema_version": 4,
  "nukadoko": "...",
  "command": "run",
  "check": "ran",
  "verdict": "failed",
  "findings": [
    {
      "severity": "failed",
      "code": "scenario-failed",
      "file": "features/greet.feature",
      "line": 4,
      "message": "greets by name: claim broken: \"Hello, Ada!\" (from:run-greet@5.stdout as text) equal \"Hi, Ada!\" (sentence:text)",
      "do": "nuka run features/greet.feature:4"
    }
  ],
  "run_id": "run-20260801-143022-a1b2",
  "run_dir": ".nukadoko/runs/run-20260801-143022-a1b2",
  "started_at": "...",
  "finished_at": "...",
  "commit": { "sha": "<40 hex characters>", "dirty": false, "working_tree": "<40 hex characters>" },
  "environments": [{ "name": "default", "target_version": null, "base_url": "http://localhost:3000" }],
  "systems": [],
  "selection": "full",
  "counts": { "scenarios": 1, "passed": 0, "failed": 1, "stopped": 0, "not_run": 0, "controls": 0, "controls_not_run": 0 },
  "scenarios": [
    {
      "scenario_record_id": "scn-20260801-143023-c3d4",
      "feature": "features/greet.feature",
      "line": 4,
      "scenario": "greets by name",
      "environment": "default",
      "status": "failed",
      "started_at": "...",
      "finished_at": "...",
      "steps": [
        {
          "line": 5,
          "text": "I run greet with \"Ada\"",
          "step": "run-greet",
          "status": "passed",
          "step_record_id": "step-20260801-143023-e5f6",
          "record": "steps/step-20260801-143023-e5f6",
          "mutates": false,
          "observed": {
            "processes": [{ "command": ["node", "greet.js", "Ada"], "cwd": "...", "exit_code": 0, "duration_ms": 41, "env": { "inherited": true } }],
            "http": null,
            "files": null,
            "unmeasured": []
          }
        },
        {
          "line": 6,
          "text": "the output says \"Hi, Ada!\"",
          "step": "output-says",
          "status": "failed",
          "step_record_id": "step-20260801-143023-g7h8",
          "record": "steps/step-20260801-143023-g7h8",
          "mutates": false,
          "observed": { "processes": null, "http": null, "files": null, "unmeasured": [] },
          "error": { "kind": "claim_broken", "message": "claim broken: \"Hello, Ada!\" (from:run-greet@5.stdout as text) equal \"Hi, Ada!\" (sentence:text)" },
          "used": [
            {
              "step": "run-greet",
              "record": "steps/step-20260801-143023-e5f6",
              "result": { "exitCode": 0, "stdout": "Hello, Ada!\n", "stderr": "" }
            }
          ],
          "claims": [
            {
              "actual": "Hello, Ada!",
              "actual_from": "from:run-greet@5.stdout",
              "view": "text",
              "compare": "equal",
              "expected": "Hi, Ada!",
              "expected_from": "sentence:text",
              "expected_text": "\"Hi, Ada!\"",
              "outcome": "broken",
              "measured": { "step_record_id": "step-20260801-143023-e5f6", "channel": "observed.processes[0].stdout" }
            }
          ],
          "observation": "observed",
          "attempts": 1
        }
      ],
      "hooks": [],
      "do": "nuka run features/greet.feature:4",
      "role": "required",
      "claims": { "held": 0, "broken": 1 }
    }
  ],
  "table": {
    "base": null,
    "mapping_changed": null,
    "mapping_changes": null,
    "systems": [{ "system": "head", "environment": "default" }],
    "rows": [
      {
        "feature": "features/greet.feature",
        "line": 4,
        "name": "greets by name",
        "change": null,
        "conditions": [],
        "cells": [{ "system": "head", "environment": "default", "role": "required", "conditions": {}, "outcome": "fail", "line": 6, "runs": 1 }],
        "verdict": "failed",
        "reason": "a claim broke at line 6 in default"
      }
    ],
    "left_out": 0,
    "proof_runs": 2
  }
}
```

- `commit` is the commit `HEAD` named when the run started, and `dirty`
  says whether the working tree then had a change `git status --porcelain`
  reports, an untracked file included, and `working_tree` is the working
  tree then as one git tree id ("Records"). It is `null` outside a git
  repository or before the first commit. `environments` lists each
  environment the run targeted, in the order `--env` gave them (or the
  order a run without `--env` selected them), with `conditions` when the
  environment declares them, `target_version`, what that environment's version
  probe answered, `null` without one, and `base_url`, the URL of its
  system, `null` without one, so the run names the instance it
  judged and not only the commit. `base_url` is redacted like
  `target_version`; the summary's environment line names it too.
- `systems` lists each system the run started, in the order it started
  them, with what it ran, how long each phase took, and its log; it is
  empty when the tree has no program. The fields are under "Program".
- `run_dir` is the run directory, relative to the project root with `/`
  separators, so a script passes it to `nuka report` without knowing the
  state directory's layout. The paths inside run.json stay relative to
  that directory.
- `selection` is `partial` when a `:line` target or `--tag` left out a
  scenario of its file, and `full` otherwise. A partial run is a debugging result, not
  what a reviewer should read as the feature passing (see "Review").
- `tag_selection`, under `--tag` only: `expressions`, the expressions in
  the order given, and `left_out`, how many scenarios of the targeted
  files they left out.
- `order` is `{ "kind": "file" }`, or `{ "kind": "shuffled", "seed": <n> }`
  for a run under `--order shuffled`, with the seed it drew or was given
  (see "Order").
- `headed`, under `--headed` only, is `true`: the browser the run
  launched for `ctx.page()` had a window (see "A walk with a person").
- `scenarios` has one entry per scenario execution, in the order each
  finished, with the `environment` it ran in and the `role` of its cell,
  `required` or `control` (see "Verdicts"). Under `--base`, an execution
  of the base or the old system has `system` (`base` or `old`) and `row`,
  the `feature` and `line` of the head row it is a cell of, and one the
  base ran for `paths` alone, which is no cell, has `for_paths` too
  (see "Verdicts"); an old
  execution's own `feature` and `line` are the ref's, and its steps name
  no `step`, since head's vocabulary did not bind them. `counts`, the
  Allure results, the messages stream, and every summary section but the
  table read head's executions alone. Each step has its `line` in the feature file, its `text`, the
  `step` it matched (`null` when none or more than one), and its `status`.
  A step that began has a `step_record_id` (the value `nuka do --use`
  takes) and a `record`, the step record's directory, with its `mutates`
  declaration and what it `observed`. A step whose step record could not
  be read back has `record_unreadable: true` in their place, a
  `step-record-unreadable` warning names the file. A step that failed, or never began
  for a reason (`undefined`, `ambiguous`), has an `error` with the step
  record's `kind` (`null` when no step record says) and its first message.
  A failed step that read earlier results through `from` has `used`, each
  producer's step, record, and the result it read. A claim step has its
  `claims`, `observation`, and `attempts`, and a polled step's
  `settled`, the same values its step
  record holds (see "Claims"), so a broken claim is read without opening
  the step record, and its `events_read`, and `after_system_stop` on a
  claim the system's stop judged otherwise (see "A claim on a count of
  events"). A step that saw the program fail, or could not see all of
  it, has `underneath` (see "Failures underneath"): `statuses`, one entry
  per status from 500 to 599 its http.jsonl lines hold, ascending, each
  with its `count` and its `first` request (`method`, `url`, `via`, and
  `http_line`, its index in http.jsonl); `page_errors`, one entry per
  `name` its page threw (`null` for none), in the order the first of
  each arrived, with its `count` and the `first` message's first line;
  and `unseen`, what could not be judged: `http_lines`, the requests
  with no readable line (`null` when http.jsonl could not be read),
  `http_omitted`, the page's requests left out of http.jsonl (the sum of
  the record's `http_omitted`), and `page_errors`, the ones past the
  record's cap. An unhandled error is
  read from the step's `path` and is not copied. An execution that ran
  under `@expects:` tags has them as `expects`. A step with lines of the program's log that arrived
  after its record was written has `program_log_late`, and one with
  lines of the program's execution events that did has `events_late`
  (see "Program"). A result whose JSON is
  over 4096 bytes is a preview instead, with `truncated: true` and
  `result_bytes`, the whole value's size: an object keeps its top-level
  numbers, booleans, and nulls and the first 1024 characters of each
  top-level string while they fit, so a process's `exitCode` and the start
  of its `stderr` stay, and the producer's `record` holds the whole value.
  Args and a step's own
  result stay in its step record: they can be large, and the next decision
  does not need them.
- Every scenario has `claims`, the claims of its step records counted
  by outcome: `held` and `broken` always, and `unobserved`, `unjudged`,
  and `for_judgment` when there are any. A scenario in which no claim on a Then line was
  judged (held, broken, or unjudged) has `judged_by`: `judgment` when its
  Then claims are all `for-judgment` (see "Judgments"), `compat` when a
  compat step is bound in Then position, which may have judged by
  throwing or not, and `nothing` otherwise. It is read from the step
  records, not from what the lines bind, so a scenario whose Then claim
  step never ran (an earlier step failed), observed nothing, or had no
  claim to judge is named, and so is one whose Then line binds no step. A
  claim on a Given, When, or `*` line does not count, the same rule
  `scenario-without-then` applies, so a run under `--no-check` that
  runs one still names the scenario.
- `check` is `ran` when `nuka check` ran before the scenarios and found
  no error that held the run back, and `skipped` under `nuka run
  --no-check`, so a run that started past the check says so.
- A failed scenario has `do`, the command that runs it alone: the same
  command the `scenario-failed` finding's `do:` line prints. A control
  has none, since its failure is what the table reads as proof. A scenario that
  wrote its own evidence (a final screenshot, a hook's trace or attachment)
  has `evidence`, its directory under the run's `scenarios/`. A scenario
  that wrote none has no `evidence`, and its empty directory is removed
  when the run ends.
- `findings` holds every finding the run raised: each failed scenario, each
  note, and each warning (a file that was not written, a hook or a fixture teardown
  that failed, a version probe that threw), the same findings stderr prints
  in text.
- `table` is the verdict table (see "Verdicts"). `base` is `null`
  without `--base`, and under it the `ref` as given and the `commit` it
  named. `mapping_changed` is `null` without `--base`, and under it
  whether the mapping changed; `mapping_changes` says what did: the
  `files` under the features directory, by their path from the project
  root, whether the `config`'s mapping part changed, the environments
  whose `conditions` changed, and whether `default_environments` did.
  Its `unseen` says why the comparison could not see all of the mapping,
  and is empty when it could (see "Verdicts").
  `systems` lists its columns, `{ system, environment }`: `head` in each of
  the run's environments, in the run's order, then `base` and `old` in
  each environment where some row has a cell. `rows` has one row per
  selected criterion, features by path and scenarios by line, then one
  per removed criterion: its `feature`, `line`, and `name`, `change`
  (`null` without `--base`; `unchanged`, `changed`, `new`, or
  `removed` under it), `renamed_from` (`{ feature, name }` at the ref)
  for an unchanged row the ref holds under another identity, `retagged`
  (`true`) for an unchanged row whose tags differ from the ref's, the
  condition tags and `@held` it carries as `conditions`, its `@expects:`
  tags as `expects` when it has any, one cell per
  system and environment it ran in, its `verdict` (`held`, `proven`,
  `removed`, `failed`, `unproven`, or `moved`), and the `reason`, one
  sentence. A removed row has no cells, its `line` is the ref's, and
  `lines` holds its sentences at the ref. A cell has its `system`,
  `environment`, `role`, the `conditions` its role came from (each
  condition its row's tags name, with the value head's environment
  declares, `null` where it declares none), `outcome` (`pass`, `fail`,
  `broke`, `stopped`, `flaky`, or `not-run`), the `line` each but `pass`
  and `not-run` names,
  `runs`, the executions it holds, for `fail` the `claim` every run
  broke (its position among its step's claims, from 0) and `actuals`,
  the actual value it saw in each run, in run order (`{ value }`,
  `{ json_start, json_bytes }` for a value run.json cut, or `{ reason }`
  for none), and a `reason` for `not-run` and for a control that is
  `broke` because its proof round could not finish. `left_out` counts
  the selected criteria the run left out because `--env` named no
  environment that meets their conditions, 0 without `--env`.
  `proof_runs` is `--proof-runs`, what the `runs` of a control and of a
  base cell are measured against. It is the table the run summary draws.
- `flags`, present only when a head step's lines of the program's
  execution events name a flag or a head system's flags list declares
  one, has one row per flag and side: the criteria that evaluated it
  there, with their verdicts and cells, and their counts, and, with a
  list, where its side is declared (see "Execution events").
- `routes`, present only when a head system read a routes list, has one
  entry per method and route a list or a head step's `request` line
  names: its handlers, the environments whose list holds it, the
  requests head steps sent it and their statuses, and the criteria that
  sent them (see "Lists").
- `limits`, present only when the run has one, lists what the run does
  not show: each gap a green verdict does not cover, restated from the
  fields above so one list holds them. An entry has a `kind`, a
  `detail` (one sentence of Markdown, with the program's and the step's
  own words in code spans), and, as the kind needs, `feature` and
  `line` (the criterion, or the step's line), `text` (the criterion's
  name or the step's text), `environment`, `system` (the tree of a
  system's entry), and `record` (the step record to open). `do` is a
  command that closes the gap, given only when one is known to; `fix` is
  an edit that would, when no command does. The kinds, in the order the
  summary lists them:
  - `left-out`: `table.left_out` criteria `--env` left out (see
    "Verdicts").
  - `check-skipped`: the run started with `--no-check`; `do` is
    `nuka check`.
  - `control-not-proving`: a `held` row with a head control, none of
    which failed at a Then: one that passed says the switch does not reach
    what the Then checks, or the Then does not check what the switch
    changes, and one that is `broke@<line>` stopped before its Then,
    which no other place than the row's `reason` said before. `record`
    is where the first such control stopped.
  - `no-claim`: a scenario whose required execution has `judged_by`,
    once whatever its environments and repeats, unless its row is red,
    whose reason already says it stopped before a claim was judged. A
    control that broke before its Then judged none either, and that is
    its row's `control-not-proving` entry. A row with a `no-claim` entry
    gets no `control-not-proving` one, since a control of it passes
    whatever the program does.
  - `unmeasured`: a head step with `observed.unmeasured` entries, up to
    three named and the rest counted, with a `fix` when one is a
    `child_process`.
  - `after-record`: a head step with `after_step_end`,
    `program_log_late`, or `events_late`: what reached its files after
    its record was written.
  - `unrecorded-log`: a service whose log was not read, carries no trace
    ids, or tagged none of the steps' lines in time (see "Program").
  - `unrecorded-events`: a service whose execution events were not read, got no
    line, or hold lines no step record holds (see "Execution events").
  - `judgment`: a row held on a judgment (see "Judgments"), once per
    row, naming its judges: nukadoko checked that the value is the one judged, never the
    judgment.

  A step's entry is one per step, environment, and gap, citing its first
  record under `--repeat`. A late line of a head step is on that step's
  entry only; a system of the base or the old tree counts its own.
  `limits` holds no red row (its reason and the exit code say why it is
  red), no entry for a `held` row that no control or base could have
  proven (that is what `held` means, so an entry on every row would only
  repeat the word), and none for the commit, the selection, the order,
  or a walk, which the summary's condition lines and title state with
  their consequence. The routes no step requested and the flag sides no
  criterion evaluated stay in "Routes" and "Flags", whose counts they
  belong to, and a path comparison that stayed open stays in "Changed
  paths". An unchanged criterion whose path changed under `--base` is a
  finding about the change, not a gap in what the run measured, so it is
  no limit. Nothing reads `limits` back: the run summary computes the
  same list from the other fields, so a run.json an earlier build wrote,
  or one whose `limits` was edited, renders the same. A kind is renamed
  only as a breaking change, since a reader counts them across runs.
- `counts` holds `scenarios`, `passed`, `failed`, and `stopped` (the ones
  a walk stopped, 0 outside `--step`), which count the
  executions of required head cells, and `not_run`, which counts the
  required head cells that are `not-run`; `controls` counts the
  executions of head controls, proof runs included, and
  `controls_not_run` the head control cells that are `not-run`. A
  control is evidence, not a test that gates, so it is counted apart, and
  a base or an old execution is the table's to read.
- A BeforeAll or AfterAll failure is a `hook-failed` finding that names
  its environment, with a `do` that runs the same targets in it.
- `verdict` is the exit code's: it also counts a BeforeAll or AfterAll
  failure that no scenario carries, a row with no required cell, and an
  `unproven` or `moved` row, so it can be `failed` while `counts.failed`
  is 0.

Every path in `run.json` (a step's `record`, a `used` entry's `record`, a
scenario's `evidence.dir`) is relative to the run directory, the one that
holds `run.json` itself, so a run directory uploaded from CI and
downloaded somewhere else reads the same. The paths line on stderr names
the file as `run`, relative to the project root. A run that selects no scenario writes no record and no
`run.json`, and fails with `nothing-selected` (exit 1): it checked nothing,
so it is no pass. A run that was killed has none either, which is how retention
tells it from a run that ended. There is no scenario record file: a
scenario's entry in `run.json` is its record.

`--json` prints that same document on stdout as the one JSON document there,
byte for byte the file, instead of the scenario lines `--records` prints, so
a script reads the whole result with one parse. A run that selected no
scenario prints an envelope with verdict `failed` and its `nothing-selected`
finding instead. A refusal before anything
runs prints nothing on stdout, as without `--json`. stderr is unchanged.

The paths lines name what the run wrote: its step records and its run
summary. `nuka report` names the paths it writes the same way, after the
run (see "Allure results" and "Messages stream").

A scenario's own `browser` field in `run.json` (`{ "type": "firefox", "version":
"133.0" }`) names the engine and version this particular run actually
launched, read from the real `Browser` object Playwright returns, never
from `config.browserType`. The two can disagree (a step can override the
`page` fixture with a browser this run's own `ctx` never launched), and only
the measured one is trustworthy enough to record. It is absent, not set to
some default, for a run whose pickle never launched a browser at all: a
pickle whose steps never destructure `page`, `context`, or `pageAs` opens none, and this
field never names a browser that never ran.

`:12` selects one scenario, which is the iteration path: a feature's full
run costs every scenario's minutes, and getting one of them right is
usually what the next few runs are about. It is not a smaller version of
the same thing: its run summary covers only the scenarios it selected, so a
green one is a debugging result and nothing else, not what a reviewer
should read as the feature passing (see "Review"). `run.json` and the run
summary say so with `selection: partial` when the line number is given and
selects fewer scenarios than the file holds. A line that selects every
scenario of its file, as in a one-scenario feature, already gave the full
run, so `selection` is `full`.

Steps in one pickle share one context (the World semantics Cucumber users
expect): a Background that logs in hands its browser and cookies to every
later step. A failed step skips the rest of the scenario, and skipped steps
get no step record (an execution that never began must not be citable; the
scenario's entry in `run.json` is what says "skipped"). Evidence follows its natural scope:
each step's record carries that step's own http.jsonl and its own
Playwright trace alike. The trace used to span the whole shared context and
live in the scenario's own directory instead, one file, opened once at the
first step whose bag named `page` and closed once at the end. It is cut at
every step boundary now, the same laziness a step's own fixture bag
already has: a step that never destructures `page` gets no trace chunk at
all, and a step that does gets one holding only what it did. Opening the
trace for the step that actually failed is faster than scrubbing through a
whole scenario's recording for the moment things went wrong, and that is
the entire reason for the change. What a single scenario-long trace also
gave for free, a network view spanning every step at once, a step-scoped
trace does not: each step's own trace still shows that step's own
requests, so nothing about a single step's traffic is lost, only the
ability to browse every request the whole scenario made without opening
more than one file. `request` fixture traffic and the page's own traffic
now share that same step-scoped view
instead: both land on the same http.jsonl, each entry marked `via:
"request"` or `via: "page"` so a reader never has to guess which path a
call took. A call through `page.request` or `context.request` is `via:
"request"` as well: that object is Playwright's APIRequestContext on the
page and its browser context, the same kind of call as the `request`
fixture, and it does not emit the page's `request` event. Only a page's
`document`/XHR/`fetch` requests are recorded as `via: "page"` (a single
page load can pull in dozens of images, a stylesheet, and a
script bundle, and a file trying to hold all of that would stop being
something a reader opens), but nothing about the drop is silent: what got
left out lands on the step record itself, by resource type, as `http_omitted`
(see "Records").

Before a pickle runs, its steps' `from` declarations are checked against
its own step order: a required chained key whose producer is absent or
bound later fails that scenario before anything launches, since executing
it could only end in the same failure minutes later (see "Chaining
steps"). Other scenarios in the file still run: this is one scenario's
property, not the file's.

An undefined step fails the scenario naming the text that failed to match
and suggests `nuka scaffold`. An agent following the bundled skill authors
the missing typed step and submits it as a PR: the feature backlog drives
vocabulary growth.

### Order

```sh
nuka run [<feature[:line]|dir>...] --order shuffled
nuka run [<feature[:line]|dir>...] --order shuffled:<seed>
```

The scenarios of one environment run against one system, one after
another, so a scenario meets whatever the scenarios before it left in the
program: a row, an account, a switched flag, a file. A scenario that
passes only because an earlier one made what it needs, or only because
the one that spoils it runs later, passes on every run in file order. The
agent that wrote both reads a green run, and the run claims more than it
proved. `--order shuffled` runs the same selection in another order, so
such a scenario fails.

`--order` takes `file`, `shuffled`, or `shuffled:<seed>`, where the seed
is a whole number from 0 to 4294967295. `file`, the default, is the order
the targets select (see "Scenarios (the scripted path)"). `shuffled`
sorts the feature files, then the scenarios inside each file, by a key
made from the seed and each file's path or each scenario's line, and
draws the seed itself; `shuffled:<seed>` runs the order that seed names
again. A file stays whole: `--concurrency` hands out whole files in the
shuffled order, a worker runs each file's scenarios in it, and one seed
names one order at every concurrency. A shuffle that mixed the scenarios
of several files would give each worker count an order of its own. A
file tagged `@nukadoko:serial` still runs while no other file runs. Every
pass of the run, in each environment and in each `--repeat` round, runs
the same order, and the environments keep the order `--env` gives, since
each has a system of its own. Under `--base`, the base and the old system
run their cells in the order head ran the rows: a base or an old cell is
a row's comparison with its head cell, and a cell that ran after other
scenarios than head's could differ for that reason and not for the
change it compares.

The key of a scenario does not depend on what else was selected, so any
part of a selection runs in the order the whole selection gave it. A seed
names the same order in every nukadoko that reads it: the key is part of
the format, and a change to it is a breaking change with an upgrade note.

A shuffled run says its seed, drawn or given, in four places: on stderr,
`order shuffled:<seed>` before the first scenario, so a run a signal
stops, which writes no run.json, still says it; in run.json's `order`; in
the summary's `order` line; and in every command the run prints that runs
the scenarios again. A failed scenario's rerun line is where the order
matters most. A scenario that fails after another one and passes alone
passes a line that runs it alone, so in a shuffled run that line names
the scenarios that ran before it in its pass, then it, with the order and
the run's own `--env` flags, which select the same scenarios for that
pass:

```text
failed	scenario-failed	features/accounts.feature:3	nobody has signed up yet: claim broken: 1 (count of observe:names) equal 0 (sentence:count)
  do: nuka run features/accounts.feature --order shuffled:1
```

A file whose every scenario ran by then is named whole when a target
named it whole and `--tag` left none of it out, and by its lines
otherwise, so the line needs no `--tag`. Deleting targets from the
line keeps the rest in the same order, which is how a reader finds the
scenario the failed one needs, or the one that spoils it. Under
`--repeat` above 1 or `--concurrency` above 1, what ran before a
scenario is not one part of the order: an earlier round ran every
scenario, or another worker ran at the same time. The line is then the
run's own targets with `--tag`, `--order`, `--repeat`, `--concurrency`,
and its `--env` flags. A `hook-failed` line, which names the run's own
targets with `--tag`, and a `--base` row's line add the order to what
they already name. In file order, a rerun line runs the
scenario alone, as it always did.

The run does not say why a scenario failed in a shuffled order. A
failure in one order and a pass in another is what an order dependence
looks like, and also what a flaky scenario looks like. The rerun line
tells the two apart, since an order dependence fails on it again, and
nukadoko reports what ran rather than a cause it did not measure.
`--repeat` keeps one order in every round, so a round after the first
also meets what the round before it left: a scenario an earlier scenario
spoils fails from the second round on, in file order too, and its cell
reads `flaky`.

### Verdicts

A run ends in one table. A row is one criterion: one scenario, or one
Examples row of an outline. A column is one system and environment. The
system `head` is the tree the run was started in, and every run has a
column for each of its environments there; `nuka run --base <ref>` adds
the systems `base` and `old` (below). Where a row meets a column is a
cell, and each row has one verdict, which the exit code follows.

A scenario that passes in every environment shows the code does what it
says, but not that the scenario would notice if it did not. There are
two places where the answer can be seen. One is a feature behind a
switch: run the scenario where the switch is off, and a Then that fails
there shows the scenario tells the two apart. The other is the code
before the change: run a new or changed scenario against the base's
code, and a Then that fails there shows the same.

So an environment declares the switches of its program as `conditions`
(see "Program"), and a scenario names the conditions it needs with tags
on its `Feature:`, `Rule:`, `Scenario:`, or `Examples:` line, which add
up the way Gherkin tags do:

- `@with:<condition>` needs the condition on: `true`, or any value.
- `@with:<condition>=<value>` needs that value. `@with:x=true` and
  `@with:x=false` are malformed, since a value written as text is not
  the boolean the program declares: write `@with:x` or `@without:x`.
- `@without:<condition>` needs it off: `false`, or not declared.

A condition name is letters, digits, `_`, `.`, and `-`, and a value has no
whitespace and no `@`, where Gherkin would end the tag. A cell is `required` where its environment meets every
condition tag of its row, and a `control` elsewhere. A row with no
condition tag is required in every environment. A control runs like any
cell and never turns the run red: its conditions do not hold, so a Then
that fails there is evidence for the scenario, and one that passes there
is evidence of nothing. `@held` says the base already has the behaviour,
for a new or changed criterion whose behaviour did not change, such as a
scenario written for code that already works; it is kept in the row's
`conditions`, and only `--base` reads it.

```gherkin
@with:banner
Scenario: the sale banner is shown
  When the visitor opens the home page
  Then the banner reads "Sale"
```

In a run of `banner-on` (`conditions: { banner: true }`) and `banner-off`
(`{ banner: false }`), the cell in `banner-on` is required and the one in
`banner-off` is a control.

`conditions` are declarations nukadoko trusts. They decide which cells
count, and nukadoko does not check them against the program: a
declaration that does not match the program makes a cell a control where
it should be required, or required where it should be a control, and the
row's verdict is read from that. A program keeps the two the same by
deriving the program's setting from the condition, as in `env: { BANNER:
"{condition.banner}" }` (see "Placeholders"), so there is one value to
edit. Each cell of `run.json`'s table names the conditions its role came
from, and the summary's column heading shows the conditions of its
environment, so a reader sees what each column was declared to be.

A run without `--env` selects the environments `defaultEnvironments`
names, or, without it, every environment that declares `conditions`, in
the order the program lists them, and `default` when none does (see
"Environments"). An environment outside that selection, such as a
deployment target, runs when `--env` names it. Under `--env`, a scenario
no named environment meets is not run: its row is left out of the table,
`run.json`'s `table.left_out` counts it, stderr says so in one line after
the count line, `<n> criteria not run: their conditions hold in no
selected environment`, and the summary says the same as its `left-out`
entry under "What this run does not show". Naming one
environment runs what applies there, so a hook failure's `do:` line,
which names one, runs as printed. When `--env` leaves out every selected
scenario, nothing runs and the run fails with `nothing-selected`.
Its fix says which environments a run without `--env` selects in this project.
Its `do:` line is the same run without `--env` when those environments meet every selected scenario; otherwise it names `--env` with the first environment of the program that meets every one, or else one that meets some, and there is no `do:` line when no environment meets any.
`nuka check` reads the tags against
the environments a run would select (the ones `nuka check --env` names,
or the ones a run without `--env` selects), and reports three errors:

- `condition-tag-malformed`: a tag that starts `@with:` or `@without:` and
  is not one of the three forms.
- `condition-unknown`: a tag naming a condition no environment declares.
  When the switch was removed, the side that was kept decides: the tag
  goes when the code of its `@with:` side stayed, and the scenario goes
  when the code of its other side did.
- `condition-unmet`: a scenario no selected environment meets, so every
  cell of it would be a control. It is reported for the default selection
  alone, which the program chose and is expected to cover; under
  `--env`, such a scenario is left out of the run instead.

**Criteria and how they change.** `nuka run --base <ref>` compares each
selected criterion with the commit the ref names, such as the base of a
pull request. A criterion's identity is its feature file and its name. Its
content is what a person approved: its steps in order, Background steps
first, each with its effective keyword (an `And` or `But` takes the
keyword it continues), its text, its docstring, and its table; its
Examples row; its condition tags and `@held`, which decide where it
has to hold; and its `@expects:` tags, which decide what failure
underneath it accepts (see "Failures underneath"). Other tags, the name, and where it stands in the file are
not content, so a scenario renamed, moved to another file, or tagged
`@smoke` still says what it said. A tag can still change what runs (a
hook selected by a tag, a World that reads the tags), so an `unchanged`
criterion whose tags differ from the ref's is `retagged`: it keeps its
identity and its change, the row says `retagged: true`, and it runs in
the old system as a row under a changed mapping does. A name and a file
can change what runs too (a hook or a World that reads the scenario's
name or its document), so an `unchanged` criterion with `renamed_from`
runs in the old system the same way. Against the ref, a
criterion is:

- `unchanged`: the same identity and content, or the same content under
  another identity, which the row names in `renamed_from`. A rename is
  taken only where it is the one answer: a match in the same feature file
  first, then one in any file, and only where the head criterion has one
  such match and no other head criterion claims it. Otherwise the head
  criterion is `new`, so the answer never depends on the order the files
  are read in;
- `changed`: the same identity, other content;
- `new`: neither, at head;
- `removed`: at the ref, and no longer at head.

A name that repeats with differing content on both sides is left `new`
and `removed`, not paired by position. Both sides' criteria are read
whole, from every feature file under each side's features directory and
each targeted file, whatever the targets select, so a criterion's
identity, a rename, and `removed` never depend on the selection: a
`do:` line that targets one row makes the comparison the whole run made.
The targets select head's rows alone, and a run given targets calls
`removed` only a criterion of a feature file the targets name at the
ref, never one head holds in another file. A head feature file outside
the targets that does not parse holds no criteria for the comparison.
A ref feature file that does not parse is a
`base-feature-unparsed` warning, and head's criteria in it count as
`new`.

**The mapping.** The mapping is what turns a sentence into what runs:
every file under the features directory except the `.feature` files (the
step files, their helpers, support code, data), the whole config but
`stateDir`, `retention`, and `program`, and the program's `conditions` on each
environment and its `defaultEnvironments`, which decide which cells of a
criterion are required. The first two config fields left out cannot change
what a step sends or sees: one says where the records are written, the
other how many runs of them are kept. `program` goes with the code, and
only its conditions and default selection are mapping. Every other field, the browser, the
timeouts, and the env files among them, can, so a field the config gains
later is mapping too. The config is mapping as the file the user wrote:
its loaded value, with a function compared by its source text, and the
config file's own bytes with the source of `program` cut out, since a
function closes over what the file declares beside it (a constant, a
factory's argument), which neither its source text nor the value shows.
The cut is made only when that source occurs in the file exactly once;
otherwise the whole file is compared, which can only read as changed
more often, never less. A module the config file imports is not
followed, as a step file's import out of the features directory is not.
So an edit to `stateDir` or `retention` alone reads as a mapping change
too: the old system runs the unchanged rows, which costs a pass, and at
worst a row the old system cannot run reads `moved`, never a false
`held`. The mapping is compared as one
unit: the run knows only that the mapping changed or that it did not,
never which criterion a changed helper reaches. A config or program
that does not load at the ref counts as changed. Code outside the features
directory is the program's, which the base system measures. A project whose
`featuresDir` is the project root has no mapping apart from its code, and
`--base` refuses it with `base-features-at-root`.

**Systems.** `--base` adds two systems, each in a tree of its own under the
run directory, `trees/base` and `trees/old`, which the run removes when it
ends:

- `base` runs the ref's code under head's criteria and mapping. Its tree
  is a git worktree of the ref, with head's features directory and config
  copied over the ref's. The program goes with the code: the base
  tree keeps the ref's, read from the ref's config (or from the ref's
  program file, for a ref of an earlier release), and takes head's only
  when the ref has none (`program_from_head: true` on its system). The
  base system reads its environments, their conditions included, from
  that program.
- `old` runs head's code under the ref's criteria and mapping. Its tree is
  a copy of head's working tree (its tracked files and the untracked files
  git does not ignore) with the ref's features directory and config over
  head's, and it starts head's program recipe. It shows whether an approved
  sentence still means what it meant, read through the steps it was
  approved with.

Neither tree holds `node_modules` or anything else git ignores, and
nothing is installed: each tree builds its program with its own `build`
commands, and both sit inside head's project, so a package a tree's file
imports, nukadoko included, resolves to head's. A change that also changed
the dependencies builds the base against head's versions. A workspace
package, linked into `node_modules` from inside the repository, would
run head's copy as the base's code, so `--base` does not build the base
system then (below). A dependency
outside the project (a Ruby gem, a system tool) is the machine's. A
service whose code is a checkout outside the repository is the same
directory in every tree: its `build` runs once a run, in the first system
that needs it, and each system starts it in a directory and on a port of
its own. Its `commit` and `dirty` in each system's entry, and a line of
the run summary, say which code head's system and the base's both ran
(see "Services"). A system
of a tree has its directory at `systems/<environment>@base` or
`systems/<environment>@old`, and a `url` function learns which tree it
answers for (see "Program"). A tree's scenarios run in worker processes
started in the tree, at any `--concurrency`; each worker runs `nuka check`
on the tree's files first, unless `--no-check`, and a tree whose files do
not load or check leaves its cells not run, with the reason. A worker
reads the environment's env files from head's root and redacts what it
writes with head's secret set as well as with the tree's, so the ref's
config, which the old system loads, never decides that one of head's
values may print. The files a worker is handed are written in the run
directory, and name the files and keys head's secret set is built from,
never a value. A signal first stops a
tree's workers: SIGTERM, the same 5 seconds a system gets, then SIGKILL,
since a worker busy in a step cannot run its own handler. Then it stops
the tree's system as it stops head's: it stops a start at once, and gives a
running system SIGTERM and its 5 seconds (see "Program"), and the trees
are removed before nukadoko exits. It exits with 128 plus the signal's
number and writes no `run.json`, as a signal during head's pass does,
however soon a worker obeys: the cells a stopped worker left are the
signal's, not a worker's failure.

Every git command nukadoko runs against a tree runs with the repository's
hooks off (`core.hooksPath=/dev/null`), so a `post-checkout` hook never
acts on the base tree. Checkout filters, such as Git LFS or a
`.gitattributes` filter, stay on: they are how the repository makes the
files its code is. The base tree is a worktree git keeps registered while
the run lasts; the run removes it when it ends, when it fails, and on a
signal, one that comes while the trees are made included: the run waits
for git to finish the checkout, removes the trees and the registration,
and exits with 128 plus the signal's number. A run killed with SIGKILL cannot, so the next `nuka run --base`
and `nuka clean` remove each registration whose directory is under the
state directory's `runs/` and no longer exists, and touch no other.

A row needs a system only where it can change the verdict, and only once
head passed:

- A `new` or `changed` row runs in the base system in each environment
  where its head cell is required and passed, unless a head control
  already proves it. A row tagged `@held` always runs there, since only
  the base can show the base has the behaviour.
- An `unchanged` row runs in the old system when the mapping changed or
  the row is retagged or renamed, at the line the ref's feature file gives it. Which
  environments is the ref's mapping too: the ones the ref's program
  selects (its `defaultEnvironments`, or every environment that declares
  `conditions`, or the run's `--env` names), and in each the role the
  conditions the ref gives it decide, so the row runs where it is
  required at the ref, with head's recipe of the environment of that
  name. An environment the ref requires that head's program no
  longer has is an old cell `·` with the reason, and the row is `moved`.
  When the ref has no program, the old system's environments are
  head's.
- A row whose required head cell did not pass runs in neither.

Paths are the one exception, since a code change under criteria that did
not change is what a person most needs to see before it is turned on for
everyone, and no cell shows it.
Where head's program and the base's both name `{events}` for an
environment, the base system also runs, once, each row whose head cell
there is required and ran, a failed one included, that no base cell runs,
so that `run.json`'s `paths` compares it (see "Execution events").
Such an execution is no cell: it gets no proof runs, the table and the
verdicts never read it, and the table is the same, byte for byte, as it is
without it.
It is a `scenarios` entry with `for_paths`, which says what it came to
in a cell's words: `outcome`, and the `line` of one that did not pass.
Its scenario line on stderr ends with `(for paths)`.
It costs about one more pass of head's rows at the base, and a base whose
program names no `{events}` runs none of them, since its system has
no path to compare.
The base tree is made for this alone too: when no selected row is `new`
or `changed` and head's program names `{events}` in an
environment of the run, the run still checks out the base and starts its
system in each such environment, so a refactor, whose criteria all stay
`unchanged`, gets its paths compared.
That is the cost of one more system per environment, its build and its
start included, on a run that without `{events}` would run head alone.
Head's program decides, since the base's is read only from the
tree: a base whose program names no `{events}` then makes the tree
and runs nothing in it.

**Cells.** A cell is what its executions came to:

| cell | its executions |
| --- | --- |
| `pass` | every one passed |
| `fail@<line>` | every one stopped at the same claim, broken at that line in Then position |
| `broke@<line>` | every one stopped at that line before a claim there was judged: a Given or When that threw, a compat step or a step with `run` in Then position whose assertion failed, a line no step matches, or a claim nukadoko could not judge; or, at the scenario's line, the same hook failed in every one, and `reason` names it and when it ran, since an After hook fails after the claims were judged; or every one, whatever it came to, has a claim on a count of execution events at that line that the system's stop judged otherwise, with the `reason` `a claim at line <n> was judged before every execution event it counts had arrived` (see "A claim on a count of events"); or every one passed, and the program failed underneath the step at that line in a way no `@expects:` tag of the scenario names, and `reason` names the failure (see "Failures underneath") |
| `stopped@<line>` | a person stopped the walk (`nuka run --step`) at that line, so the steps after it did not run; the row is `failed`, since nothing shows the criterion holds |
| `flaky@<line>` | they disagree (two that broke two claims of one line disagree too, as do two that two hooks failed); the line is the first one's that did not pass |
| `·` | none ran, and `reason` says why: the program did not start for its system, a BeforeAll failed, a tree's files did not load, or `--base` did not build the system (below) |

Only a Then proves. A When that errors where the behaviour is absent says
nothing about whether the Then can tell the difference, so it is
`broke`, never `fail`. Only a claim proves, too: a compat step or a step
with `run` bound in Then position judges no claim, so its failed
assertion is `broke`, and a compat suite's criteria are `held` or
`failed`, never `proven`, until their Thens become claim steps (see
"Claims"). Under `--base`, a `new` or `changed` one is `unproven`
for the same reason, unless it is tagged `@held` and passes at the base,
and its reason says that its Then judges no claim, whatever the base
did. An old cell's line is in the ref's feature file, which the old
system runs.

A required head cell runs once, or `--repeat` times, and a base or an
old cell once. A cell where the behaviour is absent (a head control, or a
base cell) that failed at a Then line runs again, in the same pass and
the same system, until it has broken the same claim at that line
`--proof-runs` times (2 by default), or until a run disagrees, which
makes it `flaky`. One failure could be the program being slow once, and
proof is the one verdict that reads a failure as good news, so it is the
one that needs the failure repeated. Runs agree when they broke the same
claim, by its position in the step, at the same line: two claims broken
at one line are two reasons, and only one of them can be the switch.
Agreement does not need the same value, since a value that legitimately
differs between runs, such as a generated id or a timestamp, would make
every proof flaky; the cell's `actuals` keeps each run's value, so a
reader sees 503 against 404 and weighs it. A cell that passed or broke is
not run again. Each proof run is a `proof run <k>/<n>` line on stderr,
apart from the numbered scenario lines, and a control's own scenario line
ends with `(control)`; a tree's scenario lines start with
`base <environment>` or `old <environment>`, and a tree whose cells do
not run says why on a line of its own,
`<system> <environment>  not run: <reason>`.

Under `--concurrency`, each proof round runs in a worker of its own,
which runs `BeforeAll` and `AfterAll` again. What goes wrong in a round
(one of those hooks fails, or the worker exits without a record of a
cell it was given) is its cells' and not the run's: each control cell of
the round is `broke` at the scenario's line, with the reason, the rounds
in that environment stop, and a `proof-run-incomplete` warning says what
happened. A proof that could not finish proves nothing, so the row reads
as one no control proves: `held` without `--base`, and under `--base`
a `new` or `changed` row runs in the base system, as any row no
control proves does. The warning itself never turns the run red.

**Verdicts.** A row is one of six words. Three are green:

- `held`: every required head cell is `pass`, no control proves it, and
  nothing more is asked of it: under `--base`, it is `unchanged` and
  the mapping did not change, or it passed in the old system too, or it is
  a `new` or `changed` row tagged `@held` that passed at the base.
- `proven`: every required head cell is `pass`, and a cell where its
  behaviour is absent is `fail` in `--proof-runs` runs or more: a control,
  or, for a `new` or `changed` row, its base cell. Under `--base`, an
  `unchanged` row a control proves is `proven` as it is without
  `--base`, unless it is `moved`, since the base answers whether its
  meaning moved, not whether its Then tells the behaviour apart. A row
  tagged `@held` that is proven this way says the tag is not needed.
- `removed`: the ref holds the criterion and head does not. The row has
  no cells and quotes the sentences the ref had, so a reader sees what
  was dropped.

Three are red:

- `failed`: a required head cell is not `pass`, or the row has no
  required cell, which only a run under `--no-check` without `--env`
  reaches, since `nuka check` reports `condition-unmet`. Such a row has
  a `criterion-without-required-cell` finding, whose `do:` line runs the
  scenario in an environment of the program that meets it, or runs
  `nuka check` on its file when none does.
  When a required head cell is not `pass`, the reason names the first
  such cell, with every other required environment whose cell came to the
  same thing, and ends with the required environments that passed:
  `a claim broke at line 5 in tokyo, and passes in utc, where it is
  required too`. Each of those cells was required, so the criterion was
  declared to hold in all of them, and a pass beside a failure is the
  shape a defect that depends on the environment leaves, such as a time
  zone or a pinned clock (see "Out of scope"). The reason names no cause:
  environments can differ in more than their conditions, and what was
  measured is only that the cells differ.
- `unproven`: a `new` or `changed` row passes at head, and nothing shows
  a Then failing where its behaviour is absent: its base cells passed,
  broke, were flaky, failed in fewer than `--proof-runs` runs, or did not
  run, and no control proves it. A row tagged `@held` whose base cell is
  not `pass` is `unproven` too, unless a cell where its behaviour is
  absent proves it.
- `moved`: an `unchanged` row passes at head, the mapping changed or the
  row is retagged or renamed, and the old system did not pass it: the approved sentence, read through the
  approved steps, no longer holds against head's code, so its meaning
  moved under it. An old cell that did not run, because the ref's mapping
  does not load or check against head, makes the row `moved` with that
  reason, since nothing shows the sentence still means what it meant.

An `unproven` row has a `criterion-unproven` finding and a `moved` row a
`criterion-moved` finding, on stderr after the count line and in
`run.json`'s findings, each with the row's reason. Their `do:` line is
`nuka run <file>:<line> --base <commit>`, with the run's `--env` flags, which
judges the row again against the same base. It names the full hash of the
commit the ref resolved to, not the ref as given, since a branch or `HEAD`
can move before the line runs, and the line would then compare the row
with another commit, or with itself.

**What `--base` does not support yet.** Some shapes keep a tree from
holding the mix its system names. They are read from both sides before
either tree is made, and a system one of them reaches is not built: each
of its cells is `·` with the reason, and the finding of a row that turns
red has a `do:` line that runs the row without `--base`, and a `fix:`
line when an edit lets `--base` build the system. Where a shape hides
part of the mapping from the comparison, the mapping counts as changed
and `mapping_changes.unseen` says why, so an `unchanged` row needs the
old system, which is not built, and is `moved`: it is never `held` on a
comparison that could not see the mapping. One line per shape:

- A symbolic link at the features directory, in a directory above it,
  under it, or at the config file, on either side: both systems, and it
  hides the mapping. The fix replaces the link with the files it points to.
- A selected feature file outside the features directory, which only a
  target on the command line selects: both systems, and it hides the
  mapping, since step files beside it are not compared. The fix moves it
  under the features directory.
- A workspace package: a package under the project's or the repository
  top's `node_modules` that is a symbolic link to a directory inside the
  repository with no `node_modules` in its path. The base system alone,
  which would run head's copy as the base's code.
- A submodule on either side, or a directory in head's working tree that
  holds a repository of its own: both systems, and it hides the mapping
  when it is under the features directory. The state directory, where
  the run makes its own trees, is not read as head's working tree, so it
  needs no entry in `.gitignore`.

Without `--base` no change is known, so a row is `held`, `proven`, or
`failed`. The exit code is 1 when a row is red, or when the run failed
outside every scenario (a hook, a system, a worker): a `BeforeAll` or
`AfterAll` that fails in an environment's pass fails the run at any
`--concurrency`, and one that fails in a proof round's worker does not.
A `held` row whose control passed is the one to read: the switch does
not reach what the Then checks, or the Then does not check what the
switch changes. The stderr count line counts the required head cells
alone: their executions, and the cells that did not run. A run with a
control adds `<n> control runs, <k> not run` after it, which counts the
controls the same way, and `criteria: <held> held, <proven> proven,
<failed> failed`, a line every run under `--base` has too, with the
`unproven`, `moved`, and `removed` counts after them, and so does a run
in which a failure underneath turned a passed execution's cell `broke`. A run with a
limit adds `limits: <n> <kind>, ... (run.json limits)` after the findings
that follow those lines, counting `run.json`'s `limits` by kind in the
summary's order.

Some changes cannot reach `proven`. A fix for an intermittent bug passes
at the base too, often enough, so no Then fails there in every run. A
first criterion for behaviour the base never had and no switch turns off
proves only through a base cell, which needs the base to run. A refactor
of step files changes the mapping, so every unchanged row then depends on
the old system: when the ref's steps no longer load against head's code,
every such row is `moved`, and the reason says why.

The table is `run.json`'s `table`, and the run summary opens with it:
under `--base` a line that names what was compared, then a row per
criterion, a column per system and environment, a head column headed with
the conditions its environment declares, and under it one line for each
red row that says why, with where its execution stopped. `nuka run`'s
exit code is the gate, and a control never turns it red. The Allure
results keep each control with the status it ran to, marked as a
control, so a control that failed is a failed result there by design;
the messages stream leaves the controls out (see "Allure results" and
"Messages stream"). Both carry head's executions alone, so they show
scenario outcomes, not the verdict table: an `unproven` or `moved`
row is red while every execution at head passed, and so is a `failed`
row whose execution passed over a failure underneath. A CI job gates on the
exit code, never on a JUnit report built from the stream.

`--base` names a commit-ish git resolves in the project's repository:
a branch, a tag, a remote-tracking name such as `origin/main`, or a
commit. It is refused before anything runs when the project is not in a
git repository (`base-outside-git`), when the ref names no commit
(`base-ref-unknown`), or when git fails (`base-git-failed`). In a shallow
clone that lacks the commit, the refusal is `base-shallow`, and its `do`
is the `git fetch` that gets it: a full commit hash is fetched by itself,
`origin/main` fetches `main` into `refs/remotes/origin/main`, a branch
name is fetched from `origin` under its own name, and a full `refs/` name
under the same name. A server fetches a commit only by its full hash, so
an abbreviated hash, or a revision expression such as `main~2`, gets
`git fetch --unshallow origin`, which fetches the whole history.

### Failures underneath

A step can pass while the program fails beneath it: claims that held
over a page that answered 500 say nothing about the criterion. So an
execution that passed is `broke@<line>` in its cell (see "Verdicts")
when one of its steps saw the program fail in a way no `@expects:` tag
of its scenario names, at that step's line, and the cell's `reason`
names the failure. A failure is one of three things,
each the failing party's own statement, which nukadoko copies and never
infers:

- a response with a status from 500 to 599 on a line of the step's
  http.jsonl, from any origin: the server chose that status to say it
  failed. A 4xx is the program answering a client as designed, and is
  not judged.
- an error the page threw that nothing caught (`page_events.page_errors`,
  see "Records"), named by its `name`, such as `TypeError`. A caught
  error, a `console.error`, and a request that failed are not one.
- an `error` the program reported in its execution events with
  `handled: false`, an entry of the step's `path` (see "Execution
  events"). An error with `handled: true` is the program going on.

A scenario that causes such a failure on purpose names it with a tag on
its `Feature:`, `Rule:`, `Scenario:`, or `Examples:` line, which add up
the way Gherkin tags do:

- `@expects:status=<500-599>` accepts one status, such as
  `@expects:status=503`. There is no range and no class such as `5xx`:
  a run judges no other status, and one tag names one status.
- `@expects:page-error=<name>` accepts an error the page threw by its
  name, such as `@expects:page-error=TypeError`. A thrown value that is
  not an `Error`, or one whose name is empty, has no name, and no tag
  accepts it.
- `@expects:error=<class>` accepts an error the program reported with
  `handled: false` by its class, such as
  `@expects:error=Payments::CardDeclined`.

A value has no whitespace and no `@`, as a condition's. The tags are
content: under `--base`, adding, removing, or changing one makes the
criterion `changed`, since a criterion that starts accepting a failure
is one a person approves again. A row keeps the tags that read in
`expects`, and the summary shows them beside its condition tags.

```gherkin
@expects:status=503
Scenario: the maintenance page
  When the visitor opens the home page during maintenance
  Then the page reads "Back soon"
```

Only a pass moves. A `fail` is already the first failure that counts,
and where the behaviour is absent it is the proof: a control or a base
cell that failed at a Then still proves, whatever was underneath it. A
`broke` or `stopped` execution stays what it was. The rule is the same
in every system: a head control that passed over an unnamed failure is
`broke`, which proves nothing, as its pass did not; a base cell of a
`@held` row no longer passes, so the row is `unproven`; an old
execution runs under the ref's tags, so an old cell that is `broke`
makes its row `moved`. A claim judged too early (see "A claim on a count
of events") is judged first, and its cell is `broke` at that claim's
line.

The step's status does not change, and neither does the scenario's: the
step record holds what the step measured, and the stderr scenario line
and `counts.passed` count the execution as passed. The table is where
the run says it. The cell's `reason` names the step's line and the
failure by what a tag would name, and for a status the request's method
and path, as in `the step at line 4 got a 500 response to GET /broken,
which no @expects tag of the scenario names`; never a count, a host, a
port, or a query string, which a page may vary to defeat a cache, so two
runs that failed the same way agree. The run raises one
`unexpected-failure` per scenario and environment: it names every
failure no tag names under the first step that has one (the first
request's whole URL and its line of http.jsonl, the first line of the
page error's message, the count of the program's lines), the step
record, and a `fix:` line that spells the tags that would accept them.
In such a run the `criteria:` line follows the count line, since the
count of passed executions cannot tell it, and the summary's line under
the red row names the same failures. Each step's failures are its
`underneath` in `run.json` (see "Scenarios (the scripted path)").

What could not be seen is never a failure. A line of http.jsonl that
was not written or does not parse, an http.jsonl that could not be
read, and page errors past a record's cap of 100 are counted in the
step's `underneath.unseen` and listed as its `unmeasured` limit; a line
of the trace that may be any line (`maybe`) counts as no error. A
page's request that http.jsonl leaves out, such as a script or an
image, is counted there as `http_omitted`, with no status, and is not
listed as a limit, since nearly every page loads one. A tag
that matched nothing, in every execution of a cell that passed, where
the run saw everything of its kind (every line of http.jsonl, with no
page request left out of it, a browser
whose page errors were all kept, the program's events with no `maybe`
line and no trace left open, such as by a job that never performed), gets an `expects-unseen` note: a tag left in place after its
failure stopped happening accepts that failure in every later run.
`nuka check` reports a tag that does not read as
`expects-tag-malformed`, an error, and an `@expects:error=` tag where no
system the run would start reads execution events as `expects-unread`, a
warning, since the tag can never match there.

Not judged, in this version: a page error between one step's end and the
next step's start, and one while a hook runs, since the browser's errors
are collected per step; an error in a hook's trace, which no step's
`path` holds; a 5xx on a request a Before or After hook sends with
`ctx.request()`, whose line lands in the scenario's own http.jsonl,
which no step's `underneath` reads; and a 5xx on a request http.jsonl
does not record, such as a script, a stylesheet, an image, or a font a
page loads (only a page's `document`, XHR, and `fetch` requests are
recorded; see "Running"). A failure there leaves the cell as it was.

### Judgments

Some criteria no compare can decide: whether a greeting is friendly to a
first-time visitor, whether an error message tells the reader what to do
next, whether a page reads as finished. A Then that states one asks for a
judgment: a claim with `compare: "judged-as"`, whose actual is the value
to judge and whose expected is the quality the sentence names, from a
capture or from the pattern's fixed words.

```ruby
class GreetingReadsAs < Nukadoko::Step
  pattern "the greeting reads as {quality:string}"
  args do
    string :quality
    field :stdout, RunGreet.returns[:stdout]
  end
  from stdout: [RunGreet, :stdout]
  claims [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }]
end
```

```ts
export default defineStep({
  pattern: "the greeting reads as {quality:string}",
  args: z.object({ quality: z.string(), stdout: runGreet.returns.shape.stdout }),
  from: { stdout: [runGreet, "stdout"] },
  claims: [{ actual: "stdout", view: "text", compare: "judged-as", expected: "quality" }],
});
```

The run reads the value and judges nothing. The claim's outcome is
`for-judgment`: the step passes on it, it is never counted as `held`,
and run.json records the value with `value_digest`, the sha256 of its
JSON with each object's keys sorted, of the value as the step record
holds it (redacted). A judge reads that value after the run, against the
sentence, and records a judgment with `nuka judge`: `meets` or `misses`,
a name (`--by`), and one sentence (`--because`). The next run reads the
criterion against it. nukadoko checks two things, both exactly: that the
judgment cites a value a run's records hold, by its digest, and whether
the value this run read is that value. It never checks the judgment
itself, and it never checks who made it: `--by` is a name, and the
commit that adds the judgment, with its review, is the record of who
judged.

The judge is not the agent that wrote the change. That agent read the
sentence while it wrote the code, so its reading of the value is the
reading the code was written to satisfy. A second agent, given only the
sentence and the value, or a person, judges what a reader would see.

**What a judgment can cite.** Only a value nukadoko measured: one a
channel of a step record holds (a response, a process's output, a file),
read through `view` and `at`, or the ARIA snapshot
nukadoko takes when observe returns a locator or a page. A value step
code computed is the code's word, so a judgment of it would judge the
code's arithmetic rather than what ran, and the read is `uncitable`. On
a page, the snapshot is the value: a change to how the page looks that
keeps its roles, names, and text keeps the judgment, and the judged
view, the screenshot and ARIA snapshot the step takes right after the
reading (see "What the pages showed"), is what the judge looks at beside
it. A judged value under `poll` holds the poll only when two readings in
a row read the same value, so the value judged is one the page settled
on.

`defineStep` refuses `judged-as` inside `each` (a judgment cites one
value, not one of many items), with `count` (a count is a number a
compare decides), with an expected value from `from` or observe (a
reader of the feature has to see what was asked), and with
`expected_view`.

**Where judgments live.** One file per feature file,
`judgments/<feature path>.json` at the project root
(`judgments/features/greeting.feature.json` for
`features/greeting.feature`), outside the features directory so the
features stay the criteria and the judgments their review, and outside
the state directory so retention never removes one. The file is
committed. An entry names the criterion, the Then's text, the claim's
index, the quality, the value and its digest, the verdict, the reason,
the judge's name, the run and the commit it judged, and when. Judging
the same value again replaces its entry; judging another value of the
same claim adds one beside it, so a value that comes back (a text that
changed and changed back) finds its judgment again.

**The judgment column.** A row whose required head cells all passed and
read a value for a judgment gains `judgment`, beside its verdict and
never folded into it: `state`, `reason`, and `reads`, one per value with
its line, Then, claim, environment, quality, `value_from`,
`value_digest`, `measured`, `record`, its own state, and the judgment
it cites. A judged Then compares nothing, so it passes in a control and
at the base alike: folded into the verdict, a criterion whose only Then
is judged could never be proven, and a judgment could turn a row green
that no comparison held. The states, in the order a row's state is
chosen from its reads:

- `misses`: a judgment cites this value and says it misses the sentence.
- `uncitable`: no channel of a step record holds the value, so no
  judgment can cite it. The step has to read the value from one.
- `stale`: every judgment of this claim cites a value this run did not
  read, so none covers what ran. The reason names where the value
  differs from the latest judged one. A value one environment reads
  beside a judged value another reads is `pending`, not stale: it is a
  value of its own to judge.
- `pending`: no judgment cites the value.
- `judged`: a judgment cites each value and says it meets the sentence.

A row whose state is anything but `judged` is a `judgment-<state>`
finding (failed), with the reason and, but for `uncitable`, a `do:` that
shows the value to judge, and the run exits 1. So does a judgment file
that does not read (`judgments-unread`). A row whose head did not pass
has no judgment: what it read is not the criterion holding, and its
verdict is red already.

**Under `--base`.** A scenario whose Then claims are only `judged-as`
has `judged_by: "judgment"`. Its row is never `unproven`: no base or
control could break a claim that compares nothing, so a new or changed
one is `held`, its reason says its judgment decides it, and the base
system does not run it (unless it is `@held`). It is no `no-claim` limit
and no `control-not-proving` one. A row held on a judgment is a
`judgment` limit instead: what stands on the judge's word. Under
`--base`, `table.judgments_changed` lists the judgment files that differ
from the base's, so a reviewer sees which judgments the change brings,
and the summary says so in one line.

A change that adds the judgment of its own output is a change judging
itself, the same as a change that rewrites the Then that judges it. The
old system keeps an unchanged criterion under the ref's Thens, and it
cannot do the same for a judgment: a new criterion has no judgment at
the base to keep. So under `--base` each judgment a read cites carries
`in_base`: `true` when the base's judgment file of the feature already
held that very entry (the same criterion, Then, claim, value digest,
verdict, judge, reason, and time), `false` when the change brought it,
a judgment made again included. A row whose judgment came with the
change says so in its `judgment` limit, `stands on a judgment by <name>
that this change added`, so a reviewer reads first the criteria the
change both made and judged. It is a comparison of two files, never a
reading of who judged. `in_base` is absent without `--base`, and on the
reads of a feature whose judgment file at the base could not be read.
A feature file moved in the change is looked up at the base by its new
path, so the judgments that moved with it read as added.

### Single steps (the agent path)

```sh
nuka do create-project --args '{"name":"acme"}' [--env <name>]
nuka do archive-project --use step-20260801-143022-a1b2
```

Executes one typed step and prints its step record to stdout (exit 0 on ok, 1 on
failed). Text the step, its fixtures, or a step file writes through
`console.log` or `process.stdout.write` is delivered on stderr, so that
record stays one JSON value. This is the adaptive loop: the agent
reads the validated result and decides the next call. The agent can only choose which step to call with
which args; it cannot choose what gets recorded. There is deliberately no
grouping label on `do`: ad-hoc sequences are working records, not evidence.
Anything worth attesting to is expressed as a scenario and proven by
`nuka run` (see Self-healing).

`--use <step-record-id>` (repeatable) supplies the step's `from` keys from an
earlier execution instead of the chain a scenario would have provided (see
"Chaining steps"). The upstream step's name is not written on the command
line because the step record already carries it: nukadoko reads which step
that record belongs to, finds the `from` entries pointing at it, and takes
the named keys out of its stored `result`. A step record for a step this
one does not declare a `from` on is an error rather than a silent no-op, as
is a step record whose execution failed: a failed step never produced a
validated result to read. `--args` still wins over `--use` for the same
key, the same way a pattern capture wins inside a scenario. The id is
looked up under `do/` first and then in each run's `steps/`, so a step
record from a `nuka do` call and one from a `nuka run` both resolve. The
record ids actually drawn from land in this execution's own `used`, so a chain
assembled by hand across several `do` calls is as traceable afterwards as
one a scenario drove.

A claim step's `events` keys (see "A claim on a count of events") take a
step record the same way.
A step record whose step a key's `of` names supplies that key's
execution events, and the claim counts the lines the record kept: each
service's `events.<service>.jsonl` and `events-late.<service>.jsonl`,
with each service's copy of its file for the kinds that service's
program reported.
The reading's `of` names the record, and the claim's `actual_from`
names the producer as `<step>@<step record id>`.
Two step records for one key are refused, since a claim counts the
events of one execution, and a key no `--use` supplies leaves its claims
`unjudged`, naming the key's `of`.
A reading of a record has no window: the lines no step owns that the
producer's slice saw widen each count, and the ones that came after it
are not read.
Before `nuka do` stops its system, it waits up to 10 seconds while the
step's own execution events may still become whole (a request with no
line yet, a job not yet performed), since no later step's timing can
change there.
The record keeps what the step's slice read; what arrives meanwhile is
in `events-late.<service>.jsonl`, and `events_late` in the record says,
per service, whether every such line is there, so a later `--use` knows
whether its reading can be whole.
A system whose program has written no line is not waited for.

A claim step's `files` keys (see "Files an earlier step changed") take a
step record the same way: the record whose step a key's `of` names
supplies its `observed.processes`, and the claim's `actual_from` names
the producer as `<step>@<step record id>`. Two step records for one key
are refused, and a key no `--use` supplies leaves its claims `unjudged`,
naming the key's `of`.

What crosses with `--use` is the value itself, not a guarantee that
whatever it names is still there: a path an upstream step returned can
point at a resource a fixture owns, and that fixture may already have torn
down by the time a later `--use` call reads the path back, since one
execution is the whole of a fixture's scope under `do` (see "Fixtures").
Whether a returned value names something a fixture will tear down is not
visible from the schema or from the step's own code, so this is not a
mistake `check` can catch before the run does.

A step that passes under `do` has not thereby been shown to pass under
`run`. `do` gives every execution its own browser and its own everything
else; a scenario gives one context to all of its steps, so the second one
meets whatever the first left behind (already signed in, on a different
page, a dialog still open). The two questions are different and neither
answer substitutes for the other: `do` asks whether the step works, `run`
asks whether it works there. Nothing carries across `do` calls, login
state included: a step that needs it gets it from a fixture. This lands hardest on a step
whose own setup is a no-op the second time it runs, and the fix is in the
feature rather than in the engine: establish the state once, in the step
whose name says it does, instead of once per step.

### State that cannot be repeated

Everything above starts from nothing. `nuka do` gives each execution its
own browser and its own everything else, which is what makes one call
readable on its own, and what makes exploring expensive: the twentieth
thing you want to try has nineteen things in front of it. For reads that
is only slow. For work that cannot be repeated, an account that opens
once or an invoice that would be issued twice, it is not possible at all.

nukadoko does not hold a system open for that. An agent's host can already
run a Playwright MCP server, which keeps one browser open across calls and
lets the agent act on whatever page the last call left. The nukadoko
skill sends an agent there for a browser app whose state cannot be
repeated, and says how to tell whether that server is connected. A
process of nukadoko's own doing the same thing would add a second browser
to manage, a socket holding live credentials, and an idle timeout, and
buy nothing the host's server does not already do.

Nothing that server does is evidence. It writes no step record and no
`run.json`, and the run summary a reviewer reads is built from `run.json`
(see "Review"), so the path from an exploration to that
summary runs through a feature someone wrote and a real `nuka run`, or it
does not exist. A system thirty calls deep is not reproducible, by anyone,
which is why what comes out of an exploration is a scenario written from
it, checked with `nuka check`, and run again from nothing.

### A walk with a person

```sh
nuka run features/checkout.feature:12 --step      # in the background
nuka step wait
nuka step next 1 --walk 1
nuka step stop 2 --walk 1
```

A person who reviews a scenario with an agent beside them wants to see
each step while its system is still there: the page it left, the program
it talked to, the fixtures it set up. `nuka run --step` runs one scenario
and pauses after each step, once its AfterStep hooks ran and its step
record was written, with the system, the browser, and the fixtures still
open, until the pause is answered. Another command answers it: `nuka step
next <n> --walk <w>` runs the next step, and `nuka step stop <n> --walk
<w>` ends the walk there. That answer is the only input a walk takes, and only between two
steps the feature names, so the previous section still holds: nothing
outside the scenario drives the system through nukadoko, and a walk has no
socket and no idle timeout.

A walk is one execution of one scenario: one `<file>:<line>`, or a file
that holds one scenario, in one environment, with no `--repeat` above 1
and no `--base`. A wider selection is refused with
`step-needs-one-scenario`, so that a stop has one meaning and the pause
number is the step number. One walk runs at a time in a project; a second
`nuka run --step` is refused with `walk-in-progress`.

A person who wants to watch the browser asks for it before the walk
starts: `nuka run --step --headed` launches the browser nukadoko opens
for `ctx.page()` with a window, `headless: false` over whatever the
config's `browser` says. A walk cannot switch a browser that already
launched headless, and starting the walk again to get a window runs every
step before the pause again, the steps that write included, so the
choice is made at the start. Every command a walk prints to start it
again keeps `--headed`. The flag is not tied to `--step`: a whole run
can be watched too, and it judges as any run does. A browser a fixture
or a step launches itself is its own, and the flag does not reach it.
On a system whose windows need a named display (Linux and the other X11
or Wayland systems), a run under `--headed` with neither `DISPLAY` nor
`WAYLAND_DISPLAY` set is refused with `headed-no-display` before
anything runs, since its first page would otherwise fail after the steps
before it wrote. A display that is named but cannot be opened is
Playwright's to report, at the first step that opens a page.

The two commands meet through files in the state directory, each with
one writer. `walk.lock/` holds one file per walk that took the lock,
named by the walk's number, and the highest number holds it: the run's
pid while the walk is live, and `released` once it ended. A run takes
the lock by creating the next number, only when it does not exist and
with its pid already in it, so of two runs that find the same holder dead
or released, one creates it and the other is refused; a run that then
finds a number above its own gives way. A file below the highest is
removed by the run that took over from it, so a crash at any point
leaves a dead pid on top, which the next run takes over. `walk.json` holds
the walk's state (`starting`, `running`, `paused`, or `ended`), and only
the run writes it, whole, renamed into place. Only a missing `walk.json`
means no walk: a `nuka step` call reads through one it cannot read (on
Windows a read can meet the file while the run renames over it) until
its `--timeout`, and then refuses with `unexpected-error`, naming the
file. An answer is
`<run_dir>/answers/<n>.json`, which `nuka step` creates only when it does
not exist and never rewrites, and which the run looks for every 100 ms.
Because the file name is the pause, an answer can only move the pause the
person was shown. An answer also names its walk with `--walk`, the number
each pause prints, so the same command run again once a later walk has
started is refused with `walk-not-current`, which names the walk there
is, and moves nothing. A call made twice writes nothing the second time: the
same answer again prints what followed it, another answer to that pause
is refused with `pause-answered`, and an answer to a pause the walk is
not at, or that an ended walk never reached, with `pause-not-current`.
Each of these refusals names `nuka step wait --walk <n>`, which reports
that walk wherever it stands, its end included. `nuka step wait` waits until the walk
pauses or ends, and answers nothing. Without `--walk`, a wait is about
the newest walk until a `nuka step` call has printed how that walk
ended, so a walk that ended before anyone looked (a refusal, a signal, a
kill) is still reported once; after that, a wait waits for the next walk,
and is refused with `walk-not-found`, naming the last walk and how it
ended, when none starts. `nuka step` keeps that fact as
`walks-reported/<n>` in the state directory, an empty file it creates
once and only it writes. With `--walk <n>`, a wait reports walk n
whatever was reported before. Each `nuka step` call waits at
most `--timeout` seconds (default 90, under the two minutes a host gives
a foreground command); after that it prints the walk as `starting`, when
its run has not begun the scenario, or `running`, with the same call as
its `do`.

At each pause the run writes, under `<run_dir>/pauses/<n>/`, a screenshot
and an ARIA snapshot of each open page of each browser context the
scenario launched (`page.png` and `page.aria.yml`, `page-2.*` for a
second page, `page.<name>.*` for a `pageAs` context); a browser a fixture
launched itself is not viewed. The views are taken after the step's
record was written, so they are never in it. The screenshot keeps the
caret (`caret: "initial"`): Playwright's default hides it by setting the
focused field's style, which the next step would then read. A Chrome
DevTools Protocol endpoint for the person's own browser was measured and
refused: a second client on it could click in the page the run reads
next, with the fixtures' sign-in and no authentication, and only
Chromium has one. What a page sends while the walk waits (a page that
polls, an EventSource) is not the paused step's work, so it is written to
`pauses/<n>/http.jsonl`, and neither the step's `http.jsonl` nor its
`after_step_end` counts it.

An ARIA snapshot holds what each field holds, a password field's value
included. The run redacts every loaded secret from it, and from each
view's URL and title, as in any record, so a value a step typed from an
env file reads `{{secret.NAME}}`; a value that is no loaded secret is
written as the page holds it. The screenshot covers with a black box
each part of the page that shows a loaded secret, as text or as the value
of an input or a textarea, in every frame, as the final screenshot does
(see "Environments and secrets"); the page itself is left as it was. A
page's three captures share one deadline of 5 seconds, since
a page whose script never yields answers none of them: one that does
not finish in time is `null` in the view (the title too), and the walk
still pauses.

A stop skips the steps after the pause; After hooks and teardown still
run. After hooks see cucumber's `SKIPPED`, its word for a test case whose
steps did not all run, and a fixture's `use()` sees `"failed"`, since the
scenario did not finish. The scenario's entry says `status: "stopped"`
with `stopped: { after_step, line }`, and its steps after the stop are
`skipped`. Its cell is `stopped@<line>` and its row is `failed`, since
nothing shows the criterion holds; `counts.stopped` counts it apart from
`failed`, and its finding is `walk-stopped` in place of
`scenario-failed`. Its Allure result is `skipped`, with the stop in the
status details, and the messages stream has its steps after the stop as
`SKIPPED`. After the last step, or after a step that failed (the steps
after a failure are skipped either way), nothing is left to stop: the
pause's `remaining` is 0, its `do` names only `next`, and a `stop` there
is kept as the answer and leaves the scenario's status as it ran.

A pause where the scenario failed carries `failure`: `by` is `step` for
a step that failed, or `hook` for an AfterStep hook that failed after a
step that passed (the pause's `status` stays the step's own), and
`message` is what failed. `nuka step` prints that pause red: its finding
is `walk-failed`, naming what failed, and it exits 1, though the walk
still waits for its `next`. A caller that reads only the exit code is
not told that a failed scenario passes.

Nothing but a signal ends a pause nobody answers, since any limit would
cut some person off in the middle of a thought. A signal tears the
scenario and its fixtures down as in any run, and the walk ends as
`interrupted`, with the signal and the exit code; no `run.json` is
written. A run that stops before its scenario runs (a refusal, or
`nothing-selected`) ends the walk as `not-run` with the findings it
printed, and a run that throws ends it as `error` with its
`unexpected-error`; either way its lock is released. A run that was
killed or crashed leaves a walk whose pid is dead, which `nuka step`
reports as `walk-gone`, with the `nuka run <file>:<line> --step` that
starts it again.

`run.json`'s `walk`, present only under `--step`, lists each pause: its
step record, when it paused and when it was answered, the answer, its
views, and `http` when a page sent something during it. The run summary
says that the run was walked, how many pauses it had and the longest,
and that it is not the run a reviewer approves: between steps the system
and the browser were open to anything. A walk that ran every step keeps
the verdicts it measured, and `walk` is how a reader or a CI job tells
it apart.

## Records

A step record contains the tool's measurements for one step execution. Its
shape is the same whether the step ran in a scenario or through `do`. A
scenario record (see "Running") answers the same question at the next level.
It shows what one pickle run did across its ordered steps. Both records show
the same concept at different resolutions. A scenario record is not a file
of its own: it is the scenario's entry in its run's `run.json`. Its `steps`
array identifies each step record by id and path, and a step record names
its scenario record's id, so either record leads to the other.

```json
{
  "schema_version": 4,
  "nukadoko": "...",
  "step_record_id": "step-20260801-143022-a1b2",
  "step": "create-project",
  "kind": "do",
  "args": { "name": "acme" },
  "args_origin": { "name": "command_line" },
  "result": { "id": "p_0001", "name": "acme" },
  "returns_dropped": [],
  "status": "passed",
  "mutates": true,
  "observed": { "processes": null, "http": 1, "files": null, "unmeasured": [] },
  "environment": "dev",
  "target_version": "1.4.2+abc123",
  "scenario_record_id": null,
  "run_id": null,
  "started_at": "...",
  "finished_at": "...",
  "evidence": {
    "dir": ".nukadoko/do/step-20260801-143022-a1b2",
    "trace": "trace.zip",
    "screenshots": [{ "file": "final.png", "at": "..." }],
    "http": "http.jsonl"
  }
}
```

- `schema_version` comes first, so a reader can test which shape it holds
  before it reads the rest (see "CLI summary"). `nukadoko` is the version
  that wrote the record. `run.json` carries both too, as the envelope's.
- `result` provides the trust anchor: it passed the returns schema and the tool
  (not the caller) produced it. On failure, `error: { kind, message }`
  replaces it. Compat steps record `result: null`.
- `returns_dropped` names each place in `result` where the step's
  `returns` dropped keys that its code returned. A `z.object` drops
  every key it does not declare, and so does a union or an intersection
  of one, so such a key is in `result` nowhere, and the field lets a
  reader tell a key the step never returned from one its `returns`
  threw away. `{ "at": ["user"], "keys": ["password"] }` says the object
  at `result.user` held `password` when the step returned it. `at` is
  the path from `result`, `[]` for `result` itself, with an array
  index as a string. A key counts when the returned value holds it at a
  place where `result` holds an object without it, whichever schema
  dropped it: a catch whose own value stood in counts too. A key whose
  value was `undefined` does not count, since no copy of the value holds
  it, and neither does a default or a prefault that stands in where the
  step returned nothing. Where nukadoko cannot see which keys `returns`
  dropped, the entry says why in place of `keys`:
  `{ "at": ["user"], "unmeasured": "the step returned a Proxy at user, which nukadoko does not read" }`.
  Such an entry covers its place and every place inside it, and appears
  only where a schema there can lose a key. nukadoko reads the returned
  value without running code of the value's own: it calls no getter,
  reads nothing through a Proxy, and does not read a key that a class
  instance takes from its prototype, so each of these is `unmeasured`. A
  pipe or a transform (other than a pipe whose first schema is
  `z.unknown()` or `z.any()`), a record whose key schema can change a
  key (`z.string().toLowerCase()`), and a union or an intersection that
  holds either one can put a value at a place the step did not return it
  at, so each of these is `unmeasured` as well. The list is `[]` when
  `returns` dropped nothing. A typed step that ran has the field on a
  `passed` record; a claim step and a compat step have no `returns` to
  parse, and a record an earlier nukadoko wrote lacks it. A claim on a
  value from that step reads it (see "The value a claim judges").
- `args` uses the same distinction (see "Typed steps" for the refusal this
  backs). On a `passed` record it is the schema-validated value `run`
  actually received, a schema's own `.default(...)` included even where
  the caller never typed the key; on a `failed` one it is exactly what was
  given, since a value the schema already rejected cannot be reconstructed
  into the validated shape. A compat step's `args` is never validated
  either way, having no schema to validate against.
- `args_origin` names where each key of `args` came from: `"capture"`
  (a pattern capture), `"docstring"` or `"table"` (the attachment on the
  feature line), `{ "from": { "step_record_id", "step", "key" } }` (an
  earlier step's result, through `from` in a scenario or `--use` on
  `nuka do`, where `key` is the result key it was read from),
  `"command_line"` (`nuka do --args`), or `"schema"` (the args schema
  produced the key during validation: a `.default(...)` or a transform).
  A reader who finds a wrong value knows which input to fix without
  matching the feature line, the step, and the upstream records by hand.
  It is absent for a compat step, whose arguments are positional, and for
  args with no keys.
- A bigint is stored as its decimal string, in `args`, in `result`, and
  anywhere else in a record, because JSON has no bigint. A `{biginteger}`
  capture bound to `z.bigint()` records `"v": "123456789012345678901234567890"`.
  Inside one `nuka run` scenario, a `from` chain hands the next step the
  bigint itself. `nuka do` reads `--use` values from the stored record and
  `--args` as JSON, so where the step's `args` schema expects a bigint or
  a Date, it turns the stored string back into one first. Any other
  string still reaches the schema as a string. It reads the schema's
  input side: a string piped into `z.coerce.bigint()`, a codec that
  decodes a string, and a `z.preprocess()` function get the string as
  given, and `z.bigint().transform(...)` gets the bigint. Where an option
  of a union already accepts the string as given, the string is left as
  it is, whatever order the options are declared in.
- `scenario_record_id` and `run_id` identify what this execution belongs to:
  the owning scenario record's id and the `nuka run` invocation's own id
  for a `run`-originated step (`kind: "run"`), both `null` for a
  `do`-originated one, which belongs to neither. Without `run_id`, telling
  which run one step record came from meant opening another file first; a
  step record answers that on its own, the same way
  it already answers everything else about what this one execution did.
- `error.kind` uses a closed set and sits beside the message a person reads:
  `args_invalid`, `result_invalid`, `binding_invalid`, `world_invalid`,
  `timeout`, `unsupported`, `claim_broken`, `unobserved`, `claim_unjudged`, `step_error`. Closed because a report has to
  classify against it: an open one, extended per step, would classify
  nothing. The first four name failures that exist only because there is a
  contract to violate, which is the part a report built on a runner that
  discards return values cannot fill in; a classifier that isn't sure says
  `step_error`, since claiming a contract failure wrongly is worse than not
  claiming one. `claim_broken` is the one kind that says a criterion
  failed: a claim step read its values and a claim did not hold. A claim
  step whose `observe` threw is `unobserved`, and one whose claim nukadoko
  could not judge is `claim_unjudged`, so a broken setup, a failure of
  nukadoko's own, and a failed criterion never share a kind (see
  "Claims"). Hook records in the scenario record carry the same field.

  | `error.kind` | The step failed because |
  | --- | --- |
  | `args_invalid` | its args failed the step's `args` schema |
  | `result_invalid` | its returned value failed the step's `returns` schema |
  | `binding_invalid` | a feature line's text, table, or doc string could not be bound into the step's args (`nuka run` only) |
  | `world_invalid` | a write to a declared World key failed its `defineWorld` schema |
  | `timeout` | a deadline fired before the step or hook settled |
  | `unsupported` | a compat shape nukadoko does not implement: a `done` callback, or a `"pending"` or `"skipped"` return value |
  | `claim_broken` | a claim step read its values and at least one claim did not hold |
  | `unobserved` | a claim step's `observe` threw, so no claim was judged |
  | `claim_unjudged` | a claim step read its values and nukadoko failed while judging a claim, so nothing is known about that claim |
  | `step_error` | anything else: the step's or hook's own code threw |

  A step record whose `error.kind` is `step_error` also carries `error.at`:
  where the code threw, as the project's own frames of the stack, each
  `path:line` relative to the project root. Frames inside `node_modules`,
  inside an installed gem (any `Gem.path` directory, the bundle included),
  or outside the project are left out, so the first one is
  the line a reader can open and change. At most five are kept, redacted
  like the message, and the field is absent when no frame is the
  project's own.

- `mutates` contains the step's declaration (`null` for a compat step, which
  has none to record, not `false`), sitting beside what the step record
  measured so declared and measured can be compared without a second
  artifact. A claim step records `false`: it has no action to declare.
- `claims`, `observation`, and `attempts` appear on a claim step's
  record only: each claim with the values it compared and where each came
  from, whether the step read its values, and how many times it read them.
  A claim step that polls also has `readings`, the actual values of the
  readings it kept, and one that declares `settled` has `settled`.
  "Claims" describes each field. A claim step's `result` is `{}`: it
  returns nothing a later step can read.
- The harness collects evidence; the step never reports it: Playwright
  tracing and screenshots when the browser is used, every `request` fixture
  call, every `page.request` or `context.request` call, and the page's own
  document/XHR/fetch traffic alike logged to
  http.jsonl, the step record itself as the primary one.
- `evidence.screenshots` contains one entry per browser context, `{ "file":
  "final.png", "at": "..." }` for the default one and `{ "file":
  "final.<name>.png", "at": "...", "as": "<name>" }` for each `pageAs(name)`
  context (see "Several people in one scenario"), default first. A
  `pageAs` context's trace chunk for a step is listed in
  `evidence.named_traces` as `{ "as", "file" }`, beside `evidence.trace`,
  and `actions`, `page_events` entries, and http.jsonl lines from it carry
  `as`. With `showRequests` (see "Environments and secrets"), the trace of the page
  that draws the step's own requests is `evidence.requests_trace`. A browser-using execution's evidence used to be two files, the
  same buffer saved under a second name whenever the step failed. That cost
  nothing to write but implied something the tool never measured: that a
  "failure" screenshot exists as a distinct fact from the last one taken. It
  never was: the screenshot only ever runs once, after `run` has already
  returned or thrown, so that second copy could already be stale relative to
  the failure it was named for. `at` (ISO 8601, the same format
  `started_at`/`finished_at` use) is what the second file was standing in
  for without ever stating it, and it says the real thing: how long after
  this execution's own timeline the screenshot was actually taken. Under
  `nuka run` the screenshots are the scenario's (its scenario record's
  `evidence.screenshots`), taken when the scenario ends, and a step
  record's list is empty: `final.png` is the scenario's end, not the moment
  any Then judged. A claim step that read a page has `judged_view` for that
  moment (see "What the pages showed").
- `observed` holds what the tool saw the execution reach, one key per
  channel: `processes`, `http`, `files`, and `unmeasured`, `page_http`
  when the step's pages wrote a line to its http.jsonl, `mcp` when
  the step sent an MCP call through `measureMcp`, and, when the
  run has a system URL, `program_log`, and `events` when a service of
  the system's program names `{events}` or the system is at a `url`.
  Every channel
  follows one rule: measure what can be measured exactly, mark what
  cannot, and never infer a write from a method. A channel the execution
  never reached is `null`, never `0`: "nothing was measured" and
  "measured zero" are different facts. `unmeasured` is always a list,
  since it names what was seen and not measured. An empty list says the
  patches below saw nothing they could not measure; it says nothing about
  what no patch reaches (the end of this item). No field says whether a step wrote (see "Keyword
  semantics"): a POST is a request, never a write, and a file is in
  `files` because its identity changed on disk.
  The channels are recorded inside the step's own `run`, the parts it
  calls, a compat step's function, and a Before, AfterStep, or After
  hook's function, whose lines go to the scenario's record directory:
  the executor opens a scope around it, and nukadoko patches `fetch`, `node:http`, `node:https`,
  `node:child_process`, `net.Socket#connect`, `write`, and `end`, the
  `node:fs` writes, `worker_threads.Worker`, and `dgram.Socket#send`,
  once per process, to record into that scope.
  Outside a step the patches call the original and record nothing, and
  every patched function keeps the original's `name`, `length`, promise
  form (`util.promisify` of `exec` and `execFile`), and synchronous
  throws, so code outside a step sees the builtins as Node ships them.
  Inside a step, recording never throws into the step's code and never
  ends the run: an argument the original rejects (a file URL with a host,
  a Symbol) reaches the original, and the step gets the original's own
  error, as it would outside a step.
  nukadoko's own I/O inside a step is not recorded as the step's: a
  `runCommand` spawn, the browser launch, the send of a `request` fixture
  call (its own line already records it), and the writes under the state
  directory.
  Neither is a write Playwright's server-side code makes, whichever code
  launched the browser: trace chunks, network logs, resources, a HAR, and
  a video. Playwright's server runs in the step's own process and async
  context, so without this its trace writes, which hold the context's
  options with its headers and credentials, would read as the step's
  files. The `node:fs` patch tells
  the two apart by the code that made the call, read from the call
  stack, not by the directory written to. A write from Playwright's
  client, or from the server code that carries out a client call with
  the path the step passed, is the step's: `page.screenshot({ path })`,
  `context.storageState({ path })`, `download.saveAs(path)`, and the zip
  `tracing.stop({ path })` writes are listed. Any other write from
  Playwright's server is left out, with what Node does to finish it (the
  entries a recursive `rm` removes). When the launch names no
  `tracesDir`, Playwright keeps a trace's call stacks in a temporary
  directory of its own, and a `tracing.stop` in a step removes it as part
  of the step's call, so the record lists that directory as removed. A
  browser nukadoko launches writes to the launch's `artifactsDir` and
  `tracesDir`, and a video to the context's `recordVideo.dir`: the
  directories `config.browser` and `config.browserContext` name, or
  otherwise a directory nukadoko creates inside the execution's evidence
  directory and removes when the browser closes; inside the state
  directory, retention and `nuka clean` remove it after an exit that
  skipped that. A module that copied `fetch` or `http.request` into a
  variable before the patches existed keeps the original, so `nuka run`
  and `nuka do` install them before they load the config or a step file.
  An interceptor keeps working either way, since each patch passes every
  argument through and returns what the original returned. Measured on
  Node 22.22.0 with msw 2.15.0 and nock 14.0.17 (both on
  @mswjs/interceptors 0.41.9), one mocked `node:http` GET and one mocked
  `fetch` inside a step: installed before the patches, both requests are
  lines with the mocked response; installed after them, the `node:http`
  request is a line and the `fetch` is not, because the interceptor's
  `fetch` answers without calling the one it replaced. No patch reaches a
  Worker's own globals, a native addon, a child process's own traffic, a
  function copied before the patches were installed, a connection opened
  before they were installed, what a connection opened before the step
  carries when the step only reads from it, or work that runs outside the
  step's async context (a callback a server started by a fixture
  invokes, or a `download.saveAs` called before the download finished,
  which Playwright carries out when the browser reports the end). None of
  these appears in `unmeasured`.
- `observed.processes` (`null` when the execution never called
  `runCommand`) lists each child process that `runCommand` started during the execution,
  in call order: `{ "command", "cwd", "exit_code", "duration_ms" }`, plus
  `"signal"` when a signal ended the process and `"timed_out": true` when
  the `timeout` option stopped it. Inside a step on POSIX, each entry
  also has `"group"`: `"ended"` when no process of the process's group
  still ran as it closed, so nothing it started can send the system
  another request, or `"running"` when one did (see "Execution events").
  `command` is an array, the program
  followed by its arguments, and the record redacts it like every other
  field. Inside a step, each entry also has `"files"`: the paths, relative
  to `cwd` with `/` separators and a trailing `/` for a directory, that
  were `added`, `changed`, or `removed` between a walk of `cwd` before
  the spawn and one after the close. A file is changed when its size,
  modification time, change time, or inode differs, so a rewrite with the
  same bytes still shows; no content is read. `node_modules` and `.git`
  directories, and the project's state directory (where the run itself
  writes), are not walked and are named in `"skipped"`. A working
  directory past 20000 entries, or one that cannot be read, gives
  `{ "unmeasured": "<why>" }` instead. A file or directory below it that
  is removed while the walk reads it is absent from that walk, so a
  program that makes and removes directories as it runs still gets a
  list. It measures a directory, not a process: anything else writing
  there at the same time is in the difference too. Each entry also has `"stdout"` and `"stderr"` when the
  process wrote to that stream and the execution has an evidence
  directory: the name of a file in it, `process-<n>.stdout.txt` or
  `process-<n>.stderr.txt`, that holds the whole stream, redacted like
  http.jsonl, with a step's own `redact` values replaced too. The output
  is a file rather than a field because it can be large, and the entry
  that `run.json` copies stays small. `"stdin"` names
  `process-<n>.stdin.txt`, the `input` the step wrote to the process,
  redacted the same way, when it wrote any. Each entry also has `"env"`:
  the process's environment against the runner's, `{ "added": {...},
  "changed": {...}, "removed": [...] }`, or `{ "inherited": true }` when
  the step passed no `env`. It is a difference, not the whole
  environment, because the runner's holds tens of variables that say
  nothing about the step, and some are credentials. Every name is
  recorded, and `removed` is a list of names. A value is shown only when
  nukadoko can tell it is not a credential: an absolute path (`/...`, or
  a Windows drive path such as `C:\...`) with no control character that
  exists when the process ends, a decimal integer, or `true` or
  `false`, redacted like the rest of the entry. Any other value is
  `{ "hidden_bytes": <n> }`, its length in UTF-8 bytes. Redacting the
  loaded secrets is not enough here: a step passes a value it holds
  itself, such as a token it signed, through `env`, and the record must
  not become a place credentials leak to. A reader still needs paths and
  numbers to judge a step, and a byte length tells a set value from an
  empty one. The path must exist because its shape alone proves nothing:
  base64 can start with `/`, so a token can look like a path, but it
  names no file. A path the program was told to create and did not is
  hidden as a result. `"traceparent"` is the `TRACEPARENT` nukadoko
  put in the process's environment (see "Trace context and the
  program's log"), absent when the run has no system or the step set its
  own; `env` is what the step chose, so it does not show that value.
  `n` counts the processes of the
  execution from 1, and moves to the next free number when hooks of one
  scenario share a directory. A person reviewing a step needs what the
  program printed, and the step's result keeps only what the step chose
  to return. A value the step holds itself, such as a token it signed, is
  not a loaded secret; `redact: { NAME: value }` writes it as
  `{{secret.NAME}}` in `command` while the program still receives it.
  `secret(name, value)` keeps it out of every other surface too (see
  "Environments and secrets").
  `runCommand(command, args, { cwd, env, input, timeout, redact, files })`
  is an import from `nukadoko`, not a fixture. It resolves to
  `{ exitCode, signal, stdout, stderr, files }` for every exit, nonzero
  included, and rejects only when the program could not start or
  `timeout` stopped it. Inside a step on POSIX the process starts in a
  process group and a session of its own, so it has no controlling
  terminal, and a terminal's Ctrl-C does not reach it: the process that
  runs the step passes each SIGINT, SIGTERM, or SIGHUP it gets on to the
  group of every such process still running, and `timeout` sends SIGTERM
  to every process of the group. A call anywhere else keeps the caller's
  group. `files` is the same value as the entry's
  `"files"`, for a caller that reads it outside a step. A claim on what the
  command wrote reads the entry through the claim step's `files` (see
  "Files an earlier step changed"), never through a value the step
  returns. It is present
  inside a step, and outside one only with `files: true`. On Windows, a bare program name such as `npm` is looked up through
  `PATH` and `PATHEXT`, and a `.cmd` or `.bat` file runs through
  `cmd.exe` with each argument passed unchanged, so a step names a program
  the same way on every platform; `command` keeps the name the step wrote.
  A call inside a step's `run`, a part, or a compat step adds an entry;
  a call anywhere else runs the same way and adds none. A process that a
  step starts by other means (`node:child_process` directly) is not
  measured: it is in `observed.unmeasured` instead. A process still
  running when the step's record is built is not listed. A process the
  step's code starts after its record was written (from a timer it left,
  or after a timeout) belongs to that step, never to the step running at
  the time: the record is final, so its entry is written beside it as
  `process-<n>.json` with `"after_step_end": true`, its output files as
  usual, and the run summary counts it (`after_step_end`, below).
- `observed.http` (`null` when the execution sent none) counts the
  requests the step's own process sent through `fetch`, `node:http`,
  `node:https`, or a Playwright request context (the `request` fixture,
  `page.request`, `context.request`). Each is one line of the step's
  http.jsonl (`evidence.http`, below), with its bodies. A page's own
  traffic is not counted here: the browser sent it, and
  `observed.page_http` counts its lines. A request context the step's code
  creates itself (`request.newContext()` from `playwright`, as a compat
  World may) sends from the step's own process, so its requests are
  lines with `via: "node:http"` or `"node:https"`. A request the step's
  code starts after its record was written is not counted here: its line
  is still written to that step's http.jsonl, with `"after_step_end":
  true`.
- `observed.page_http` counts the lines of the step's http.jsonl that
  its pages wrote (`via: "page"`, `evidence.http` below), once the
  responses that had arrived when the record was built are written. It
  is absent when there were none. A browser step whose page did all the
  talking reads `http: null` and `page_http` above 0: the step's own
  code sent nothing, and the page's requests were measured. A response
  that arrives after the record was written still lands in that step's
  http.jsonl, and is not counted here.
- `observed.program_log` is the step's slice of the program's log, `{
  "trace_id", "lines", "file", "stamped" }`, or `null` for a system at a `url`, whose
  log nukadoko does not read; it is absent when the run has no system URL
  (see "Program", "Trace context and the program's log").
- `observed.events` is the step's slice of the program's execution
  events, `{ "trace_id", "stamped", "services", "process_spans",
  "whole", "open" }`, with `"mcp_spans"` when the step sent an MCP call,
  or `null` for a system at a `url`; each entry of `services` is
  `{ "lines", "file", "kinds", "stamped", "stamped_spans", "unreadable",
  "unowned", "process_requests" }`, or `null` for a service whose events
  are not read.
  It is absent when no service of the system's program names `{events}`
  (see "Execution events").
- `observed.mcp` counts the MCP calls and notifications the step sent
  through a transport `measureMcp` wrapped, each one line of the step's
  mcp.jsonl (`evidence.mcp`, below, and "MCP calls"); it is absent when
  the step sent none, and a step that uses no MCP client reads as it did
  before. A call the step's code sends after its record was written is
  not counted here: its line is still written to that step's mcp.jsonl,
  with `"after_step_end": true`.
- `observed.websocket` counts the lines of the step's websocket.jsonl
  (`evidence.websocket`, below): each socket made with the global
  `WebSocket` that opened or closed, and each frame sent or received,
  while the step ran. It is absent when there were none. A frame sent
  counts for the step whose code sent it. An open, a frame received, and
  a close arrive in the context the socket was made in, often a
  fixture's, so they count for the step that was running when they
  arrived. One that arrives after the step's record was written, before
  the next step begins, is not counted: its line is written beside that
  record with `"after_step_end": true`. The connection under such a
  socket is accounted for, so it is no `unmeasured` socket. A socket made
  with a library over `node:http` (the `ws` package) is not seen this
  way: its handshake is an http.jsonl line, and what it carries is an
  `unmeasured` socket.
- `observed.files` (`null` when the execution changed none) lists the
  paths the step changed, sorted: `{ "path", "change", "bytes", "content" }`.
  Two sources are merged. Every scratch directory (see "Context API") is
  compared before the step's `run` and after it, which sees a write from
  any process, a `runCommand` child included; a scratch directory created
  during the step is compared with an empty one. Every `node:fs` write
  call of the step's own process (`writeFile`, `appendFile`, `mkdir`,
  `rm`, `rename`, `copyFile`, `open` with a write flag, a write stream,
  and their sync and promise forms) names a path anywhere outside the
  state directory, or inside the system's directory (see "Program"), and
  the path counts when its identity (size,
  modification time, change time, inode) differs between the first call
  and the end of the step. A failed call, a `mkdir` of a directory that
  exists, and a file created and removed within the step are therefore
  not listed. `ENOENT` and `ENOTDIR` from `lstat` say the path does not
  exist. A path whose identity cannot be read, at the first call or at
  the step's end (`lstat` fails with `EACCES`, `ELOOP`, or another
  error), is not a change of either kind: it is an `unmeasured` entry of
  kind `files`, `<path> could not be inspected: <code>`, and the run goes
  on. Where both sources name a path, the scratch comparison
  wins. The project root is not walked: it would cost more than most
  steps take, and would read a dev server's writes as the step's. For
  the same reason the system's directory is not walked: the files the
  program under test writes there are not in `observed.files`, and the
  program's log is where its work shows. A write the step's own process
  makes there is listed like any other. `path`
  is absolute, with a trailing `/` for a directory, and `change` is
  `added`, `changed`, or `removed`. `bytes` is the file's size after
  the step and `content` its text after the step (below), at most 8 KiB
  per file. The step reads at most 64 KiB of file content in all, and
  every byte read counts, text or binary: a binary file keeps no text,
  but reading it costs the same. Past the step's budget a file is not
  opened, its `bytes` is its size from `lstat`, and its content is
  `{ "text": "", "bytes", "truncated": true }`. A directory and a removed
  path have neither. `run.json` copies the list without `content`. A step
  that writes more than 20000 paths has the first 20000 listed and an
  `unmeasured` entry for the rest; a scratch directory that cannot be
  compared is an `unmeasured` entry too.
- `observed.unmeasured` lists what the step did that the tool can see but
  not measure, each distinct action once, as `{ "kind", "detail" }`.
  `child_process` is a process started through `node:child_process`
  instead of `runCommand`, and `detail` is the call, the program's name
  (the last segment of its path, at either separator, or of the first
  word of a shell command line that is not a `NAME=value` assignment),
  and how many arguments it was given, such as `execFile git with
  2 arguments`. The arguments are left out: the process was not
  measured, and a step passes a token it holds on a command line as
  easily as anywhere else, with no `redact` option on these calls to
  name it. For the same reason `detail` holds no word with a `=` in
  it: the assignments are not counted, and a program name that holds one
  is `(name hidden: it holds an equals sign)`. A shell command line is
  split into words the way a POSIX shell splits it, except on Windows or
  for a `cmd.exe` shell, where a backslash is a path separator and only
  double quotes group. A call is marked once it started a process,
  however the process ended: an `execSync` or `execFileSync` whose
  program exited non-zero or timed out is marked, and the step gets the
  call's own error unchanged. A call that threw on its arguments, or
  whose program was not found, started none and is not marked. A step
  that needs the command recorded runs it through `runCommand`. `worker_thread` is a `worker_threads.Worker`, whose own globals no
  patch reaches, and `detail` names its script. `socket` is client
  traffic that no recorded request accounts for, judged when the step's
  record is built: a connection the step opened (a database client),
  with `detail` `connect <host>:<port>` or the socket's path; a
  connection opened before the step that the step wrote to (a pool a
  fixture opened, a kept-alive client), `write to <host>:<port>, a
  connection opened before the step`, once per connection; or what an
  upgraded connection or a CONNECT tunnel carries after its handshake,
  whose request is a line of its own, `traffic after the upgrade of
  <url>` or `traffic through the CONNECT tunnel to <host>:<port>`; or
  a UDP datagram the step sent through `node:dgram`, which has no
  response to record, `send to <host>:<port>` once per address, the
  connected peer's for a connected socket. A
  connection is accounted for when nukadoko's own I/O opened it, or when
  it carries a recorded request from `fetch`, `node:http`,
  `node:https`, the `request` fixture, or the browser, whenever its
  agent hands it over (a proxy agent that connects a moment later
  included). Only connections that call `Socket#connect` are judged, so
  console output, `process.stdout` and `process.stderr`, the stdin
  `runCommand` writes, a server's accepted connections, and the IPC
  channel `--concurrency` workers use are never one. `files` is a scratch
  directory that could not be compared, a path the step wrote whose
  identity could not be read, or a step past the path limit.
  `page_request` is a Chromium page's request to the system that went
  without a `traceparent` because the page's DevTools session could not
  be opened or refused its Fetch filter, once per step and reason, and
  `detail` is that reason with the browser's own message, such as
  `requests a page sends to the system go without a traceparent:
  cdpSession.send: Protocol error (Fetch.enable): Internal error`. The run summary gives each step with an
  entry here one line (see the run summary, below), and adds nothing for
  a step without one.
- `after_step_end`: a step's code can keep running after its record is
  written, from a timer it left or past a timeout. A request or a
  `runCommand` process it starts then belongs to that step, never to the
  step running at the time: each boundary keeps the evidence directory it
  opened with. The record is final and is not rewritten, so the action is
  written beside it marked `"after_step_end": true`: a request's line in
  that step's http.jsonl, a process's entry as `process-<n>.json`, an MCP
  call's line in that step's mcp.jsonl. The
  scenario record's step entry, and the step in `run.json`, carry
  `"after_step_end": { "requests", "processes" }`, with `"mcp"` when an
  MCP call started late, the counts of what
  started before the scenario ended, with `"http": "http.jsonl"` when a
  request did: the file in the step record's directory that holds their
  lines, which the record's `evidence.http` does not name when every line
  is late. The run summary names them, and that file, on the step's line.
  Every request counted has a line: one still open when the run ends (or
  the `nuka do` call) is written then, before `run.json`, with
  `"status": 0` and `"error": "no response before the run ended, <n> ms
  after it was sent"`, or with what arrived of its body. A file write, a
  socket, or a process started without `runCommand` after the record was
  written is not recorded anywhere.
- A body or a file's content is kept as text: `{ "text", "bytes" }`, plus
  `"truncated": true` when `text` holds only the start,
  `"binary": true` (and no `text`) when
  the bytes are not UTF-8, or `{ "unread": "<why>" }` when nukadoko did
  not read it at all (a multipart body Playwright encodes itself, or a
  stream or FormData body a step passes to `fetch` in its `init`, which
  nukadoko could read only by changing what `fetch` sends). The
  bytes are decoded, redacted, and only then cut, so a secret the cut
  would split is already replaced, and a piece of a secret left at the
  end of what was read is dropped. `bytes` is the whole size, before
  redaction, of a body read to its end or one whose size is known (a
  string, a buffer, a Blob). A `fetch` body nukadoko reads from its own
  copy (a response, or a Request's upload) is read only to one chunk
  past the first 32 KiB and then left, so a body of any length costs the
  step's process at most that much to record, and the step's own copy
  keeps its pace. A body nukadoko stopped reading there, and one still
  arriving when nukadoko stopped waiting (at the step boundary or at the
  run's end), has `"bytes_read"` instead of `bytes`: the bytes read
  before nukadoko stopped, which is not the whole size. It is always
  `"truncated": true`, and `"incomplete": true` when nukadoko stopped
  waiting for it. A body that ended with an error, an abort, or a close
  nukadoko did not cause (the server aborted it, the step destroyed the
  response) has `"bytes_read"` and `"error"`, the first line of what
  happened, and is never `incomplete`: the two say different things
  about the request. The step boundary waits up to one second for a
  response body still arriving, then keeps what arrived: an event stream
  never ends, and the step record does not wait for it. A `node:http`
  or `node:https` response the step never started reading (no `data` or
  `readable` listener, never resumed or piped) is not waited for: its
  line is written at the flush with `"response_body": { "unread": "the
  step did not read the body" }`. Each line is appended when its
  request completes, so a finished request costs the step's process
  only its count, however many the step sends. A
  body the step asked for as strings (after `setEncoding`, or a write
  given an encoding) is turned back into its bytes first, so it is
  decoded and redacted the same way.
- `evidence.http` (included only after at least one call was logged) points to
  http.jsonl, one JSON object per line: `{ "method", "url", "status",
  "duration_ms", "via", "request_body", "response_body" }`. `via` is
  `"request"` for a call made through the `request` fixture, or through
  `page.request` or `context.request`, `"fetch"`, `"node:http"`, or
  `"node:https"` for one the step's own code sent through that API (see
  `observed`), and `"page"` for one the page itself made (a `page`
  navigation, or an in-page `fetch`/XHR), present on every entry, so a
  reader never has to guess which path wrote a line from its shape alone.
  Every line but a `"page"` one has `"request_body"` (absent when the
  request sent none) and `"response_body"` (absent when no response
  arrived or it had no body, as for HEAD, a 204, a 304, or
  `content-length: 0`, from every client, whose line is written at the
  status), kept as text of at most 16 KiB each (below).
  A line of a request that went out with a `traceparent` has
  `"traceparent"`, the value that went out, nukadoko's or the step's own,
  and `"traceparent_sent_to"`, the origins that received it (see
  "Program"), a page's line too, as the browser sent it.
  No header is written: headers carry cookies and credentials, and the
  trace holds a page's. A page line has no bodies: the trace already holds
  the page's traffic. A call the step itself made is logged whatever its outcome,
  including one that throws (a refused connection, `failOnStatusCode` on an
  error status). `url` is the absolute URL the response came from, with
  `params` applied and any redirect followed, the same shape a `via: "page"`
  entry has. `declared_url` is the string the step passed and is present
  only when it differs from `url`. When no response exists, `status` is `0`
  and `error` holds the first line of the failure message; the declared
  string is then the only URL known, so it is `url`. `status` `0` always
  comes with an `error`. One rule holds for every client: a request with
  no response when the step boundary stops waiting (up to one second) is
  written then, with `"error": "no response before the step ended, <n> ms
  after it was sent"`, where `<n>` is how long the request had, less than
  the boundary waited for one the step's leftover code sent meanwhile,
  and a response that arrives later changes nothing. A request
  that closed with neither a response nor an error has `"error": "the
  request was closed before a response arrived"`. A `fetch` that throws
  before it sends (a used Request, a GET with a body) is a line with the
  error `fetch` gives, and the step gets exactly that error. A `fetch`
  gets exactly the arguments the step passed, never a copy: its `init`
  can be a Request, or an object whose members are getters on its
  prototype, and a copy would drop them. The `traceparent` of a request
  to the system is added to each hop as undici sends it, never to the
  step's arguments (see "Program"). An upgrade through `node:http` (a
  WebSocket from the `ws` package; the global `WebSocket` is
  `evidence.websocket`'s) or a CONNECT is a line with the handshake's real status,
  101 or the tunnel's, and `url` is the CONNECT target `<host>:<port>`;
  what the connection carries afterwards is an `unmeasured` socket, and
  the step boundary does not wait for it. A failed append does
  not fail the step; it is counted in `http_log_failed` (below). A page request's line belongs to the step that sent it. The
  path is taken when the request starts, and the response is appended there
  even when it arrives after that step has returned. Only `document`, `xhr`, and `fetch` requests (Playwright's own
  `request.resourceType()`) ever reach http.jsonl for page traffic; a real
  page load can pull in dozens of images, stylesheets, and scripts that
  nobody reading a step record for acceptance purposes traces one by one,
  and a file trying to hold all of them would stop being something a reader
  opens at all.
- `evidence.mcp` (included only after at least one MCP call was logged)
  points to mcp.jsonl, one JSON object per line for each call and
  notification the step sent through a transport `measureMcp` wrapped
  (the line is described under "MCP calls"). A line is appended when its
  call is answered, when the step boundary stops waiting for an answer, or
  when the transport closes; a notification's line is appended when it is
  sent. A failed append does not fail the step.
- `evidence.websocket` (included only after at least one WebSocket event
  was logged) points to websocket.jsonl, one JSON object per event, in
  the order nukadoko saw them: `{ "event", "socket", "url", "at" }`, where
  `event` is `open`, `sent`, `received`, or `close`, and `socket` numbers
  the socket within the process, so the frames of two people's sockets
  to one URL stay apart. A text frame has `data`, redacted with the
  step's secrets and kept as a body is (at most 16 KiB, with
  `"truncated": true` past that), and `bytes`, its UTF-8 size. A binary
  frame has `"binary": true` and `bytes` only. `open` has `protocol` when
  the server chose one; `close` has `code`, and `reason` when it is not
  empty. A send on a socket that is not open is no frame, since the
  socket drops it. A failed append does not fail the step.
- `evidence.attachments` (included only when it has entries) lists what
  `evidence.attach`/`evidence.path` actually wrote this execution (see
  "Context API"), each `{ "name", "file", "at" }`: `name` is what the step
  asked for, `file` is what actually landed on disk under `evidence.dir`,
  and the two differ only when the same `name` was used more than once this
  execution. A `name` that differs only by case is the same name here. The
  second use gets `-2`, `-3`, ... inserted before the
  extension rather than overwriting the first (`dup.txt` then `dup-2.txt`,
  `Report.txt` then `report-2.txt`,
  never one file silently replaced by the other). `at` is taken by the
  harness itself, never supplied by the step: for `attach`, the moment the
  write resolved; for a `path()`-allocated file, that file's own mtime once
  execution confirmed it exists, the same measured-not-declared rule
  `sections`/`polls`/`evidence.screenshots[].at` already follow, landing
  attachments on that same absolute timeline. A `path()` call with nothing
  ever written to the path it returned contributes no entry at all: only a
  file confirmed to exist on disk is ever listed, the same "evidence lists
  only files that exist" rule `evidence.http`/`evidence.trace` already
  follow. Whether a `path()`-allocated file was actually written is
  decided by the harness checking, never by the fixture bookkeeping the
  call. A `name` containing a path separator, or equal to `.`/`..`/the
  empty string, is refused before anything is written, never silently
  rewritten into something safe. A `name` of `record.json`, `final.png`,
  `trace.zip`, `http.jsonl`, `program-log.<service>.txt` and `program-log-late.<service>.txt` for any service name,
  `events.<service>.jsonl` and `events-late.<service>.jsonl` for any service name, `events-read.jsonl`, `mcp.jsonl`, or `judged` (the directory a claim step's `judged_view` goes in), under `nuka do` a `name` of `system`, of the shape `trace.<name>.zip` or
  `final.<name>.png` for a valid `pageAs` name, or of the shape
  `process-<n>.stdout.txt`, `process-<n>.stderr.txt`, `process-<n>.stdin.txt`, or `process-<n>.json`, is refused the same way
  (`ReservedEvidenceNameError`), including a spelling that differs only by
  case: those are files the harness writes in this directory. Capped at 100
  entries, sorted by `at`, the
  same convention `page_events`/`actions` already use; the true total, once
  that cap is hit, lands on `truncated.evidence` (below), the same sibling
  field `truncated.actions` already uses. The step record's `name`/`file`
  strings pass through the same single redaction pass every other field
  does; the attachment's own file *contents* are never redacted (redacting
  arbitrary bytes would as often corrupt them as protect them). What
  `attach` is given is the step's own responsibility to keep secret-free.
- `evidence.scratch` (included only when it has entries) lists the absolute
  paths of the directories `scratch.dir`/`scratch.copy` created during this
  execution, in creation order (see "Context API"). The directories are
  removed when the scenario ends, so a path here says where the step
  worked, not a file that still exists.
- `http_omitted` appears only when at least one page request was omitted.
  It makes the omission visible by counting what
  didn't make it into http.jsonl, by resource type, e.g.
  `{ "image": 34, "stylesheet": 5, "script": 12 }`.
- `http_log_failed` (a number) appears only when at least one http.jsonl
  line could not be appended, for example because the step directory was
  missing, the disk was full, or a permission was denied. It counts the
  lines lost, so a request the step made but http.jsonl lacks is never
  silent. A failed append does not fail the step: measurement does
  not break execution.
- `used` (included only when it has entries) lists the earlier executions whose
  results this one drew a value from: through a `from` injection, a
  `resultOf` call, or a `--use` step record on `nuka do`. Every path runs
  through library code, so the reads are measured, not declared. Each entry
  is `{ "step_record_id": "step-…", "step": "create-project" }`: the step
  name is redundant with the cited step record and is written down anyway,
  because a record that has to be resolved against other files to be read
  is worse for a reader than one that is legible alone, and the file it
  would be resolved against is a local working record that retention may
  already have removed. Entries are deduplicated by record id, in the
  order first read. The dependency is thus visible twice over: statically
  as `from` or an import, at run time as provenance in the step record
  chain. Which upstream *step* a value came from was settled when the step
  file was written; which *execution* of it supplied the value is knowable
  only here.
- Only a **failed** step record adds `result` to each `used` entry. It contains
  the upstream step record's full validated result,
  sitting right beside the id/step pointer. This is what lets one failed
  step record be read alone instead of opening a second `record.json` just
  to see what the step actually saw. A `passed` step's `used` entries never
  carry `result`: the value that mattered is already sitting on that
  step's own `result` (or on its `args`, if it came in through `from`), so
  repeating the upstream one there would only be redundant. The whole
  result, not narrowed to the one key a `from` injection or `resultOf` call
  happened to read: diagnosing a failure needs *why* the upstream value
  came out this way, not which key was cited: narrowing to the cited key
  would recreate, on the step record side, the same citation-only trap
  "return more than what a later step cites" (see Typed steps) already
  warns against. That also means this field can only carry what the
  upstream step's own `returns` schema kept in the first place: a
  `returns` that dropped a value drops it from here too.
- `calls` (included only when it has entries) lists the parts this execution ran
  through the `call` fixture (see "Parts"), in the order the calls started. Each entry is
  `{ "step": "create-project", "args": {...}, "result": {...},
  "started_at": "...", "finished_at": "..." }`, and carries `error`
  instead of `result` when the part failed, classified the same way a step
  record's own `error` is. Unlike a step record's own top-level `args`
  (above), `args` here is always the raw value `call()` was given, on both
  outcomes: what changed for a part is what `call()` accepts, never what
  gets written down. A part that called a part carries its own
  `calls` under that entry. These are not step records and have no
  `step_record_id`: `--use` cites a step record, and what this execution
  offers a later one is its own `result`. Recording the args and the
  result at each internal boundary is what a composite step's record is
  read for once it fails, since the values that crossed those boundaries
  are otherwise nowhere.
- `sections` (included only when it has entries) lists the `section` calls
  made during this execution, each `{ "label": "...", "at": "..." }`, in
  call order. Not deduplicated, unlike `used`: a label entered twice (a
  loop, a retry) was entered twice, and the array should read that way,
  where `used` names a step record id once because an id is an identity
  worth citing once, not a point in a sequence. `at` was left off at first,
  on the reasoning that the question `sections` answers is where execution
  stopped, not where it was slow. That turned out to be only half true. A
  label alone says a stage was reached, never *when* relative to anything
  else this same record carries, and a real run surfaced exactly the gap
  that leaves: a `status: "failed"` sitting next to a `final.png` that
  showed the target still present, roughly eight seconds apart, with
  nothing on the record saying so: read at face value, that looks like
  the state was flickering, and it was misdiagnosed as exactly that. `at`
  (ISO 8601, taken by the collector itself when `section` is called,
  never supplied by the step) puts every label on the same absolute
  timeline `started_at`/`finished_at`, `polls`' own `at`, and
  `evidence.screenshots[].at` already share, so "did the state actually
  change" and "was this read taken before it settled" stop being
  indistinguishable from a step record alone. A failed step's `sections` still
  holds whichever labels it reached before the failure, and that array's
  last element already answers "which stage was it in": there is no
  separate `error.section` field putting the same fact in a second place.
  Only a typed step's fixture bag has `section`; a compat step has no
  counterpart on `this`, so `sections` is simply omitted for one, the same
  way `used` is omitted for a typed step that never read from the chain.
- `polls` (included only when it has entries) records every `poll` call that
  finished during this execution: its `description` when one was given,
  `at` (the ISO 8601 moment that call began), how many times the
  predicate ran, the milliseconds elapsed, and how it ended: `resolved`,
  `timed_out`, or `failed` when the predicate itself threw. In completion
  order rather than call order: a nested poll finishes before the one
  containing it, and only a finished poll has counts to state. A timed-out
  poll is recorded like any other, since that step's own record is exactly
  where the numbers are wanted. Unlike
  `sections`, `polls` always carried timing beyond a bare label, because
  the question it exists for is a timing question: one attempt at 0ms says
  the condition was already true and the wait was a no-op, forty attempts
  over 20s says it was genuinely late, and the two look identical from
  outside the step while calling for opposite fixes. `at` adds the missing
  half (an absolute start, not just a duration), so a poll can be placed on
  the same timeline `sections` and `evidence.screenshots` now share, instead
  of read as a length with no fixed point to measure from. A compat step has
  no fixture bag to call it on, so `polls` is simply omitted for one, the
  same way `sections` is.
- `required_env` (included only when it has entries) lists the names
  `requireEnv` was called with during this execution, deduplicated, in
  the order first read: the same measured-not-declared shape `used` and
  `sections` already have, since `requireEnv` is the one call site the
  library controls. Recorded before a missing key throws, so a
  `MissingEnvError` failure's record still shows what the step asked for.
  Only names are recorded, never values: a value can be a secret. A step
  that reads `env[name]` directly leaves no trace here: this field
  counts only what passed through `requireEnv`, never a plain object read
  the library never sees.
- `page_events` (included only when at least one category has entries)
  records what the browser context itself saw while a step ran: console
  errors (`console.error` calls only, never warnings, which most SPAs emit
  routinely enough to be noise), uncaught page errors (`BrowserContext`'s
  `weberror`, the context-level counterpart to `Page`'s `pageerror`), and
  requests that failed at the network level. Service workers stay outside
  what the browser context sees: `BrowserContext`'s events cover pages in
  the context, not a worker, and Playwright's `Worker` type exposes only
  `close` and `console`, no request or error event to listen for, so what
  a service worker's console emits and any background fetch failure inside
  it go unrecorded. cucumber-js has no browser context of its own to hold
  any of this: a step can pass (`status: "passed"`)
  while the page underneath it was throwing the whole time, and before this
  field nothing on the record said so. Each category is present only when
  it recorded at least one entry, and is always a bare array, never
  something whose own type depends on how many entries it holds:
  `console_errors`, each entry `{ "text", "location": { "url", "lineNumber",
  "columnNumber" }, "at" }`; `page_errors`, each entry `{ "name", "message", "at" }`,
  where `name` is the thrown `Error`'s name, such as `TypeError`, absent
  for a thrown value that is not an `Error` or whose name is empty (never
  the error's own stack: trace.zip already carries it, and a stack
  widens what redaction has to reach for little gain); `failed_requests`,
  each entry `{ "method", "url", "failure", "at" }`. `at` (ISO 8601) is
  taken by the collector itself, the same measured, never declared
  convention `sections`/`polls` already follow. Capped at 100 entries per
  category: a redirect loop or a chatty page can produce thousands of these
  in one step, and a step record trying to hold all of them would stop
  being something a reader can open. A category that hits the cap stays a bare
  array (still capped at 100) and instead adds its own name to a sibling
  `truncated` object on `page_events`, mapped to its true total, present
  only when at least one category was actually truncated:
  `"truncated": { "console_errors": 4213 }`. An earlier version reported
  the same fact by turning a truncated category itself into
  `{ entries, total, truncated: true }`, so a category's type changed with
  how many entries it held and a reader had to branch on that type before
  trusting a count read off it; the sibling field exists so every category
  is always the same shape and a truncation is a separate fact, reported
  once, in one place. Redacted the same way every other field is: a secret
  can land in console text or a failed request's URL as easily as it can
  anywhere else, so no separate redaction path exists for this field.
  Present on both a successful and a failed step's record alike. A page
  error does not change the step's status: the step record holds what
  the step measured. The verdict table reads an uncaught page error as a
  failure underneath the execution, which turns a pass `broke` unless an
  `@expects:page-error=<name>` tag of the scenario names it (see
  "Failures underneath"); a console error and a failed request stay
  evidence about the page.
- `actions` (included only when it has entries) comes from this step's
  trace chunk (`evidence.trace`, above): every Playwright call the step made
  through the `page` fixture, `expect` waits included, in the order the
  trace recorded them finishing. One exception: Playwright itself runs an
  internal watch for `console`/`weberror`/`requestfailed` events on every
  browser context, and that watch is not a call the step's own code made, so
  it is excluded from `actions` rather than reported as one. `expect` is deliberately not a fixture
  either (see "Context API"): a step reaches it the same way a Playwright
  test file would (`import { expect } from "playwright/test"`), and the
  trace records the call underneath that wrapper, at Playwright's own
  layer, the same place `goto`, `click`, and every other call already
  lands. Each entry
  is `{ "method", "expression"?, "selector"?, "url"?, "is_not"?,
  "timeout_ms"?, "ms", "outcome", "at" }`: `method` and the five optional
  fields are copied straight off the trace's own call, `ms` is that call's
  own duration on the trace's own clock, `outcome` is `"failed"` when the
  trace recorded an error on it and `"passed"` otherwise, and `at` (ISO
  8601) is converted from the trace's own monotonic clock into an absolute
  timestamp, landing `actions` on the same timeline `sections`/`polls`/
  `evidence.screenshots[].at` already share. The five optional fields are an
  allowlist, not everything the call carried: a `setContent` call's own HTML
  body, for one, can run to kilobytes, and nothing a step record is for
  needs it when trace.zip already has the whole thing. Capped at 100 entries, same
  convention as `page_events`, with the same sibling `truncated` field
  reporting the true total when the cap is hit: `"truncated": { "actions":
  214 }`. `evidence.attachments`' own truncation (above) reports through
  the same field too, as `truncated.evidence`, present alongside
  `truncated.actions` whenever both caps were hit in the same execution,
  either alone when only one was. Redacted the same single pass every other field is: a secret can
  land in a `url` or `selector` as easily as it can anywhere else, so no
  separate redaction path exists for this field either. A trace chunk that
  cannot be read at all (corrupt, or simply never opened because the step
  never destructured `page`) costs `actions` silently, the same
  measurement-must-never-break-execution rule every other evidence-reading
  field on this list already follows. The one loud exception is a trace
  format version this build does not recognize: guessing at an unverified
  shape is worse than reporting nothing, so `actions` is still omitted, but
  `nuka run`/`nuka do` also warn once, on stderr (`warning: trace format
  version <n> is not readable by this build; step actions were not
  recorded`), because a silently empty `actions` sitting next to a
  `evidence.trace` that plainly exists would otherwise read as "nothing
  happened" rather than "this build could not read it".
- Before, After, and AfterStep hooks have no step records (see docs/typescript/doors.md "Compat
  steps"). Their trace evidence therefore appears in the invocation entry in
  the scenario record's `hooks` array instead: `trace` (relative to the
  scenario's own directory, not a step record dir, since a hook has none),
  `actions`, and `truncated`, in exactly the shape above, present under
  exactly the same rules. A hook invocation carries no `sections`/`polls`
  alongside them: both come from a typed step's `section`/`poll` fixtures,
  and a hook has no fixture bag of its own to call either from, only a
  World (`this`). `actions`, read back out of the trace chunk itself
  rather than from anything the hook explicitly called, is unaffected by
  that gap. A hook invocation that never touched the browser opens no
  chunk and carries none of the three fields at all, the same as a step
  that never destructured `page`.
- `fixtures` (included only when it has entries) lists every `config.fixtures`
  entry this step's own bag resolution actually touched, `{ "name",
  "scope", "setup_ms"?, "at"?, "reused" }` (see "Fixtures" for the full
  shape and why `setup_ms`/`at` are only present on a freshly built entry).
  Teardown itself is not on this list: it runs after this step record is
  already closed, so a `scenario`-scope fixture's own teardown failure
  lands on the scenario record's `teardown_errors` instead (see
  "Fixtures").
- `run.json`'s `commit` is `{ "sha", "dirty" }`: the full 40-character
  sha the working tree was at when the run started, and whether
  `git status --porcelain=v2 --branch` (untracked files included) printed
  more than its `#` header lines then. It is measured once when the run
  starts, not once per pickle, so it holds even when a step edits a tracked
  file mid-run. It is `null` outside a git repository, before the first
  commit, and when the git call fails; the run itself never fails over it.
  The run summary reports it (below), so a reviewer sees which commit ran
  and whether the tree had uncommitted changes.
- `commit.working_tree` is the working tree when the run started, as one
  git tree id: every tracked file as it is on disk and every untracked file
  `.gitignore` does not leave out, with the state directory left out, since
  every run writes there. `dirty: true` is true for every uncommitted edit
  alike; two runs with the same `working_tree` judged the same bytes at the
  same paths. On a clean tree it is `HEAD^{tree}`, so a commit made after
  the run does not move it. It is measured beside `sha`, through a copy of
  the index in a temporary directory: the real index is never staged into
  or locked, only the files that changed since the last `git add` are
  hashed, and no file's contents are written to the object database (the
  ids are recorded with `update-index --info-only`); `write-tree` stores
  the tree objects of the directories that changed, which no ref reaches
  and `git gc` removes. It costs about 20 ms on a repository of 2,000
  tracked files, more for large untracked files, which are hashed on every
  run. An untracked repository nested inside is left out, and a submodule
  counts as the commit it has checked out. The key is absent where `sha`
  is `null`, when a git call fails, and in a run.json an earlier release
  wrote.
- `nuka verdict` compares it with the working tree as it is now. It
  reads the newest run that ended and never starts one, and it passes only
  when that run recorded this exact tree, ran whole files (no `:line`,
  `--tag`, or `--step`), and is green; the red findings it prints are the
  run's own, as run.json holds them, and only for a run that judged this
  tree. That is all a pass says. It does not say the change has a criterion
  of its own: a change no scenario touches passes while the criteria that
  were there still hold, so under `--base` the note `criteria-unchanged`
  says when no criterion is new or changed, and `run-without-base` says
  when the run had no base to prove a new one against. It does not say
  which feature files the run named. Outside git, or before the first
  commit, there is no tree to compare, and the note
  `working-tree-unknown` leaves the verdict to the run's own table. A step
  or a program that writes a file git counts moves the tree on every run,
  and the verdict stays `run-stale` until `.gitignore` leaves the file out.
- `nuka verdict --trailer` stamps a commit with the same answer, observed
  rather than enforced: one git trailer line,
  `Nukadoko-Verdict: <word> run <run_id> tree <tree id>`, and exit 0 whatever
  it says, a refusal included. The word is `passed` or `failed` for a run that judged this
  tree, `stale` for one that judged another, `none` when no run has ended
  (the line then ends there), and `unknown` when git gave no tree id. The
  tree is the one the run recorded, left out when it recorded none, so the
  stamp is checked later exactly: it speaks for a commit when the commit's
  `git rev-parse <commit>^{tree}` is that tree, and a commit of part of the
  working tree carries another. A `prepare-commit-msg` hook adds it with
  `git interpret-trailers --in-place --trailer "$(npx nuka verdict --trailer)" "$1"`,
  with a `cd` into the project inside the `$(...)` when the project is
  below the repository's top, since git runs the hook at the top and `$1`
  is a path from there.
  The stamp blocks nothing, and that is its use: a team counts how often
  the plain `nuka verdict` would have blocked before it lets it block.
- A run's step records are stored under `.nukadoko/runs/<run_id>/steps/<id>/`,
  beside its `run.json`, and a `nuka do` step record under
  `.nukadoko/do/<id>/` (see "Artifacts"). Both are
  local working measurements; what a person keeps is the run summary on the
  pull request (below).

**The run summary.** Records are written for a machine and an agent. Each
`nuka run` that runs at least one pickle also writes one Markdown summary of
the whole run, for the person who reviews it. It is rendered from the run's
`run.json` document alone, by one pure function, after every record and
run-scope hook, so a `--concurrency` run gets one summary from the parent,
not one per worker, the summary cannot say what `run.json` does not, and a
summary can be rendered again from a `run.json` copied off a CI machine. It
holds:

- the line `<!-- nukadoko:run -->` first, so a CI step can find and update a
  pull request comment it posted earlier;
- a title with the run's verdict (the exit code's, so an AfterAll failure
  with every scenario green still reads `failed`, with a sentence saying the
  failure was outside every scenario that ran, which names each system whose
  program did not start, with its log), how many criteria, and how many
  rows have each word that some row has;
- under `--step`, one sentence that the run was walked (`nuka run --step
  --headed` when it was headed), with its pauses and the longest, and
  that it is not the run a reviewer approves (see "A walk with a person");
- under `--base`, one line that names the ref and its short commit, counts
  the criteria `unchanged`, `changed`, `new`, and `removed`, and says
  whether the mapping changed, naming what did (each changed file, the
  config's mapping part, the environments whose conditions changed,
  `defaultEnvironments`);
- the verdict table (see "Verdicts"): a row per criterion, by feature path
  and line, then the removed ones, with its verdict, its location, name,
  and condition tags, under `--base` a `change` column (with `renamed
  from` and the ref's place for a renamed row), and a column per system and
  environment, named `head <environment>`, `base <environment>`, or `old
  <environment>`, whose cell reads `pass`, `fail@<line>`,
  `broke@<line>`, `stopped@<line>`, `flaky@<line>`, or `·`, with `(control)` for a
  control and the number of runs when there is more than one, and, when
  any row has one, a `seen` column: the line of each Then of the
  criterion's head execution (the first that did not pass, else the
  first) linked to the first place it can be seen, its first screenshot
  in `judged_view` (see "What the pages showed"), or, for a Then that read
  no page and whose step sent requests, its `http.jsonl`;
- one line for each red row: its location, its name, and the row's
  reason, and under it, for a cell that ran, where its first execution
  that did not pass stopped (the first step that did not pass or skip,
  otherwise the first failed hook), the first line of that error, each
  `used` step whose process exited nonzero with its exit code and the
  first line of its stderr, or of its stdout when stderr is empty (as on
  stderr), the last command the step ran through `runCommand` that did
  not exit 0, the record's path, and for a Then `seen` with each place it
  can be seen, after `base:` or `old:` for a cell of that system;
- "What this run does not show", when `run.json` has `limits`: one item
  per kind, in the order "Records" lists them, with its name, its kind
  in a code span, and its count, then the sentence its entries share and,
  when every entry of a group of several has the same one, its `do:` or
  `fix:`; then one line per entry with its location and text (its
  environment in a run of several), or its system, its `detail`, its
  record, and its own `do:` or `fix:`. A kind with one entry about the
  whole run (`left-out`, `check-skipped`) is one line. The list is
  computed again from the other fields of `run.json`, never read from
  its `limits`:

  ```text
  ## What this run does not show

  Each item below is something the verdicts above do not cover, listed under its kind in run.json's `limits`.

  - **Static check skipped** (`check-skipped`): the run started with `nuka run --no-check`, so no finding of `nuka check` held it back; do: `nuka check`
  - **Held, and no control failed at a Then** (`control-not-proving`, 1): a control of each criterion below ran where its conditions do not hold, and none failed at a Then, so nothing shows its Then notices the behaviour is absent
    - `features/orders.feature:3` criterion 3: no control failed at a Then where its conditions do not hold (reorder-off: broke@4); record `steps/c`; fix: make the steps before the Then run where its conditions do not hold, so the Then is what fails there
  ```
- the condition: the short commit sha and whether the tree had uncommitted
  changes (from `commit`, or "unknown" without one), each environment and its
  target version, every browser a scenario launched, followed by "headed" under
  `--headed`, or "none launched", the
  `selection` (`partial` says a line target left out other scenarios of its
  file), `order: shuffled, seed <n>` under `--order shuffled` (nothing in
  file order), `proof runs: <n>` when `--proof-runs` is not 2, the nukadoko
  version, the run id, and the start and finish times;
- under `--base`, "Removed criteria": each removed criterion's location
  and name, and its sentences at the ref in a `gherkin` block;
- "Changed paths", when run.json has `paths`: a heading per pair that
  names what it switches, a count line, and each criterion whose path
  changed or is open, at most 20 per pair, with each step's differences,
  then the differences on tables that hold bookkeeping or infrastructure
  (see "Execution events");
- "Flags", when run.json has `flags`: one line per flag and side, with
  how many criteria evaluated it there, their counts by verdict,
  `only in controls` for the ones seen there only in controls, and each
  gate its lines named (a line that named none adds nothing), then
  `only this side was evaluated` for a flag's only side, and `no flags
  list that was read declares this side` for a side no list declares; a
  declared side no criterion evaluated says so instead; and each system
  whose flags list was not read (see "Execution events"); a control
  character in the program's text is written as its `\u` escape, so a
  name cannot end the line;
- "Routes", when run.json has `routes` or a head system's routes list
  was not read: how many of the listed routes head steps requested; the
  ones they never requested, apart from those whose handler a request
  reached through another route; the requests to a route the system's
  list does not name, and the ones the program matched to no route, each
  with its count; and each system that read no routes list (see "Lists").
  A line names 20 routes at most and counts the rest;
- "Claims", one entry per Then that declared claims: its location and
  sentence, its environment in a run of several, `control` for a
  control's, the number of readings when there was more than one, for a
  failed step that declares `settled` the reading it settled on (`settled
  on reading 4 (screen equal "scoring")`) or `not settled`, each request
  that was in flight on the reading the claims were judged on (`read with
  a request in flight (GET <url> on page 1, sent during the step at line
  9)`, see "What the pages had received"), `seen:` with a link to each
  file of its `judged_view`, `(taken <n> ms after the reading)` after one
  taken 100 ms or more after it, or a link to its step's `http.jsonl` for
  a Then that read no page and whose step sent requests, and under
  it one line per claim, in the words of its failure message with the
  outcome after them and `measured: <channel>` or `measured: none`, then
  `expected measured` for an expected value from `from` or `observe`
  (see "Claims");
- "Findings", when the run raised any finding other than a failed scenario
  (a warning such as a file that was not written or a teardown that
  failed), one line each with its severity, code, location, and message;
- for a failed run, each failed scenario's `do`, the `nuka run
  <feature>:<line>` command, with `--env` naming the environment it failed
  in when the run had one, or in a shuffled run the command that replays
  its order (see "Order").

It is written to `.nukadoko/runs/<run_id>/summary.md` every time,
appended to the file `$GITHUB_STEP_SUMMARY` names when that is set (GitHub
Actions sets it for every step, so the job's summary page shows the run with
no configuration). Its links (`seen`) are relative to the run directory,
where `summary.md` is, so they open from `summary.md` itself, from a copy
of the run directory, and from `nuka report --format markdown --out` written
into it; on the job's summary page and in a pull request comment they lead
nowhere (see docs/ci.md). `nuka report --format markdown` prints the same text for
any finished run, and `--out <path>` writes it to a file, such as one a CI
step posts as a pull request comment. Error text in it is `run.json`'s, so secrets are
already redacted. A summary that cannot be written is a warning
on stderr; it never changes the exit code. A `run.json` that cannot be
written fails the run with a `run-result-not-written` finding, which the
summary and the `--json` document carry too (run.json is written before
the summary is rendered, so a run whose run.json was not written never
reads as passed): every later command reads a run from
`run.json`, so a green exit without it would claim a record that does not
exist. A `sources.json` that cannot be written fails the run the same
way, with `run-sources-not-written`: without it `nuka report` cannot
render the run. It is written first, so its finding is in the summary,
in `run.json`, and in the `--json` document. The `run` location line is
printed only for a `run.json` that was written. The `steps` location
line counts the step records its directory holds, a tree system's under
`--base` among them. A setup failure, which writes no record, writes no summary.

## Environments and secrets

Nukadoko provides execution infrastructure that Cucumber did not provide:

- **No state carries across calls.** Each scenario under `nuka run` and each
  `nuka do` call starts clean. A step that needs login state gets it from a
  fixture, or from a Given step its feature names.
- **Environments** name deployment targets, in the config's `program` (see
  "Program"). Each environment can override how the program is reached,
  and define `envFiles`, `policy: "read-only"`, and an optional `version` probe.
  The read-only policy refuses mutating steps. Each step record stores the
  probe result as `target_version`. The run summary states each environment
  and version, so a reviewer knows the deployment where the run was green.
- **Secrets** use git to classify their *origin*. An ignored or untracked env
  file is a secret source. Nukadoko does not distinguish between those two git
  states. Every value in a secret source is a secret without a declaration.
  A tracked env file is plain configuration only when its working tree matches
  HEAD, because that is when its values are the committed ones. Uncommitted
  edits, staged or unstaged, make that file a secret source: the values on
  disk are not the committed values. Outside a git repository, nukadoko
  treats every envFile as a secret source.
  Origin and *handling* are separate questions. `secrets.public` makes one key
  from a secret source plain and prevents its redaction. `secrets.redact` tells
  nukadoko to redact one key from a tracked file. This instruction preserves
  git's origin classification. It prevents the value from spreading to a new
  surface, such as a terminal, CI log, pasted bug report, or agent transcript.
  Both origins use the token `{{secret.NAME}}`. There is no separate
  `{{redacted.NAME}}` marker, so readers need to recognize only one redaction
  form. A key cannot occur in both `public` and `redact` because the two lists
  give opposite instructions. Nukadoko reports this conflict as a config error.
  The executor redacts secret values from either origin when it writes a step
  record surface: `record.json`, the stdout copy from `do`, or http.jsonl.
  What project code prints on stdout or stderr during `nuka run` (a
  worker's included) and `nuka do` reaches stderr with the same values
  redacted, from the moment the env files are read. A value split across
  two writes is not found.
  A finding of `nuka run` that quotes such output, such as `worker-output-unreadable`, holds the same redacted text in run.json and the summary.
  In a serial `nuka run` and in `nuka do`, a child process that project code starts with inherited stdio (`stdio: "inherit"`) writes to file descriptors 1 and 2 directly, so nothing it prints is redacted on either.
  To keep it redacted, run with `--concurrency`, where the parent reads each worker's streams through pipes, or start the child with `stdio: "pipe"` and print its output from the step.
  A step's `run` cannot control this process.   Each loaded value is removed
  in every spelling below, and each spelling is replaced by the same
  `{{secret.NAME}}` token. The spellings are the value itself, the
  percent-encoded form `encodeURIComponent` produces, that same form with
  each `'` written as `%27`, the `application/x-www-form-urlencoded` form
  `URLSearchParams` produces, and the JSON-escaped form `JSON.stringify`
  writes inside a string. The quotes `JSON.stringify` adds are not part of
  that form. A URL href uses the `%27` spelling and still writes a space as
  `%20`. `URLSearchParams` writes a space as `+`, and it percent-encodes
  `!`, `'`, `(`, `)`, and `~`, which `encodeURIComponent` leaves as
  themselves. A query string therefore loses a secret that was encoded in
  any of those ways before it was logged, and text that already holds JSON
  loses a secret whose quotes or backslashes were escaped. A form that is
  itself some key's loaded value uses that key's name, the alphabetically
  first name when several keys share the value.
  A percent-encoded, form-urlencoded, or JSON-escaped form that no key
  loaded as its raw value uses the alphabetically first key that produces
  it. Longer forms
  are replaced first, so a shorter secret cannot take a bite out of a
  longer one. A JSON number that equals a numeric secret is left as a
  number. Matching it would rewrite ordinary counts and timings whenever
  they happened to equal a loaded value, and it would change that field's
  type. The decimal digits are still removed wherever they appear as text.
  Each env file gives its own values: a key that a tracked file holds as a
  placeholder and a later, untracked file holds for real has both values
  redacted, whichever one a step reads.
  Values shorter than four characters are never redacted, in any form,
  including values named in `redact`. A trace id of a system, and a
  `traceparent` value that holds one, is never redacted either, even where a secret occurs inside it (see "Trace context and
  the program's log"). Nukadoko
  redacts only values that it loaded, a step registered, or a
  `redactFields` field carried (below). It does not guess that some other
  text in a step result is a token. A value from a tracked env file that matches HEAD remains plain
  on all record surfaces unless `secrets.redact` names it. Those surfaces
  include an agent transcript, which did not exist when `.gitignore`
  classified tracked and untracked files.
  Therefore, repository membership does not classify that new surface.
  A screenshot nukadoko takes (a scenario's final screenshot, a pause's
  view) covers with a black box each element, in every frame, whose text
  holds a loaded secret as written, and each input or textarea whose value
  does; when those elements are not found within 5 seconds, no screenshot
  is written. A secret split across elements, drawn on a canvas, shown in
  an image, or written in another spelling is not covered, and the search
  ignores case, so it can cover a little more than the secret. Traces are
  not redacted: their screenshots and DOM snapshots hold the page as it
  was, and so does a screenshot a step saves itself. The state directory
  is sensitive.
  **A token the program issues at run time** (an OAuth `access_token` in a
  token response, the token a tenant-creation response carries) is in no
  env file, so nothing above redacts it. Two declarations make it a secret
  from the moment nukadoko learns it. A step that obtains one registers it:
  `secret(name, value)`, an import from `nukadoko` in TypeScript, or
  `Nukadoko.secret(name, value)` in Ruby, returns the value unchanged, and
  from that call on every surface writes it as `{{secret.NAME}}`, in every
  spelling above. It is an import and not a fixture because it needs
  nothing the executor gives one step, so a fixture, a hook, or a helper
  can call it too. The name is letters, digits, and underscores, not
  starting with a digit. A value that is not a string, or that is shorter
  than four characters, is refused with an error that does not quote it:
  such a value would never be redacted, and a step that reads as if it had
  been taken care of would leave it in every record. The config's
  `secrets.redactFields` lists JSON keys and form field names, such as
  `["access_token", "refresh_token"]`. When the body of a request or a
  response that http.jsonl keeps holds one of them with a string value,
  that value joins the run's secrets the same way, as
  `{{secret.field:NAME}}`. A colon is in no env key and no registered
  name, so the token says which config entry made it. Only parsed fields
  count: the body is read as JSON, at any depth and inside arrays, or,
  when it is not JSON and has the shape of a form (`name=value` pairs
  joined by `&`, with no white space), as form parameters. Text that
  merely mentions the name is not a field, a field whose value is a number
  or an object is not taken, and a body longer than 32 KiB, or one
  nukadoko did not read to its end, is not parsed. There is no default
  list: a field such as `password` can be what a Then reads, and a list
  nukadoko chose would redact it without the project saying so. A
  suggested start is `access_token`, `refresh_token`, `id_token`,
  `client_secret`, and `password`. A value either way stays a secret for
  the rest of the invocation: every later step and scenario of the run,
  every later environment's pass, `nuka do`'s one step, and stderr. The
  step that learned it has its own files redacted once more when its
  record is written, so the http.jsonl line of the response that carried
  the token holds `{{secret.NAME}}` too. The files of an earlier step are
  not rewritten: they were finished evidence before the token existed, and
  a value an earlier step already wrote stays there. Under
  `--concurrency`, a worker passes each such value to the parent, which
  writes the system's `program.log`; a line the program writes before the
  parent hears of the value keeps it. A value shorter than four characters
  in a `redactFields` field is not redacted, as for an env file.
  `nuka check` refuses a `redactFields` entry that is not a non-empty
  string as an invalid config.
  `nuka check` never prints a key's value. It reports two warnings. The first,
  `secrets-redact-key-too-short`, warns when `secrets.redact` names a value that
  is too short for redaction. For a tracked env file that matches HEAD, the
  second, `tracked-secret-looking-key`, warns when a key name suggests a secret
  but `secrets.redact` does not name it. A name suggests a secret when it
  contains `SECRET`, `PASSWORD`, `TOKEN`, or `CREDENTIAL`, or when `KEY` is a
  whole underscore-delimited token of it (`KEY`, `API_KEY`, `KEY_ID`,
  `PUBLIC_KEY_URL`). A name that only contains the letters, such as
  `KEYWORD`, `MAX_KEYS_PER_PAGE`, or `APIKEY`, does not suggest a secret.
  This name heuristic controls only the warning. Redaction depends only on
  git's classification (untracked, ignored, or a tracked file that differs
  from HEAD, versus a tracked file that matches HEAD) and `secrets.redact`.
  `nuka check` also warns about the other two findings:
  `secrets-public-key-unknown` and `secrets-redact-key-unknown` name a
  `secrets.public` or `secrets.redact` key that no configured envFile defines.

Configuration lives in `nukadoko.config.ts` and uses `defineConfig`. The table
lists each accepted key. A key with more details points to a later paragraph
or to the section for its feature. nukadoko reads the file's default export.
A file with no default export, or a Promise as that export, is a
`ConfigError` that names the file. A named export is not the config. The
object itself is what loads, including `export default defineConfig({ ... })`.
The file is read from the directory `nuka` runs in, never from a parent
directory. Where neither `nukadoko.config.ts` nor `nukadoko.config.mts`
exists, every command that reads the config writes one line to stderr that
names that directory and the defaults that apply. When a parent directory,
up to the nearest one that holds `.git`, has a config, the line also names
that file relative to the current directory, and `nuka scaffold` refuses to
write, since a step file there is not one that config reads. `nuka init`
writes the file and prints no such line.
`export default {}` is the empty config and receives the same defaults as a
missing file.

| Key | What it holds |
| --- | --- |
| `featuresDir` | feature files and step code, `nuka run`'s own unattended set (default `features`, Cucumber-style) |
| `additionalFeatureDirs` | extra directories `nuka check` binds vocabulary against, without joining `featuresDir` (default `[]`, below) |
| `envFiles` | env files every environment loads; an environment in the config's `program` appends its own (below) |
| `stateDir` | where nukadoko writes at run time (default `.nukadoko`, see "The state directory") |
| `retention` | how long measurement stays: `runs` (default 20) newest runs kept whole, `adHocDays` (default 7) for a record no run owns (see "Artifacts") |
| `browserType` | which Playwright engine the `page` fixture launches: `chromium` (default), `firefox`, or `webkit` (below) |
| `browser` | Playwright's own `LaunchOptions`, passed to that engine's `launch` (below) |
| `browserContext` | Playwright's own `BrowserContextOptions`, passed to `browser.newContext()` (below) |
| `requestContext` | the matching `newContext` options for the `request` fixture (below) |
| `showRequests` | experimental: draw each request a step sends from its own process on a traced page (default `false`, below) |
| `judgedView` | whether a Then that reads a page keeps a view of each open page right after its judged reading (default `true`, see "What the pages showed") |
| `secrets` | `public`/`redact` lists that adjust a key's redaction handling, and `redactFields`, the body fields whose values the program issues as secrets (above) |
| `parameterTypes` | custom cucumber-expressions parameter types (below) |
| `worldParameters` | object a compat World receives as `parameters` (default `{}`, below) |
| `fixtures` | user-defined fixtures (see "Fixtures") |
| `fixtureTimeout` | default setup/teardown timeout per fixture instance, in ms (see "Fixtures") |
| `stepTimeout` | how long a typed step's own `run` may take, in ms (default 1,200,000; `defineStep({ timeout })` overrides it, compat steps are not covered) |

`additionalFeatureDirs` defaults to `[]` and has a different purpose from
`featuresDir`. `featuresDir` defines the set that runs unattended. With no
argument, `nuka run` processes exactly that directory. The additional list
does not widen the run set. Static checks bind vocabulary against both
`featuresDir` and `additionalFeatureDirs`. Thus, `nuka check` with no argument
walks the wider set. Pattern binding is a project property,
independent of the current unattended run. A feature for a change that has
landed, kept outside `featuresDir`, belongs in `additionalFeatureDirs` (see
"Review"). Its steps then count as bound instead of producing
`pattern-unbound`, but the feature does not run unattended. A feature that
describes a core product path moves into `featuresDir` and needs no
additional entry. A missing entry
is a config error. `nuka check` reports `additional-feature-dir-missing`.

That feature walk skips `node_modules` and any directory whose name starts
with `.` at every depth, for `featuresDir`, for each `additionalFeatureDirs`
entry, and for a directory passed to `nuka run`. Step discovery skips those
same directories. A `.feature` file inside one is not part of `nuka check`
or `nuka run`, and the skip reports nothing.

`browserType` selects the Playwright engine that the `page` fixture launches. The
choices are `"chromium"` (default), `"firefox"`, and `"webkit"`. It is separate
from `browser` because Playwright's `LaunchOptions` type has no engine key.
Playwright selects an engine through the called `launch` function. An option
does not select it. Putting the selector in `browser` would add a field that
`LaunchOptions` does not accept. This would break the contract that passes the
Playwright type through unchanged. Firefox and webkit each require their own
binary (`npx playwright install firefox` or `webkit`). Only a launch can show
whether the binary exists, so `nuka check` makes no claim. At launch time,
Playwright reports a missing binary without interception or revised wording.
The scenario record `browser` field stores the measured engine and version
that the run launched (see "Running").

`browser` directly accepts Playwright's `LaunchOptions` type. zod checks only
that the value is an object. The type comes from `defineConfig`, so `tsc`
reports a typo as it does elsewhere in `nukadoko.config.ts`. Repeating the
Playwright options in zod would require an update for every new option. Until
that update, config authors could not use the new option. Nukadoko passes
`browser` to the selected engine's `launch` method unchanged.
`browserType` selects that engine. When omitted, Playwright uses its default,
`headless: true`. Options such as `viewport` belong to a different Playwright
type for `newContext`. This key does not accept them. See `browserContext` and
`requestContext` below.

`browserContext` and `requestContext` configure the two `newContext` calls.
Nukadoko builds `browser.newContext()` when a step bag names `page`. It builds
`playwrightRequest.newContext()` when a step bag names `request`. These calls
use different Playwright option types, so each has a separate config key. Both
keys follow the `browser` policy and use Playwright's type directly. This makes
options such as `ignoreHTTPSErrors` available for local targets with a
self-signed certificate. Previously, neither fixture could set that option.
Both keys reject `baseURL` with an error that gives the reason:
the system's URL, from `serve` or `url` in the config's `program`, is the
single source for the base URL, and a second one could disagree with it. `storageState` passes
through to Playwright unchanged, so a project that keeps a login state file
names it here.

`showRequests` is experimental and defaults to `false`. A request a step
sends from its own process (the `request` fixture, `fetch`, `node:http`) has
no page, so the trace viewer shows a blank screen beside it, or no trace at
all for a step that only calls an API. With `showRequests: true`, nukadoko
draws each such request on a page of its own, in a browser context the step
cannot reach, and traces that page: one trace group per request, named like
`POST /notes → 201`, with the body sent and the body received. The page shows
the http.jsonl line as written, after redaction, so it holds no value
http.jsonl does not. The trace is written beside the step's `trace.zip` as
`requests.zip` (a hook's as `<chunk>-requests.zip`) and listed in
`evidence.requests_trace`. Its actions are not in the step record's
`actions`, because they draw the page and are not the step's own. A page
request is not drawn: the page is already on the screen. The page opens in
the scenario's browser, which it launches on the first request when no step
has, so it needs the `browserType` binary installed. When it cannot be drawn,
the run warns once with `show-requests-failed` and every step runs as it
would without it.

A `parameterTypes` entry registers a custom cucumber-expressions parameter
type with the shape `{ name, regexp, transformer? }`. For example,
`{ name: "negation", regexp: /( not)?/, transformer: (s) => s === " not" }`
lets a pattern bind `will{negated:negation} return` to a plain `z.boolean()`
args key. Registration belongs in config because config is executable
TypeScript. The version probe is a function for the same reason. Nukadoko has
no support-file format for this registration. Names must not conflict with
built-in types. A project-specific definition of `{int}` would silently change
each pattern that uses it. The transformer performs coercion. It runs
with that scenario's World as `this`, and a Promise it returns is awaited
before the step runs. The args schema remains the contract.

`worldParameters` is the object a compat World's constructor receives as
`parameters`, which glue reads as `this.parameters`. cucumber-js takes the
same object from its configuration or from `--world-parameters`. The
default is `{}`. Config is the only place it is set. A command line flag
beside the key would be a second source for one object, and the two could
disagree. The value must be a plain object. An array, a string, or `null`
fails config load, so a step never sees an empty object in its place.

An environment is an entry of `environments` in the config's `program`
(see "Program"). Besides the program's own fields, it holds `envFiles`,
`policy: "read-only"`, and `version: () => string | Promise<string>`.
Its `envFiles` follow the config's `envFiles`, and later files win.
This order provides the common and override layers familiar to dotenv users.
A path that is not on disk contributes nothing. `nuka check` warns with
`env-file-missing`, or with `environment-env-file-missing` when the path
belongs to one environment. A path that is present but cannot be read, or
a directory at that path, stops setup. The refusal is
`env-file-unreadable`, exit 2, under `nuka check`, `nuka run` (with or
without `--no-check`), and `nuka do`, and it names the
configured path and the errno. The same read fills the `env` fixture and the secret set, so
the two agree on whether the file was loaded.
Only an environment can define `policy`, `version`, and `conditions`.
Without `--env`, `nuka do` uses the environment named `default`, which
needs no entry, and so does `nuka run` when no environment declares
`conditions` (see "Verdicts"). An entry named `default`
is still allowed, and `policy: "read-only"` on it is what keeps a `nuka do`
typed without `--env` from writing anywhere. An explicitly named
environment must exist because its name asserts that it exists. The `version`
probe is a function because the config is executable TypeScript. A URL and
jsonPath DSL would only provide a more complex form of `fetch`. The tool calls
the probe once per run with a 10-second budget. An exception or timeout removes
only `target_version`; it does not stop the run.

An env file is `KEY=VALUE` text. The `env` fixture and the secret set read it with
the same parser. Comments, quotes, backslash escapes, and a value that spans
lines follow dotenv's default parser. The separator is `=` only. A `:` is
not a separator. Line breaks are LF, CRLF, or a lone CR. When a value spans
lines, the breaks inside the value are LF, whichever break the file used.
A blank line is ignored. A line whose first non-whitespace character is `#`
is a comment. `export` followed by whitespace is an optional prefix. The
first `=` separates the key from the value, and whitespace around it is
removed. The key is the remaining text before that `=`, and it must not be
empty. It is not limited to ASCII letters. A later binding for the same key
replaces an earlier one. `$NAME` is not expanded.

An unquoted value runs to the end of the line or to a `#`. That `#` starts
a comment even with no space before it. The value is trimmed, and it may
contain `=`. A value in double quotes, single quotes, or backticks may span
lines. A backslash immediately before the closing quote keeps that quote in
the value. After the closing quote, the rest of the line may only be
whitespace or a `#` comment. Anything else means the line is read as
unquoted text, quotes included. In double quotes, `\n` becomes a newline
and `\r` becomes a carriage return. A backslash before either pair is not
special, so `\\n` is a backslash followed by a newline. Single quotes and
backticks do not expand escapes. A quote that never closes is ordinary text
on its own line, including the quote character, and the next line is read
on its own.

A line that is not blank, not a comment, and not part of a binding is
skipped. `nuka check` reports it as `env-file-skipped-line`, a warning. The
finding names the file and the line number, never the text, because that
text may be a secret. The run still loads every binding it could read.

This example defines `envFiles` and `fixtures`; its environments are in
the config's `program` (see "Program"):

```ruby
Nukadoko.config(envFiles: [".env"])

Nukadoko.fixture(:tenant) do |use, request:|
  t = create_tenant(request)
  use.(t)
  destroy_tenant(request, t)
end
```

```ts
export default defineConfig({
  envFiles: [".env"],
  fixtures: {
    tenant: async ({ request }, use) => {
      const t = await createTenant(request);
      await use(t);
      await destroyTenant(request, t);
    },
  },
});
```

### The state directory

Nukadoko writes all run-time data under `.nukadoko/`. `init` adds this directory
to gitignore, and the data is not for commits. The data falls into two
kinds, measurement and export (see "Artifacts"):

- `runs/<run_id>/`: one directory per `nuka run` invocation, holding
  everything that run measured, so CI uploads one directory per run and
  retention and `clean` remove one (see "Artifacts"):
  - `run.json`, the run's result, and `summary.md`, its run summary (see
    "Records"); `sources.json`, the text of every feature file the run
    parsed, so `nuka report` can render the run from this directory alone
  - `steps/<id>/`: one directory per step record: the record JSON and its
    evidence files (trace.zip, screenshots, http.jsonl)
  - `scenarios/<id>/`: one directory per scenario run that wrote evidence
    of its own: the scenario's final screenshot, and one trace chunk per
    Before/After/AfterStep hook invocation that touched the browser (named
    uniquely per invocation, e.g. `hook-before-0.zip`,
    `hook-after_step-1-2.zip`, since more than one hook can share this one
    directory, unlike a step, which never shares its own `steps/<id>/`),
    mirroring Playwright's own per-test `test-results/` convention one
    level up. No whole-scenario trace.zip here: each step's own trace lives
    under that step's own `steps/<id>/` instead (see "Running"). A
    scenario that wrote none of these leaves no directory: its entry in
    `run.json` is its record
  - `exports`: every file `nuka report` wrote of that run under the state
    directory (Allure results, containers, and attachments, and a messages
    stream or summary written there with `--out`), one root-relative path
    per line. It is what lets a run's export output leave with the run, and
    what a second render of the same run replaces. It carries no status or
    timing: `run.json` does
  - under `nuka run --step`, `pauses/<n>/`: pause n's views of the open
    pages and `http.jsonl`, what they sent while the walk waited; and
    `answers/<n>.json`, the answer `nuka step` wrote to pause n (see "A
    walk with a person")
- `do/<id>/`: one directory per `nuka do` step record, the same shape as a
  run's `steps/<id>/`. A `nuka do` call belongs to no run, so its record
  sits apart from every run directory
- `walk.json`, `walk.lock/<n>`, and `walks-reported/<n>`: the state of the
  newest walk, which run holds the walk, and each walk whose end a `nuka
  step` call printed (see "A walk with a person"). They are neither
  measurement nor export: the next walk replaces them, and together they
  number the walks
- `export/allure-results/`: where `nuka report --format allure` writes
  by default, holding at most the runs `runs/` holds, since a run's files
  leave with the run (see "Artifacts"), and safe to delete whenever a fresh
  Allure launch is wanted; `init --allure` also creates it empty, since
  Allure's own CLI refuses to start against a missing directory but
  accepts an empty one, letting `allure watch` already be running before
  the first render

The routine removal is retention, which `nuka run` applies itself at the end
of every run (see "Artifacts").
`nuka clean [--dry-run] [--json]` deletes both kinds at once: every
run directory, every `do/` record, every file under `export/` that a run's
exports manifest names, and the contents of `export/allure-results/`.
It keeps the run directory of a walk that is live, since its run still
writes there and `nuka step` answers through it, and says so with the
note `walk-run-kept` (`kept` in its `--json` plan); while a walk is
starting, it keeps every run directory with no `run.json`, since that
walk's run may have made one before walk.json names it. It never removes
`walk.json`, `walk.lock/`, or `walks-reported/`.
Every other entry of `export/` stays, such as the Allure history file, an
`allure generate` report, or a file a person put there: nukadoko removes
only what it wrote. It is also the operation for an `allure-results/`
directory written before runs kept a manifest of their files, which
retention never touches. It also lists and removes the `cache/` and
`records/` directories an earlier release wrote under the state directory,
which nothing reads any more; `cache/sessions/` held each session's
browser storage state, cookies included. Its `--json` plan names them in
`legacy`. A report written with `--out` outside the state
directory is the caller's file, and `nuka clean` does not read or remove it.
Once the run directories are gone, it removes each git worktree
registration whose directory was under `runs/`: the base tree of a
`nuka run --base` that was killed before it could remove its own.
A results directory that existed is recreated empty, so an `allure watch`
pointed at it keeps finding it; an empty one is not listed, so a clean
right after a clean prints `ok: nothing to clean`; and a results directory
that did not exist is not created.
The command never touches `export/allure-history.jsonl`. This file is beside
`export/allure-results/`, outside that directory. It is the only artifact under
`.nukadoko/` that a new run cannot reproduce.

The repository contains the durable artifacts: feature files and typed steps.

## Review

A person decides whether a change meets its acceptance criteria, and nukadoko
gives that person two things to read: the feature file, and the run
summary (see the run summary under "Records"). The feature says what was
agreed, in the reviewer's own words. The run is the evidence for it, and
the summary states that evidence: these scenarios ran at this commit,
under these conditions, with these measurements, and, under
`nuka run --base <ref>`, these criteria are unchanged, changed, new, or
removed since the base, each new or changed one failed a Then against
the base's code or did not, and each unchanged one still passed under
the base's steps when the steps changed (see "Verdicts"). nukadoko makes
that claim and no other: it does not decide who approves, and it does
not record the approval. Where approval is recorded is the team's
process, outside nukadoko: a pull request review, a change ticket, or an
audit log can each point at the run by the commit and run id the summary
names, and a later change shows up as a new run with a table of its own.

A green run is a past-tense claim, "these scenarios passed at commit X", and
the summary states it that way: the commit, whether the tree had uncommitted
changes, the environment, the browsers, and the times. It makes no claim
about the software after that commit. This scope prevents the decay of a
requirements traceability matrix, which claims to describe the current
system and drifts with every change.

The ticket needs no link field either. A tag and the free description under
`Feature:` carry the ticket id, its URL, and the criteria in the reviewer's
own words, and the diff shows all of it. nukadoko has no concept of a ticket.
It has no plan subsystem or reasoning field: the feature file and its bound
typed steps answer what would prove the criteria, and the reviewer decides
during the pull request review whether the scenarios express them.

After the change lands, the project chooses the feature's future role. Most
acceptance criteria describe a requested change; once it lands, another run
has no remaining claim to confirm. Such a feature can stay outside
`featuresDir` and be listed in `additionalFeatureDirs` (see "Environments
and secrets"), so static checks keep binding its steps while
nothing runs it unattended, or it can be deleted. Some scenarios describe a
lasting path through the product. Those features move into `featuresDir`,
where `nuka run` selects them on each future commit.

### The acceptance loop

An agent follows this process for a ticket's acceptance criteria:

1. Read the vocabulary: `nuka steps --json`, then `nuka describe <step>`
   for the contract of anything that looks relevant.
2. When an operation is missing, `nuka scaffold <name>`, implement it, and
   exercise it alone with `nuka do` until its step record looks right.
   When the feature is written first, `nuka scaffold --feature <file>`
   writes one stub for each of its lines no step matches.
3. Write the feature. A tag and the description under `Feature:` carry the
   ticket id and the criteria in the reviewer's words; the scenarios are
   those criteria translated into the vocabulary.
4. `nuka check <feature>` (undefined steps, pattern/schema mismatches, a
   Then bound to a step that runs) before anything runs. Pass the path
   unless the directory the feature lives in is listed in
   `additionalFeatureDirs`: a bare `nuka check` walks `featuresDir` and that
   list, so a feature deliberately kept outside `featuresDir` and named
   nowhere else is exactly what it does not reach.
5. `nuka run <feature>` until green. A `<feature>:<line>` run is fine while
   debugging; its summary covers only the scenarios it selected.
6. Open the change for review, such as a pull request. CI runs the
   feature and publishes the run summary beside it (see `docs/ci.md`),
   with `--base <base>` naming the change's base.
7. A person reads the feature and the summary. The run is the evidence;
   where the person records their approval is the team's process. The
   table the summary opens with says, for each criterion, what changed
   since the base and whether a system where its behaviour is absent
   showed it fail (`proven`), only that it passed (`held`), or neither
   (`unproven`), and whether an unchanged one still means what it meant
   (`moved` when it does not) (see "Verdicts").

Steps 1 through 4 contain the work. New typed steps and the feature are
ordinary review material. Steps 5 and 6 are mechanical. Step 7 is the
one judgment nukadoko leaves to a person: whether the scenarios say what the
ticket asked for, and whether the run that the summary describes is the one
that counts.

This loop starts from criteria. An exploration joins it at step 3: the agent
that ran the `nuka do` sequence knows each step and its args, and writes the
scenario from them, keywords and claims included. `nuka check` then reads
the lines back against the vocabulary before anything runs.

## Allure results

`nuka report --format allure` writes one Allure test result for each scenario execution of one finished run.
It reads the run directory alone: run.json, the step records, and `sources.json`, the feature text the run parsed.
A run directory copied off a CI machine therefore renders the same results as the one in the project that ran it.
Such a directory is untrusted input, so every path a record names is resolved, symlinks included, and read only while it stays inside the run directory.
A run of this project's own gets no wider reach: a directory copied into the state directory counts as one, and every file `nuka run` records is inside its run directory.
The files the report opens itself (run.json, `sources.json`, each step's `record.json`, and the run's `exports` manifest) are held to the same rule by their real path, so a symlink among them is not followed out.
A run directory under `<stateDir>/runs/` that is a symlink is refused with `run-invalid`, since every check above takes the run directory as its root. A run directory named by a path outside `runs/` is the caller's choice, and its real target is that root.
A path that leaves is not read: it is a `report-incomplete` finding, and the file it names never reaches the results or the messages stream.
A run.json whose `run_id` is not the one path segment `nuka run` generates (`run-YYYYMMDD-HHMMSS-xxxx`) is refused with `run-invalid`, since the report joins it into paths.
So is a run.json with any field one of the three formats reads missing, null, or of another type: the check covers what all three read, so no format meets a field it has to guess at.
The results use the Allure 2 file format, which Allure 2 and Allure 3 can read.
nukadoko does not render HTML.

`nuka run` writes no Allure results.
Most projects that run nukadoko beside their unit tests read no Allure report, and a run that wrote one anyway left a dozen export files behind for nobody.
Rendering after the run also lets one run be rendered again, in another format or into another directory, without running anything again.

The results go to `.nukadoko/export/allure-results/`, or to the directory `--out` names.
A relative `--out` is resolved against the project root, and an absolute one is used as given.
A missing directory on the way to `--out` is created, since the caller named the path.
Anything else in the way is refused with `report-out-invalid` before the run is read: a directory where Markdown or messages writes a file, a file where Allure writes a directory, a FIFO or another special file, a dangling symbolic link, or a path under a regular file.
`allure-history.jsonl` in the export directory is refused too, in any letter case and through a link to that directory, since a render over it would lose the history for good.
A markdown or messages file the file system refuses to write (under a read-only directory, under `/proc`) is refused with the same code and the error code it gave, such as `ENOENT` or `EACCES`. An Allure directory the file system refuses to write into ends as `report-incomplete`, because its results are written one file at a time.
The refusal names the `--out` value as it was typed, or the default Allure directory when there is no `--out`.
`nuka report` with no run directory renders the newest run; a run directory as its argument renders that run.
When the run is one of this project's runs, each file written under `<stateDir>/export/` is noted in that run's exports manifest, so retention removes it with the run.
Rendering the same run into the same directory again first removes the files the last render of that run wrote there, and their lines in the manifest, so the directory holds one copy of each scenario and the manifest names each file once.
Each result, container, and attachment is named from the run id, the scenario record, and the environment rather than at random, so a second render of the same run overwrites the first wherever it goes: into an `--out` directory outside the state directory, and a copied run into the default directory, too.
A render of a different run adds its results beside the others; whether two runs count as one Allure launch or two is the caller's choice.
`nuka clean` empties `.nukadoko/export/allure-results/`, and a directory written with `--out` outside the state directory is the caller's to remove.
`categories.json` and `environment.properties` are written on every render.
`nuka init --allure` creates the default directory so `allure watch` can start before the first render.

A render writes what it can read and names what it left out.
Each scenario, step record, or attachment it could not read, map, or write is a `report-incomplete` finding of severity `failed`, and the report exits 1, so a script that publishes it does not take it for the whole run.
One missing attachment costs that attachment only; the rest of its result is written.
A step whose step record the run wrote and the directory no longer holds is `broken`, with a message that names the record and the status run.json gives the step, and a passed scenario with such a step is `broken` too: a passed result with no detail would read as complete.
In the messages stream the same step is `UNKNOWN`.
The count `nuka report` prints beside the directory is the results it wrote.

Each result uses the pickle name and stores its Gherkin steps in `steps[]`.
A step name preserves the Gherkin keyword and its AST whitespace, including `And`.
The step entry keeps its status, timing, parameters, attachments, declared logs, calls, and measured child timeline.

The result uses these labels and paths:

- The `feature` label contains the Feature name.
- The `package` label contains the project name and feature path, separated by dots.
- Each inherited pickle tag becomes a `tag` label and retains its `@` prefix, except for two forms.
  A tag `@allure.label.<name>:<value>` becomes a `<name>` label with that value.
  A tag `@allure.id:<value>` becomes an `ALLURE_ID` label with that value.
  Both forms also accept `=` in place of `:`, and neither becomes a `tag` label.
- The scenario result receives all declared labels and links.
- `titlePath` contains the project name, feature directory segments, and Feature name.
- The results leave `parentSuite` and `suite` unset.
  Users who need that hierarchy can add suite labels through declared labels.

`fullName` is `{project}:{feature path}#{scenario name}`.
The SDK derives `testCaseId` from `fullName`.
`historyId` is a deterministic hash of `fullName`, `testCaseId`, and every parameter the scenario result carries that is not marked `excluded`.
The scenario's own name is not a separate hidden parameter: it already reaches `historyId` through `fullName` itself.
The one hidden parameter every scenario result carries for identity is `nukadoko.scenario.steps`, every one of that scenario's own step texts joined in order.
It is `mode: "hidden"` rather than `excluded: true` on purpose: Allure drops an `excluded` parameter before hashing it, which would defeat the whole point, where `hidden` only keeps a parameter out of the UI.
A Scenario Outline row adds each Examples cell as a visible parameter, which also feeds `historyId`.
The visible cells replace the former hidden row parameter and distinguish rows.
A result also carries `verdict`, its row's verdict in the run's table, as an `excluded` parameter, and its cell's `role` as a label (see "Verdicts").
A control's result is named `<scenario> (control)`; `fullName` keeps the bare name, so its history does not split.
A control that failed shows `failed`, as it ran, by design: that failure is what proves its row, and `verdict` says the run read it so. A verdict that changes between runs is one test's outcome changing, so it does not feed `historyId`.
A CI job gates on `nuka run`'s exit code, which a control never turns red, and not on the Allure results.

Two scenarios can share a Gherkin name, most often as two rows of one Scenario Outline. Without more input to the hash, both would use the same `historyId`, and the second would enter the first scenario's history.
`nukadoko.scenario.steps` closes that gap for a plain scenario, and an Outline row's own Examples cells close it for a row.
What neither can rescue is two scenarios sharing a name *and* every step's own text, with no Examples row to tell them apart: that pair stays indistinguishable, on purpose.
A wrong link is worse than no link, so this identity never guesses past what it can actually tell apart.

This identity preserves a plain scenario's history across the structure change.
A Scenario Outline row starts one new history after the change because its visible parameters change the identity.
`nuka report` does not write the TestOps migration field `_fallbackTestCaseId`.

A step entry has no identity that survives across runs. The Allure step-result model has no `labels`, `links`, or `historyId` field that could store one.
Four ways of computing one anyway were tried before this design: step text (two steps can share the exact same wording), position (an edit anywhere earlier in the feature file shifts it), and counting occurrences (an inserted duplicate is indistinguishable from the original it landed next to).
A line-number scheme made the failure mode concrete: one comment line added at the top of a feature file silently re-pointed every step at its neighbour's history, with nothing on the report hinting that it had happened.
A wrong link is worse than no link, and every scheme tried produced one, so a step entry gets no identity at all: it is read only as one entry nested inside the one scenario result that already covers it.

The `historyPath` setting makes the scenario history visible. It belongs in `allurerc.mjs`, which configures Allure 3, not nukadoko. Without this setting, Allure 3 does not build history for `generate`, `watch`, or `report`, even with a stable scenario `historyId`.
A project with a perfectly stable identity and no `historyPath` still sees no trend, no regressed/fixed transition, no flaky detection, and nothing in the report itself points at a missing config key as the reason.
`nuka init --allure` writes it unconditionally into the `allurerc.mjs` it generates, pointing at `.nukadoko/export/allure-history.jsonl`, kept beside the disposable `allure-results/` directory rather than inside it, so clearing results between runs never discards it.
[`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) carries the same field for a project not using `nuka init`.
Setting `historyPath` never makes a step entry's own history visible: a step entry has no identity to build one from in the first place.

A team that migrates an existing suite to nukadoko starts new Allure history, trends, and retry tracking. The previous tool computed history with a different `historyId` formula, which nukadoko deliberately does not reuse.
The compat door exists to let a suite move onto nukadoko, not to be where it settles.
Once on nukadoko, a scenario's history starts building fresh from nukadoko's own runs.

A step entry includes its trace, HTTP log, MCP log, validated result, `record.json`, and declared attachments.
Data tables become CSV attachments named `Data table`.
Doc strings become text attachments, which preserves content that allure-cucumberjs omits.
An Examples table becomes a scenario attachment named `Examples`.
Scenario evidence, such as `final.png`, attaches directly to the scenario result.
A claim step's `judged_view` (see "What the pages showed") attaches to its step entry: each screenshot as `judged view` and each ARIA snapshot as `judged view ARIA` (`text/plain`), with the page named in parentheses when several were open, such as `judged view (page 1 of aki)`.
So the step a reader opens shows the page as its claims were judged, and the scenario result shows it as the scenario ended.

Every step entry with a step record includes the complete record as `record.json`, whether the step passed or failed.
It is the same object that reached disk, already redacted there, so nothing here redacts it a second time.
It attaches whole rather than picked apart field by field, on purpose: a field added to `record.json` later shows up in the report on its own, with no change to the mapping needed to carry it there.
The individually mapped fields elsewhere in this section stay too, since a reader who wants one fact should not have to open an attachment to get it; `record.json` is the fallback that keeps the report complete where an individual mapping was never written.

A declared attachment carries a name prefixed `declared:`.
Once everything is sitting in the same result file, that prefix is the one place where provenance (measured by nukadoko versus self-reported by the step) survives.

Declared logs, measured timeline entries, and part calls appear as nested steps under their Gherkin step.

A step entry combines its `sections`, `polls`, and `actions` into one nested child-step timeline (see "Records"). They are merged in ascending `at` order.
Two entries that land on the exact same millisecond keep a fixed order, sections before polls before actions, so a rerun of the same step record never reshuffles the timeline into an unreadable diff.
A section renders as a zero-width marker named after its own label.
A poll spans its own start through `waited_ms` later, named `<description> (<attempts> attempts)`: the duration alone cannot tell a wait that resolved on the first attempt from one that took forty, and the count is the one fact only the name can carry.
A poll's own outcome sets the child step's status: `resolved` is passed, `timed_out` is failed (the condition it waited for was never met, the step's own contract not holding), `failed` is broken (the poll's own callback threw, unrelated to whatever it was waiting for).
An action spans its own start through `ms` later, named after its own `method` plus, when the call carried one, its `selector` or `url` (e.g. `goto /orders`); an `expect` call is named with its matcher and target instead (e.g. `expect #late to.be.visible`, with `not` folded in for a negated assertion), since neither is implied by `method` alone the way a `goto`'s own target is implied by `url`.
Neither `ms` nor `timeout_ms` ever lands in the name: `ms` is already visible as the child step's own width, the same reason `page_events`'s counts stay off step names too, and `timeout_ms` stays in the `record.json` attachment.
When `actions` itself was capped at 100 entries (see "Records", `truncated.actions`), the timeline gets one more child step at its own tail, zero-width and passed, naming the cut (e.g. `... 4113 more actions not shown`), so a reader scanning only the timeline never mistakes a capped list for everything that happened.
Never clamped to the parent step entry's own start/stop range: a timeline entry outside that range already happened, and hiding it would make it unreadable rather than making it not true.

A claim is an assertion, and Allure's unit of an assertion is a step with its own status, so each claim of a claim step becomes one zero-width child step after the timeline (see "Claims").
Its name is the claim's line, the same words the run summary prints (e.g. `0 (from:run-tally@16.exitCode) equal 0 (sentence:code) held`).
Its status is passed when the claim held, failed when it broke, and broken when the step observed nothing or nukadoko could not judge the claim.
Its parameters are `actual`, `actual from`, `expected`, `expected from`, and `measured`, with the channel that holds the raw actual value or `none`, so a reader sees both values without opening `record.json`; `none` is what a constant looks like, as in the run summary. An expected value from `from` or `observe` adds `expected measured`, with its channel or `none`, and an `each` adds one per declaration that has one (`expected measured claims[0]`). A claim the step observed nothing for has no `measured` parameter.
A step that failed with `claim_broken` is failed, like `step_error` and `result_invalid`: a broken claim is a criterion failing, which is what Allure's failed means.

`page_events` becomes up to three parameters (see "Records"): `console errors (observed)`, `page errors (observed)`, and `failed requests (observed)`. It adds a parameter only when that category has an entry, so readers can see the count without opening `record.json`.
A category the collector truncated reports its true total beside the shown count, e.g. `100 of 4213`: the shown count alone would understate what actually happened.

A step entry's parameters carry its declaration, `mutates (declared)`, and, for a compat step, what it read and wrote on the World, `world reads (observed)` / `world writes (observed)`. No parameter counts HTTP writes: a count by method is a proxy, not a measurement of a write (see "Keyword semantics"). The step record attached beside them holds what the step sent and received.

A failed scenario puts `[nukadoko.failure=<kind>]` in `statusDetails.message`.
It writes the original error message in `statusDetails.trace`.
The marker names the same `error.kind` a failed step's step record (or, when a hook stopped the scenario, that hook's own record) already carries, and the same `error.kind` is also written as a `nukadoko.failure` result label.
The two Allure generations turn that into a category by different paths, and they need different things from a user.

- **Allure 2** has no category field for each result, so `nuka report` also writes `categories.json` on every render.
  It contains all ten rules, one for each `error.kind`, and matches the message prefix by regular expression.
  The message prefix and category rule represent the same classification, so users do not need extra configuration.
- **Allure 3** does not read `categories.json` from a results directory during `allure generate` or `allure report`.
  Allure 3 gets categories only from its configuration and matches them against result labels.
  `nukadoko.failure` supplies that label.
  `nuka init --allure` writes `allurerc.mjs` at the project root with ten label-matcher rules, one per `error.kind`, built from `NAME_BY_KIND` (`src/report/allure/categories.ts`) so the names can never drift from the ones the results themselves use.
  Dropped at a project's root it is picked up automatically (Allure 3 auto-detects `allurerc.{js,mjs,cjs,json,yaml,yml}` from the current working directory, no `--config` flag needed).
  `nuka init` checks all six extensions first and writes nothing, naming the file it found on stderr, when a project already has one.
  Without any of them, every nukadoko failure lands in Allure 3's one built-in "Product errors" category instead.
  A project not using `nuka init` can still copy [`examples/allure/allurerc.mjs`](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs) by hand.

Before and After hooks share one scenario-scope Allure container.
Each hook becomes a fixture with its trace, attachments, and child timeline.
A hook's own trace and `actions` attach to that hook's own fixture, mapped the same way a step entry's are: the trace as an attachment named `trace`, `actions` merged into the fixture's own child-step timeline through the same merge described above.
A hook carries no `sections`/`polls` of its own, since it has no fixture bag to call `section`/`poll` from; only its trace-derived `actions` still render.
A hook invocation that never touched `this.openPage()` gets neither: no trace attachment, no timeline entries, the same "nothing to show" a step entry that never touched the page already gets.
A Before hook failure makes the scenario result failed and leaves each planned Gherkin step skipped.
BeforeAll and AfterAll still have no run-level record that the results can map.
Hook duration still uses scenario boundaries because scenario records do not contain per-hook timestamps.

Every file lands through a temp-file rename, so a reader such as `allure watch` never sees a half-written result.
A run's results appear when `nuka report` renders it, after the run; the live view of a run in progress is the progress output `nuka run` prints on stderr.

Ad-hoc `nuka do` records stay outside the dashboard.
An exploration becomes reportable when a feature records it, `nuka run` executes that scenario, and `nuka report` renders the run.

Allure displays each run; nukadoko has no web UI.
History, trend, and flakiness are Allure features too; per the identity paragraphs above, these results feed them at scenario grain, once `historyPath` is set, and never at step grain: nothing about a later invocation links a step entry back to an earlier invocation's, only a scenario does.

Not yet built: link-template configuration for tags such as `@issue:123`.

The point is not format politics: a classic cucumber run fills an Allure report only where glue authors hand-attached evidence, while nukadoko's harness measures everything anyway, and Allure's own model (attachments, labels, parameters) already had a first-class place for all of it.
The Allure results are where nukadoko's measurement surplus becomes visible; the messages stream below is the second, narrower output, and its job is compat fidelity rather than measurement surplus.

## Messages stream

`nuka report --format messages` writes one finished run as one cucumber
messages stream through `@cucumber/messages`: NDJSON, one envelope per line.
It goes to stdout, or to the file `--out` names. A relative `--out` is
resolved against the project root, and an absolute one is used as given.
Like the Allure results, the stream is rendered from the run directory
alone, after the run, and `nuka run` writes none. A scenario's own
screenshots and its hooks' traces have no envelope in the stream, so it
never reads them, but a path among them that resolves outside the run
directory is a `report-incomplete` finding, as it is in the Allure
results. A file written under the
`<stateDir>/export/` for this project's own run is noted in that run's exports
manifest, so retention and `nuka clean` remove it with the run.

- One render is one stream of one run. Two runs never share a stream, and
  the stream never changes after it is written, so there is no partial
  stream for a reader to see. Watching a run live is the job of the
  progress output on stderr, not of this stream.
- `meta` names the nukadoko version that ran the scenarios, and
  `testRunStarted` and `testRunFinished` carry the run's own start and
  finish, as run.json records them. Rendering the same run twice gives the
  same stream apart from its ids.
- cucumber-messages has no field for the environment a test case ran
  against. A run over more than one environment (`--env a --env b`)
  therefore gives each pickle one copy per environment, with fresh ids and
  the environment in parentheses after the name (`checkout (staging)`), the
  same way an Examples row gets a pickle of its own. A run over one
  environment keeps the pickles as parsed. A JUnit report built from the
  stream with `@cucumber/junit-xml-formatter` shows that name only for an
  Examples row (`a cart with items - #1.1: a cart with items (staging)`):
  the formatter names a test case from the Gherkin scenario rather than
  the pickle, and prints no pickle tag or property, so the format leaves
  no field it prints for the environment of a plain Scenario. Such a
  Scenario run in two environments is two test cases of one name, in the
  order `--env` named the environments. A CI job that reads JUnit and
  needs to tell them apart runs one environment per job, or reads the run
  summary or the Allure results, which name the environment. Each `--repeat` execution of one
  pickle in one environment is a test case of its own, with `attempt` 0
  and `willBeRetried` false, since every execution counts toward the cell.
  The retry shape, one test case with `willBeRetried` on all but its last
  attempt, is refused: a reader such as `@cucumber/query` keeps only the
  last attempt, so a red execution followed by a green one would read as
  green.
- This stream has the inverse role of the Allure results. Allure exposes
  nukadoko's measurement surplus, while this stream preserves compat
  fidelity. Its only job is to ensure that a migrated suite's existing
  formatters and JUnit-based CI keep reading a nukadoko-produced run the
  way they read a classic cucumber-js one.
- Step record internals do not enter the stream, apart from a claim step's
  claims (below). This excludes the validated
  result, `mutates`, `observed`, `error.kind`, and `calls`.
  `TestStepResult` and
  `TestStepFinished` are closed schemas (`additionalProperties: false`)
  with no field for any of them, and there is no smuggling them in through
  a marker the way Allure's own `[nukadoko.failure=<kind>]` label does.
  `calls` carries a second reason on top of that one: this format has no
  step inside a step, so a part would have no shape to take here even if
  the schemas were open (see "Parts"). Allure nests one because Allure's
  own model does.
- Attachments contain only what a step declared about itself: `declared`
  attachments and log lines, and a claim step's claims. The claims are a
  `claims.json` attachment of media type
  `application/vnd.nukadoko.claims+json`, holding `claims`,
  `observation`, and `attempts`, a polled step's `readings`,
  `readings_left_out`, and `settled`, and the `pages`, `page_requests`,
  and `judged_view` of a step that read a page, as the step record has
  them (see "Claims"), `judged_view` naming its files without embedding
  them: a
  claim is what the step file declared it checks, with the values it
  compared, and the readings show what each reading read. Log lines use cucumber-js's
  `text/x.cucumber.log+plain` media type (the one `this.log()` produces).
  Trace, screenshots, the HTTP log, and the validated result stay
  Allure-only: that measurement surplus already has a home, and
  base64-embedding a trace here would bloat the stream for no consumer
  that wants it.
- A step has the same start and stop here as in the Allure report of the
  same scenario record. A step with a step record keeps that record's
  `started_at` and `finished_at`. A step with no step record (skipped,
  undefined, ambiguous, or refused before it began) has no time of its own,
  so both formats place it zero-width at the previous step's stop, or at
  the scenario's `started_at` when it comes first. That anchor is read from
  `record.json` alone, so a report built from the record after the run
  gives the same timeline.
- The stream leaves out every execution of a control cell, proof runs
  included (see "Verdicts"). A control is evidence, not a test that
  gates: the one that failed is what proves its row, and a JUnit report
  would count it as a failure of a green run. `run.json`, the run
  summary, and the Allure results keep them.
- The stream shows scenario outcomes, not the verdict table. An
  `unproven` or `moved` row is red for what ran, or did not run, in the
  base or the old system, which the stream leaves out, and each of its
  test cases, an execution at head, passed;
  a row with no required cell has no test case at all. Only
  `testRunFinished.success` is false then, and
  `@cucumber/junit-xml-formatter` does not print it: the JUnit report of
  such a run counts no failure. Gate on `nuka run`'s exit code.
- Each test case carries a `verdict.json` attachment of media type
  `application/vnd.nukadoko.verdict+json`, after its last step and with
  no `testStepId`: its row's `verdict` and `reason` (see "Verdicts").
  `TestCaseFinished` says how the execution ended and has no field for a
  verdict.
- `testRunFinished.success` always matches the run's verdict.
  BeforeAll/AfterAll have no place to write into this stream (no
  run-scope record exists to draw from), so a run whose
  run-scope hook failed shows up only here, never inside any one
  scenario.
- A real consumer confirms the stream's behavior, beyond its internal
  consistency. Passing the stream through
  `@cucumber/junit-xml-formatter@0.14.0` (which drives `@cucumber/query`
  over the envelope stream) throws nothing, and every id it needs to
  resolve (pickle to testCase to testStepFinished, `pickleStepId` back to
  the gherkin step) does resolve. A failed scenario's `<failure>` carries
  the step's own error message, `<system-out>` carries a per-step
  passed/failed/skipped trace, and `<testsuite tests="...">` matches the
  real scenario count; `<failure>` itself gets no `type` or `message`
  attribute, because `TestStepResult.exception` is set only for a broken
  claim (below).
  Only the junit-xml path has been run this way: an official HTML report
  or a third-party formatter has not been exercised against this stream,
  so what's confirmed is that this is a well-formed cucumber messages
  stream a real consumer reads without error, not that every existing
  formatter renders it.

Honest limits, named rather than hidden: hooks collapse to one generic
Before and one generic After, because one Hook envelope is shared by every
hook of that type (a stored `name` titles the Allure fixture, the
run summary's failing hook, the trace chunk, and the failure message, and is not
that envelope's name); a hook's own duration is always zero,
the same limit the Allure results carry; `declared` labels, links, and
parameters have no slot in the protocol's closed schema and are dropped;
no `stepDefinition` envelope is emitted, because the record keeps no
location for a step's own definition and emitting one anyway would be a
fabricated fact; and `TestStepResult.exception` is set only for a step
that failed with `claim_broken`, with type `nukadoko.ClaimBroken` and the
claim message. The protocol requires `Exception.type`, and a broken claim
is the one failure whose type nukadoko decided itself; any other failed
step carries only a message, the reason its JUnit `<failure>` is
body-only.

## Self-healing, audited

When an application change makes a scripted scenario stop matching
reality, use this repair loop:

1. An agent uses `nuka do` to run the goal adaptively, one step at a time.
   The agent reads each step record before it chooses the next call.
2. The step records capture the sequence that worked, including its
   differences from the scripted scenario. They describe the repair but do
   not prove it. The agent can cite this sequence in the PR.
3. The PR updates the typed steps, the feature file, or both. A green run of
   the repaired scenario supplies the proof through its scenario record and
   step records. Reviewers inspect those records like any other change.
   Attestation always passes through a scenario, not an ad-hoc sequence.

nukadoko records every stage. The bundled agent skill supplies the authoring
workflow; the engine does not repair scenarios by itself. Without an audit
trail, self-healing can silently remove what a test suite checks. The
deviation record prevents that loss from staying hidden.

## Checks and notes

`nuka check` reports everything nukadoko can decide about a project without
running it, and each finding carries one of three severities:

- An **error** stands between the project and a green run: a pattern that
  does not match its schema, a feature line no step matches, a line whose
  step requires a state no earlier line leaves holding, a config
  mistake. `nuka run` refuses over the errors of the scenarios it selected.
- A **warning** is a tension a person should look at that does not stop a
  run: a Then bound to a compat step, a scenario with no Then, a `secrets`
  entry that names a key no envFile defines.
- A **note** is rot rather than breakage. A project can pass every check
  and still rot. A declaration can remain unexercised for years. A contract
  can be unreadable to the agent that must select it. These problems do not
  stop a run, but each becomes more costly with time. This failure mode
  gives the tool its name: a nukadoko matures with daily tending and dies
  from neglect.

The exit code is 1 when the report holds at least one error, or a code that
`--fail-on` names (below); warnings and notes alone exit 0. The text form
prints the errors, then the warnings, then the notes, and prints `ok: no
issues found` only when there is none of the three.

Notes are a fact about the whole project. Whether a step's pattern is bound,
or a `from` declaration is ever exercised, depends on every feature the
project scans (`featuresDir` and each `additionalFeatureDirs` entry), so only
a `nuka check` with no target computes notes. A `nuka check` with targets,
and the check `nuka run` runs before it executes, compute none. `nuka run`
reports two notes of its own from the run that just ended,
`repeated-scenario-prefix` and `undeclared-write` (see "Running").

Notes once came from a separate `tend` command. A survey of eleven
projects that use nukadoko found that ten of its fourteen codes fired in none
of them, that nobody read its summary, and that its one use was a test gating
on two codes. Two commands that load the same project and print the same
finding grammar cost every agent that reads the tool, so one command now
reports everything static, and a project chooses what gates with `--fail-on`.

`nuka check --codes` lists every code with its severity, a one-line
description, and the code's general fix; with `--json` it prints the same
list as JSON, under `codes`.

The following notes show what `nuka check` reads as rot rather than style:

- **A `from` declaration that nothing exercises** (`from-unused`). Every
  occurrence of the step across every feature captures that key from the
  line, so the declared producer never supplies anything. Reported as the
  fact it is (the declaration may still be reached through `nuka do
  --use`), not as an instruction to delete it.
- **A step whose pattern no feature binds** (`pattern-unbound`). A step
  intended only for the CLI should have no pattern at all; one that has a
  pattern is claiming a place in a scenario it does not occupy. The note's
  `file` names the step file, relative to the project root, and its message
  names the directories that were scanned, since a step bound only from a
  directory left out of `additionalFeatureDirs` reads as unbound. `nuka
  check` and `nuka run` name the same steps at the end of an
  `undefined-step` message, because a renamed sentence or pattern leaves one
  line undefined and one step unbound at once. That suffix is judged on the
  same scanned directories, also when a target selects fewer files, so a
  step bound in a file the target left out is never called unbound, and the
  message for one line does not change with the target.
- **A schema field with no `.describe()`** (`schema-field-undescribed`).
  This note is specifically for the agent: `nuka describe` is how an agent
  learns what a field means, and a field with no description tells it
  nothing a name did not already. Human readers of the step file can see
  the surrounding code; the agent choosing between two steps cannot. An args
  field that `from` fills counts as described when every producer it names
  describes that `returns` field: the agent never writes that value, and
  `nuka describe` names the producer whose field explains it. Repeating the
  sentence on every consumer would only make copies that drift.
- **A step whose description is still the scaffold's TODO**
  (`step-description-todo`). `nuka scaffold` without `--description`
  writes `TODO: describe <name>`, which imports, binds, and runs, so
  nothing else reports it, while `nuka steps` and `nuka describe` show it
  to whoever picks a step. The note matches that literal prefix only, so
  it claims exactly what the scaffold wrote and nobody replaced. It is a
  note and not an error, because the step runs as it is.
- **A configured parameter type that no pattern uses**
  (`parameter-type-unused`). This is dead configuration, reported like any
  other.
- **A `config.fixtures` entry that no typed step requires**
  (`fixture-unused`), directly or through another fixture (see "Fixtures").
- **A `package.json` with no `"type"` that governs a `.ts` or `.js`
  file nukadoko loads** (`package-type-missing`). Node reads such a file
  as CommonJS, finds ES module syntax, parses it again, and prints a
  `MODULE_TYPELESS_PACKAGE_JSON` warning, on every load of every such
  file. The governing file is the one Node uses, the nearest `package.json`
  above the file. The note names it and the fix: `"type": "module"`, or
  `.mts` names when the project's own `.js` files are CommonJS. It is a
  note, because the run works.
- **An MCP client connected to a transport built inside the `connect`
  call** (`mcp-transport-unmeasured`), as in
  `client.connect(new StdioClientTransport(...))`, or in Ruby
  `MCP::Client.new(transport: MCP::Client::Stdio.new(...))`, in a config
  fixture or a typed step. That transport exists only in the argument, so
  nothing can pass it through `measureMcp`, and each call the client
  sends reaches no step record and carries no trace context (see "MCP
  calls"). A transport built first and passed by name may be wrapped
  where it is built, so it is not reported. It is a note, because the
  run works.

A `secrets.public` or `secrets.redact` entry that names a key no envFile
defines (`secrets-public-key-unknown`, `secrets-redact-key-unknown`) is a
warning, not a note. The instruction is real but reaches nothing:
configuration that has drifted from the files it describes. Its neighbors
are worth the contrast: a `redact` entry whose value is too short to be
redacted, and a tracked env file with a secret-looking key, both mean
plaintext reaches a log the moment the run starts.

`--fail-on <code>` (repeatable, or comma-separated) makes one invocation
exit 1 when a finding with that code is reported, and says so on stderr as
`fail-on: <code> reported <n> finding(s)`; under `--json` the envelope's
`fail_on_hits` lists each such code with its count.
Each `--fail-on` takes one value, a code or a comma-separated list, so a feature path after it is a target.
The finding keeps its
severity in the output: what changed is the project's policy for that job,
not the finding's nature. A code that a check report never contains is
refused before anything is analyzed, so a typo cannot become a gate that
never fires; the refusal points at `nuka check --codes`.
A check with targets computes no notes, so a note code there is refused too, with `fail-on-note-with-targets`, and its `do:` line is the whole-project check with the same `--fail-on`. This is how a pull
request job gates on `pattern-unbound` without the note turning red for
everyone else.

No note is held back for a flag. A note leaves the exit code alone, so a
default-off code would only save output, and it would cost a gate that
reads plain `--json` the findings it never sees.

`nuka check` reports but does not repair. Repair means writing a
description, deleting a step, or moving a feature: decisions with an author
behind them.

## CLI summary

The npm package is `nukadoko`. The one command it installs is `nuka`.
`nuka --help` ends by naming `node_modules/nukadoko/llms.txt`, the file an agent with no skill loaded reads first.

```
nuka run [<feature[:line]|dir>...] [--no-check] [--env <name>]... [--tag <expression>]... [--proof-runs <n>]
                              check, then execute scenarios (featuresDir when
                              no target is given). An error nuka check reports
                              for the selected scenarios stops the run before
                              anything executes (exit 2, no record);
                              --no-check skips that check. Step records, plus the Allure
                              and messages exports their config keys turn on.
                              --env targets a named environment; repeated,
                              it runs every selected scenario once in each,
                              in order, in one run with one cell per
                              criterion and environment. Without it, every
                              environment that declares conditions runs,
                              or "default" when none does. A scenario's
                              @with:/@without: tags make its cell required
                              where the environment meets them and a
                              control elsewhere; a row is held, proven (a
                              control broke one claim at a Then line in each
                              of --proof-runs runs, default 2), or failed,
                              and the exit code is 1 when a row is failed.
                              With a program, each environment's
                              system (build, prepare, serve, setup) starts
                              before its scenarios and stops after them;
                              run.json names it in systems.
                              :line runs one scenario, for iteration only;
                              its summary covers only that scenario. Each target
                              can be a file, file:line, or directory. Targets
                              form one deduplicated set in deterministic byte
                              order and one invocation: one run_id, one
                              summary, one exit code, one messages stream, and
                              one Allure results tree. :line on a directory is
                              refused, and a
                              directory with no .feature file outside
                              node_modules and dot-directories fails setup,
                              naming what it walked. That skip reports
                              nothing. stderr
                              gets per-step/per-scenario progress as it runs,
                              then every location this run wrote and a summary
                              line. A failed step's line is followed by its
                              error's first line (and an expect's Locator,
                              Expected, Received, and Error lines), a used line
                              for each step
                              it read from whose process exited nonzero
                              (its exit code and first stderr line), and its
                              step record path.
                              Each failed scenario follows the summary with
                              its feature, line, and name, then a rerun
                              line (nuka run <feature>:<line>). Then one retention
                              line, when a run older than the newest
                              retention.runs was removed (see "Artifacts").
                              A repeated-scenario-prefix note names
                              scenarios that open with the same steps up to
                              the first When, docstrings and tables compared
                              too, and what that opening took (measured, no
                              advice); the exit code is unchanged.
                              An undeclared-write note names a step that
                              declares mutates: false whose trace holds a
                              write the program committed to a table that
                              holds state, with each table and op; the exit
                              code is unchanged.
                              --json drops every one of these lines, and
                              warnings go into run.json's findings.
                              stdout is empty unless asked: --records
                              prints NDJSON, each scenario's run.json
                              entry as the scenario finishes, on a terminal
                              or not (a step's program_log_late and
                              events_late are only in run.json, written
                              when the system stops). --json prints
                              run.json (commit, environments, selection,
                              counts, table, each scenario's steps with line,
                              status, record, and error, each failed
                              scenario's do, the findings) as the one
                              document on stdout instead; run.json is
                              written to runs/<run_id>/ either way. Text project code (a step, a hook, a
                              fixture) writes through console.log or
                              process.stdout.write is delivered on stderr.
                              --concurrency <n> (default 1) hands whole feature
                              files to n worker processes while the parent
                              keeps one run_id, one run.json, one summary,
                              and one exit code.
                              Above 1, stdout lands in completion order and the
                              progress lines are held per scenario. A file
                              tagged @nukadoko:serial runs while no other file runs.
                              --repeat <n> (default 1) runs every selected
                              scenario n times in this one invocation, each
                              execution its own record under the one run_id;
                              a scenario that failed at least once gets a
                              repeat line after the failed list.
                              --order shuffled runs each pass's feature files,
                              and each file's scenarios, in an order a seed
                              nukadoko draws; --order shuffled:<seed> runs
                              that order again, and file (the default) is
                              the order the targets select. The seed is on
                              stderr before the first scenario, in run.json's
                              order, in the summary, and in every rerun line, which
                              names the scenarios that ran before the
                              failed one (the run itself under --repeat or
                              --concurrency above 1).
                              --base <git ref> compares each criterion with
                              the commit the ref names: a new or changed one
                              also runs against the base's code (the base
                              system), and, when the mapping (step files,
                              support code, the config's mapping part, the
                              program's conditions) changed, an unchanged one
                              runs under the base's criteria and steps (the
                              old system). Each row gets held, proven,
                              removed, failed, unproven, or moved, and the
                              run exits 1 on failed, unproven, or moved. A
                              project outside git (base-outside-git), an
                              unknown ref (base-ref-unknown), a shallow clone
                              without the commit (base-shallow, with the
                              fetch), a git failure (base-git-failed), and a
                              featuresDir at the project root
                              (base-features-at-root) are refused.
                              --step pauses after each step of the one
                              scenario it runs, with the system, the
                              browser, and the fixtures still open, until
                              the pause is answered with nuka step (one
                              file:line, one environment, no --repeat
                              above 1, no --base, else
                              step-needs-one-scenario; one walk per
                              project, else walk-in-progress).
                              --headed launches the browser nukadoko opens
                              for ctx.page() with a window (headless:
                              false over the config's browser), with or
                              without --step, and run.json says headed:
                              true; with no DISPLAY or WAYLAND_DISPLAY on
                              Linux it is refused (headed-no-display).
                              Each pause writes a screenshot and an ARIA
                              snapshot of each open page under
                              runs/<run_id>/pauses/<n>/, and outside
                              --json two lines on stderr. A walk stopped
                              at a pause records its scenario as stopped
                              (walk-stopped), and run.json lists the
                              pauses in walk.
                              Every run writes a Markdown run summary to
                              runs/<run_id>/summary.md and appends it
                              to $GITHUB_STEP_SUMMARY when set, and writes
                              no export file
nuka report [<run dir>] --format markdown|allure|messages [--out <path>] [--json]
                              render one finished run from its run directory
                              alone (markdown: run.json; allure and
                              messages: run.json, the step records,
                              sources.json); with no run dir, the newest
                              run. markdown: the run summary, on stdout or
                              to --out; allure: an allure-results directory,
                              .nukadoko/export/allure-results or --out;
                              messages: a cucumber-messages NDJSON stream, on
                              stdout or to --out. Files written under
                              <stateDir>/export/ leave with the run, and a
                              second render of the same run there replaces
                              the first; no other file is noted. --json prints {run_id, format, written}
                              and needs --out for markdown and messages.
                              A run directory with no run.json is refused
                              (run-not-found), one whose run.json is not
                              one this release reads (run-invalid), and,
                              for allure and messages, one with no
                              sources.json (run-sources-missing) or one
                              whose sources.json is corrupt or of another
                              version (run-sources-invalid). A
                              render that left out part of the run exits
                              1 with report-incomplete. A missing
                              directory on the way to --out is created;
                              anything else in the way is refused
                              (report-out-invalid)
nuka verdict [--json] [--trailer]
                              whether the newest run that ended judged the
                              working tree as it is now and left nothing
                              red, from run.json and one git tree id; it
                              never starts a run. Exit 1 with run-missing
                              (no run ended), run-stale (the run recorded
                              another commit.working_tree, or none),
                              run-partial (a :line target, --tag, or a
                              walk), or the newest run's own failed and
                              error findings, relayed as it printed them
                              (run-failed when it holds none); notes
                              run-without-base, criteria-unchanged, and
                              working-tree-unknown. A pass does not say
                              the change has a criterion of its own (see
                              "Records"). --json adds judged (missing,
                              stale, judged, unknown), working_tree,
                              run_id, run_dir, run_working_tree, base, and
                              trailer. --trailer prints only the trailer,
                              one git trailer line that stamps a commit
                              (Nukadoko-Verdict: passed, failed, stale,
                              none, or unknown, with the run id and the
                              tree the run recorded), and exits 0
                              whatever it says
nuka judge <feature:line> [--run <run-id>] [--meets|--misses --by <name> --because <sentence>] [--json]
                              show what a criterion's judged-as Thens read
                              in a run that ended (the newest, or --run):
                              each value, the quality the sentence names,
                              the channel that holds it, its digest, its
                              step record, and the judged view's files.
                              With --meets or --misses, --by, and
                              --because (one sentence), record one judgment
                              of each value in judgments/<feature>.json;
                              it never runs. Refused (judgment-refused)
                              for a criterion whose required head cells
                              did not pass or that read no value for a
                              judgment, an uncitable value, both verdicts,
                              a missing --by or --because, and a step
                              record whose value does not have the digest
                              run.json recorded (see "Judgments")
nuka do <step> [--args '<json>'] [--use <step-record-id>] [--env <name>]
                              execute one typed step; step record to stdout.
                              A claim step reads its values, judges every
                              claim, and records them as in a run.
                              --env as on nuka run; each call starts clean,
                              and with a program it starts that
                              environment's system for this one execution
                              and stops it after.
                              Text the step or its fixtures write through
                              console.log or process.stdout.write is
                              delivered on stderr.
                              --args is required unless --use supplies
                              every key; --use fills its `from` keys
                              from an earlier execution's result, and its
                              `events` keys from that execution's
                              execution events; before it stops the system,
                              it waits up to 10 s while the step's own
                              execution events may still become whole
nuka step wait [--walk <n>] [--timeout <s>] [--json]
                              wait until the walk a nuka run --step
                              started pauses or ends, then print where it
                              stands: the step, its record, the views of
                              the open pages, the system, and the answers.
                              At a pause it answers nothing. A wait that
                              names no walk reports the newest walk until
                              a nuka step call has printed how it ended,
                              and then waits for the next one
                              (walk-not-found, naming the last walk, when
                              none starts); --walk reports that walk alone
nuka step next <pause> --walk <n> [--timeout <s>] [--json]
                              answer the pause the person saw, of the walk
                              --walk names (required): run the next step,
                              then print the next pause or the end. The
                              same answer again prints the same and
                              writes nothing; another answer to that
                              pause is refused (pause-answered), and so
                              are a pause the walk is not at
                              (pause-not-current) and a walk that is not
                              the walk in the project (walk-not-current)
nuka step stop <pause> --walk <n> [--timeout <s>] [--json]
                              answer the pause by stopping: the steps
                              after it do not run, After hooks and
                              teardown do, and the scenario is stopped;
                              after the last step or a failure no step
                              is left, and the scenario keeps the status
                              it ran to. For all three, --timeout (default 90
                              seconds) bounds the wait, and on expiry the
                              walk prints as starting (its run has not
                              begun the scenario) or running, with the
                              same command as do. Exit 0 for a walk
                              paused, starting, running, or ended green;
                              1 for one paused where its scenario failed
                              (walk-failed), ended red, interrupted, or
                              gone (walk-gone); 2 for a refusal
nuka steps [--json]           list the whole vocabulary, typed and compat:
                              name, file (the step file, relative to the
                              project root), patterns, description, mutates, timeout
                              when the step declared one, a claim step's
                              claims, poll, and events (text: one claim:
                              line per claim, one events: line per key,
                              naming the selection and its steps), which
                              fixtures each step needs (needs, needs_browser,
                              or needs: null plus needs_error for the one it
                              can't read), where each chained args key
                              comes from (from, or from_errors naming the
                              key and why for the one it can't read), and
                              the states it requires (each with given_by,
                              the steps that give it), gives, and ends;
                              --json prints the envelope with steps beside
                              findings; a step file that failed to import
                              is a step-file-import-failed finding, exiting
                              1 if there is one or
                              any step's needs_error or from_errors is
                              present, output printed either way, and
                              under --json each such part is a
                              contract-unreadable finding naming the
                              step. Text
                              wraps at 80 columns, in a terminal or not
nuka steps <target>... [--json]
                              the vocabulary of the scenarios a target
                              selects: a feature file, a file:line, or a
                              directory, selected the way nuka run selects
                              them, and refused the way it refuses them.
                              It lists the steps the selected lines bind
                              and the steps those call through parts, in
                              the order of the whole list. Each listed
                              step adds lines, the file:line of each
                              selected line that binds it (a Background
                              line once), and a step listed through parts
                              adds part_of, the listed steps that call it,
                              with lines empty (text: one lines: line and
                              one part of: line). A selected line that
                              binds no step is an undefined-step finding,
                              and one that binds more than one is an
                              ambiguous-step finding, the same as nuka
                              check reports them; either exits 1, output
                              printed either way
nuka describe <step>          full contract, the step file as file,
                              schemas as JSON Schema, plus
                              timeout when the step declared
                              one, a claim step's claims, poll, and
                              events, the states it requires, gives, and
                              ends, plus
                              the envelope's findings beside it (the same
                              findings as nuka steps'). When args or returns cannot be
                              represented as JSON Schema, that side is null
                              and args_error or returns_error names the step
                              and why; the rest of the contract is still
                              printed. Exits 1 when a step file did not
                              import, or when the described step is typed
                              and carries its own needs_error, from_errors,
                              args_error, or returns_error, each also a
                              contract-unreadable finding naming the
                              step. A broken sibling step
                              elsewhere in the vocabulary does not fail it
nuka scaffold <name> [--pattern <text>] [--then | --command [<entry point>] [--cwd <key>] [--argv <key>] | --request "<METHOD> <path>" [--body <key>]] [--from <step>.<key>]... [--description <text>] [--replace]
                              typed step template that fails until
                              implemented; the thrown message names the
                              args it was given, so the file compiles
                              under noUnusedParameters. --pattern writes
                              the pattern and one args field per
                              {key:type} capture, and
                              refuses a pattern check would refuse in
                              this project, a type it does not register
                              included, with the registered type names.
                              --then writes a claim step, for a step a Then
                              line binds: claims in place of run, and no
                              returns or mutates. With exactly one value the
                              line states (a capture, the docstring, or the
                              table) and exactly one --from, the claim
                              compares the two with equal; a chained stdout
                              or stderr string against a stated string gets
                              view: "text", which trims the trailing newline
                              a program prints last. When the two are of two
                              different JSON types (a {string} capture
                              against a z.number()), --then refuses: a claim
                              across them never holds, and a claim on a word
                              of the line instead would leave the stated
                              value read by nothing, which a step with no
                              observe may not do. Otherwise it writes an
                              observe stub that throws "not implemented:
                              <name>" and one
                              claim on what observe returns against the
                              first stated value. A line that states no
                              value but holds a word that fixes one (no,
                              none, nothing, neither, never, empty) needs
                              exactly one --from
                              whose returns schema is a bare z.string(),
                              z.number(), or z.array(): its claim compares
                              that value with the word's literal of the same
                              JSON type ("", 0, or []), with equal, or with
                              not-equal right after the word "not",
                              "neither", or "nor". A number word from zero
                              to twelve, once, or twice does the same with a
                              z.number()
                              --from, written with equal, which the step may
                              change to the compare the line says. With no
                              --from, several, one of another type, or one
                              whose type the word fixes no value of, --then
                              refuses and writes no literal. A pattern that
                              states no value at all is refused, so --then
                              never writes an expected value that observe
                              computes.
                              observe's key is actual, or actual2, ...
                              past a key args holds. When every feature line the
                              pattern matches carries a docstring, args
                              gets docstring: z.string(), and for a
                              table, table: z.array(z.array(z.string()));
                              --then claims it as it would a capture.
                              With no such line, or lines that disagree,
                              the key is left out. --command never gets
                              one.
                              --from (repeatable) chains one key of an
                              earlier step's returns: the import of that
                              step's file, an args field typed by its
                              schema (producer.returns.shape.key), the
                              from entry, and the key in run (in the
                              claim, under --then). It refuses a
                              producer that does not return the key and
                              names the keys it does return. The same key
                              given for several steps writes one from
                              entry listing each as a candidate producer;
                              their schemas for the key must have the same
                              JSON Schema, descriptions aside, and the
                              args field reads the first one's. --command
                              writes a When step that runs a program
                              instead of the stub:
                              runCommand(process.execPath, [cli,
                              ...captures], { cwd: scratch.dir() }),
                              returns exitCode, stdout, and stderr (so
                              --from can chain them at once), and
                              const cli = resolve("<entry point>"), the
                              value given, relative to the working
                              directory; a value that is not a file
                              there is refused, and a step name read as
                              the value (--command before the name) is
                              named as such. A .ts, .mts, or .cts entry
                              point is refused when one of its own static
                              imports names a relative .js (.mjs, .cjs)
                              file that is absent while its TypeScript
                              sibling is present: the step runs it with
                              node, which does not rewrite the specifier. Without a value that line
                              holds a TODO, and run throws "fill in the
                              entry point: <file>:<line>" before it calls
                              runCommand, so do and run fail by name at
                              that step while check still passes.
                              --command with --then is refused. A
                              --from key is never argv: it is the
                              program's context, so until it is placed
                              (an env variable, a flag, or --cwd) run
                              throws "pass <keys> where the program reads
                              them: <file>:<line>" with the values.
                              --cwd <key> (with --command) runs the
                              program in the directory that args key
                              holds, { cwd: <key> }, instead of
                              scratch.dir(), and leaves the key out of
                              argv; the key must be a capture or a --from
                              key whose schema is a bare z.string().
                              --argv <key> (with --command) splits that
                              string capture into argv elements on
                              whitespace only, with no quoting rule:
                              ...<key>.split(/\s+/) without empty
                              elements, and the description says so. A
                              key that is no string capture is refused,
                              and the do: line names one that is. The
                              step writes mutates: true, the default,
                              under a comment that says to set it to
                              false when the program changes nothing
                              outside a scratch directory.
                              --request "<METHOD> <path>" writes a When
                              step that sends one request through
                              Playwright's request fixture, unwrapped:
                              request.fetch(path, { method }), resolved
                              against the system's URL, returning status
                              (response.status()) and body (the response
                              text). Each {key} in the path is that args
                              key's value, inserted as it is; a {key} no
                              capture or --from fills, and any other
                              brace, is refused. --body <key> sends that
                              args key (a capture, a --from key, or the
                              docstring) as data. A value the request
                              does not read throws "pass <keys> where the
                              request reads them: <file>:<line>" until it
                              is placed. It writes mutates: true under a
                              comment: the method is only a proxy for
                              write semantics. --request is refused with
                              --then or --command, and --body without
                              --request.
                              --description writes the step's
                              description; without it the description
                              is "TODO: describe <name>" (with
                              --command, a sentence about running the
                              program), which nuka check notes as
                              step-description-todo. A file already at
                              the step's path is refused. --replace
                              overwrites it only while it is, byte for
                              byte, what scaffold writes today for that
                              name and path under some set of options:
                              the options are read back from the file
                              (pattern, description, entry point, cwd,
                              --argv key, imports, from entries), and
                              the variant, the attachment, and each
                              chained value's class are tried every way.
                              Any other file is refused with rm in its
                              do: line. Without --replace, such a file's
                              refusal names this same command with
                              --replace
nuka scaffold --feature <path>
                              one stub for each line nuka check <path>
                              reports as undefined-step, so a sentence is
                              typed once, in the feature. The pattern is
                              the line as cucumber-expressions' generator
                              reads it over the project's registry: a
                              quoted literal becomes {value:string}, an
                              integer {value:int}, a decimal
                              {value:float}, keyed value, value2, ... A
                              Then line (and its And/But) gets --then's
                              claim step; one that states no value, or
                              states it with a word alone, gets a note
                              and no stub, since a stub chains nothing.
                              A line with a
                              docstring gets a docstring: z.string()
                              key, and one with a table a table key of
                              rows, which a Then compares. The name is the pattern's
                              literal words in kebab-case, with -2, -3
                              added past a name the project already
                              holds; lines that read as one pattern share
                              one file. When the line reads more than one
                              way (a registered type against a built-in),
                              or the reading would also match a line of
                              the project that a step binds, that reads
                              as another pattern, or that sits in another
                              file as a Then where this one is not (or
                              the reverse) or with another attachment (a
                              docstring, a table, or none), the pattern
                              is the line as written with no capture, and a
                              "note:" line on stderr says so. An outline
                              line whose Examples rows read as different
                              patterns gets no file and a note. Prints
                              each written path on stdout, then on
                              stderr a "next:" line and, for each stub,
                              nuka scaffold <name> --pattern <pattern>
                              [--then] --replace: the single scaffold
                              that writes that stub again byte for byte,
                              left out for a stub it would write
                              differently. Refuses while
                              a step file does not import, and takes no
                              name, --pattern, --then, --command, --from,
                              --cwd, --argv, --request, --body,
                              --description, or --replace
nuka check [feature..] [--json] [--fail-on <code>] [--env <name>]...
                              static checks: pattern/schema mismatches, a
                              Then bound to a step that runs, a claim step
                              bound outside Then position, a claim whose
                              from path the producer's returns does not
                              declare or whose two sides are the same
                              place, a claim step whose observe receives
                              what an expected from reads, an expected
                              value a parameter type's transformer
                              rewrites, a claim step that observes a page and
                              does not state poll, a claim step whose events
                              counts a step no earlier line runs or two that
                              did, or a system that reads no execution events
                              (an error when nukadoko serves it, a warning
                              otherwise), a scenario no claim
                              judges, undefined steps per
                              feature (each naming the patterned steps no
                              scanned feature line binds), ambiguous steps (one line two patterns
                              both match), duplicate patterns, a pattern
                              that captures the same key twice, a required
                              args key nothing on that line could fill, a
                              required `from` key whose producer is absent,
                              bound later in the scenario (held back while
                              an earlier line matches no step), or
                              ambiguous between two producers, a `from`
                              naming a step discovery never registered, a
                              line whose step requires a state that no
                              earlier line can have left holding, a state
                              some steps write with a key and others
                              without, a
                              fixture
                              dependency cycle, a process-scope fixture
                              depending on a scenario-scope one, a page
                              override that owns none of page, context, and
                              pageAs,
                              config coherence, unreadable step files
                              (reported, not fatal, the rest of the project
                              is still checked), a `.cjs` or `.cts` file discovery
                              walks but never imports, a featuresDir scan
                              that found nothing loadable, unsupported hook
                              tag expressions, a compat hook or step declaring more
                              parameters than nukadoko passes (read as a done()
                              callback), a step whose patterns bind different key
                              sets, a table or docstring with no single args key
                              left to fill, a pattern that is unnamed, unterminated,
                              has an invalid capture key, a syntax error, or an
                              unregistered or duplicate parameter type, an
                              undefined-step finding held back until such a cause
                              is fixed, a feature that does not parse, a
                              scenario outline with no Examples row that runs,
                              warnings for a scenario with no Then and for an
                              outline with several rows and no <column> in its
                              name, a
                              fixture that destructures a name nukadoko does not
                              know, a step whose `parts` form a
                              cycle, declare `mutates: false` over a part that
                              mutates, or name something that is not a registered
                              step, a `@nukadoko:serial` tag on a Scenario line (it
                              is only read from the Feature line), a compat step
                              bound in Then position, an envFile that is missing or
                              has an unreadable line, a tracked envFile key that
                              looks secret but is not in secrets.redact, a
                              secrets.redact key too short to redact, a
                              secrets.public or secrets.redact key no envFile
                              defines, a condition tag that does not read,
                              names a condition no environment declares, or
                              that no environment of the run meets (read
                              against --env's environments, or the ones a
                              run without --env selects); with no target, scans featuresDir plus
                              additionalFeatureDirs and adds notes, none of
                              which changes the exit code: a `from` nothing
                              exercises, a patterned step no feature binds
                              (naming the scanned directories), a schema field
                              with no `.describe()`, a description still the
                              scaffold's TODO, a configured parameter type no
                              pattern uses, a fixture no typed step requires,
                              and a package.json with no "type" over a file
                              nukadoko loads; --fail-on <code> (repeatable, or
                              comma-separated) exits 1 when a finding with
                              that code is reported, and the finding keeps its
                              severity; a code a check report never contains
                              is refused; --env <name> (repeatable) checks
                              the placeholders of the systems a nuka run with
                              the same --env flags would start, and no
                              other system;
                              targets select files the way nuka run's do
                              (several files, a directory walked for .feature
                              files), so the errors
                              nuka run prints before executing equal nuka
                              check's for the same targets. :line is refused,
                              since check analyzes whole files. A path that
                              does not exist is named; any other failed read
                              keeps the error's own text
nuka check --codes [--json]   list every finding code nuka check can produce,
                              with a one-line description and the code's
                              general do, instead of checking a project
nuka clean [--dry-run] [--json]
                              delete accumulated runs/do/export under
                              the state directory, all together; --dry-run
                              prints the same plan the real run would act on
                              without removing anything; under export/,
                              only the files a run's manifest names and
                              the contents of allure-results/; the cache/
                              and records/ directories earlier releases
                              left go too; the run directory of a walk
                              that is live stays (walk-run-kept)
nuka init [--allure]
                              set up a project; ends with a self-check.
                              Writes nukadoko.config.ts, features/steps/,
                              .nukadoko/, .env, .env.*, and !.env.example in
                              .gitignore, and a package.json
                              "test:scenarios" script ("nuka run") unless one
                              exists; appends the steps and the config to
                              tsconfig.json's include when it leaves them out,
                              or prints one stderr line naming them when the
                              file has comments. --allure writes
                              allurerc.mjs and creates
                              .nukadoko/export/allure-results.
                              --server and --server-url are removed: the
                              program under test is the config's
                              program (see "Program").
                              After a passing self-check, its last
                              stderr line names this package's llms.txt
nuka skill path               where the bundled skill lives, for a project
                              that wants the copy matching this nukadoko
```

A flag that takes one string or one number is refused when it is given more than once, and that command writes nothing. `--use` on `nuka do`, `--env` on `nuka run`, and `--fail-on` on `nuka check` are repeatable, and every value is kept in the order given.

Text output (no `--json`) is formatted for a human reading it.
`--json` is the machine-readable contract: stdout carries exactly one JSON
document, pretty-printed with two spaces, whether it is a report, a run
result, or a refusal, and stderr is empty: no progress, location, count, or
warning line, and no copy of what the document holds. No output, on stdout
or stderr, depends on whether a stream is a terminal: `nuka steps` wraps at
80 columns everywhere, and nukadoko writes no color.

Every JSON document nukadoko writes or prints starts with
`schema_version`, an integer that belongs to that kind of document: the
step record and the envelope. `run.json` is the `nuka run --json`
envelope, so it carries the envelope's. The
number moves when a field the document already has changes its meaning,
its type, or its name, or is removed. An added field does not move it. A
reader checks the number before it trusts the shape. The step record is 4: 2 made an `observed` channel the
execution never reached `null` and `observed.processes` always
present, 3 removed the `session` field, and 4 removed the two HTTP
method counts from `observed` (`observed.http`, `observed.files`,
`observed.unmeasured`, `stdin` and `env` on a process, and
`args_origin` arrived with it). The envelope is 3: it removed `probes`
from run.json's scenarios and the same two counts from each step's
`observed`. A record without `schema_version` was written
by nukadoko 0.16.1 or earlier.

### The envelope

Every command's `--json` prints one envelope, and `nuka describe`, which
has no text form, always does:

```json
{
  "schema_version": 4,
  "nukadoko": "0.17.0",
  "command": "check",
  "verdict": "failed",
  "findings": [
    {
      "severity": "error",
      "code": "undefined-step",
      "file": "features/greet.feature",
      "line": 4,
      "message": "No step definition matches \"I run greet with \"Ada\"\"",
      "do": "nuka scaffold --feature features/greet.feature"
    }
  ]
}
```

`command` is the command path (`check`, `skill path`), or `""` when argv names no command. `verdict` is the exit
code's: `passed` for 0, `refused` for 2, and `failed` otherwise. The
command's own fields sit after `findings` and never replace the five:
`steps` (`nuka steps`), the contract (`nuka describe`), `fail_on_hits`
(`nuka check`), the `run.json` fields (`nuka run`), the plan
(`nuka clean`), and `codes` (`--codes`, each entry
a finding with no location). `nuka do` prints its step record, which is a
record and not a report, so it has no envelope and no `--json`; its
refusals and warnings are findings on stderr.

### Findings

A finding, a refusal, and a failed scenario are one shape. Its fields are
`severity`, `code`, `message`, then `file`, `line`, and `step` when they
are known (`fixture` on a note about a fixture), then `fix` and `do`.
The severity is `error`, `warning`, or `note` (`nuka check`, a warning of
any command, and the note `nuka run` reports), `refused` (see "Refusals"), or `failed` (a
failed scenario, a BeforeAll or AfterAll hook). `file` is
relative to the project root: for a finding about one step, it is the step
file that defines the step; for `duplicate-pattern`, which names several
steps, it is the file of the last one named; for a finding about a config
entry, it is the config file. A finding about a compat hook has no `file`,
because discovery does not record which file registered a hook.

`do` is always a command a shell runs as written, with its values filled
in and quoted for a POSIX shell (`nuka scaffold --feature
features/greet.feature`, `nuka run features/greet.feature:4`). `fix` is an
edit, in words: the file to change and what to write. A next step that is
a choice between edits, or a command with a value nukadoko cannot fill, is
a `fix`, never a guessed `do`. A finding that names neither gets the
code's general `fix`, which `--codes` lists, so every finding says what
gets past it. A refusal that names only a `do` keeps that general `fix`
beside it: the `do` is the next command, and the `fix` is what the
refusal asks to change.

In text, a finding is one line, `<severity>\t<code>\t<where>\t<message>`,
where `<where>` is `<file>:<line>`, `<file>`, the step name, or `-`; a
newline or a tab inside a value becomes a space. Indented lines may follow:
the files a grouped finding covers, then `  fix: <text>`, then `  do:
<command>`. `nuka check --codes` prints each code in the same grammar.

### Refusals

A command refuses when it stops before it has anything to report: a flag
yargs or the command does not accept, a config it cannot load, a target
that does not exist, a step name it does not know, or, for `nuka run`, an error `nuka check` reports for the selected
scenarios. It exits 2, and the refusal is a finding with severity
`refused` and a code: `invalid-arguments`, `target-not-found`,
`config-invalid`, `check-errors`, and the others `nuka check --codes`
lists, or the check code of the same cause (a feature file that does not
parse is `feature-parse-error` whichever command found it). Under
`--json` it is in the envelope's `findings`, with `verdict` `refused`, and
stderr carries nothing; otherwise its lines are on stderr. `nuka run`
prints the `nuka check` findings it stopped on before its
`check-errors` refusal. The refusal's `do` is the next command when one is
known: `nuka steps` for an unknown step, the install line for a missing
peer dependency, `nuka check <file>` for a `:line` that `check` does not
take, and, for `check-errors`, `nuka check` with each targeted file once,
without its `:line`, and the run's `--env` flags. When a project file stands in the way of `nuka scaffold` (the step
file already exists, or a `--from` producer's `returns` does not hold the
key), the `fix` names the change to that file and the `do` is the same
`nuka scaffold` command line. Otherwise the `fix` is the code's general
edit and the `do` is the command's own `--help`.

### Streams and exit codes

stdout carries what a command was asked for, and stderr carries what a
person watches it do. The exit code says which of three things happened,
so a script tells "fix the suite" from "fix the invocation" without
reading either stream.

| Exit | Meaning | Examples |
| --- | --- | --- |
| 0 | The command did what it was asked, and its report or run is green. | `nuka check` with warnings only, a passed `nuka run` |
| 1 | The command ran, and its report or run is red, or it failed while it ran. | an error from `nuka check`, a failed scenario, a `nuka report` that left out part of the run, a failed `nuka do` step, a step file that did not import on `nuka steps` or `nuka describe`, a `--fail-on` code `nuka check` reported, a `nuka verdict` (without `--trailer`) that found no run speaking for the working tree or a red one, a `nuka run` with a judgment that is not `judged` |
| 2 | The command refused: nothing ran and nothing was reported (see "Refusals"). | an unknown flag or command, a config it cannot load, a target that does not exist, a `:line` on `nuka check`, a bad `--repeat`, `--concurrency`, or `--order`, a missing peer dependency, `nuka init` or `nuka scaffold` refusing to write, an unknown `--fail-on` code or a note code with targets, an unknown step on `nuka do` or `nuka describe`, `nuka run` stopped by the errors `nuka check` reports |
| 128 + n | `nuka run` or `nuka do` stopped on signal n after its teardown. | 130 for SIGINT |

| Command | stdout | stderr |
| --- | --- | --- |
| `nuka run` | one scenario's `run.json` entry per line under `--records`, `run.json` (the envelope) under `--json`, nothing otherwise | progress, the locations written, the summary line, the `scenario-failed` findings, warnings; nothing under `--json` |
| `nuka do` | the step record, also for a failed step | warning findings |
| `nuka check` | the report, or with `--json` the envelope | nothing, except a refusal or a warning without `--json` and the `fail-on` lines |
| `nuka steps`, `nuka describe` | the vocabulary or the contract (`--json` on `steps`; `describe` is always the envelope) | the step files that failed to import, as findings, except under `--json`, where they are in `findings` |
| `nuka clean` | one line per path, or with `--json` the envelope | nothing, except a refusal or a `walk-run-kept` note without `--json` |
| `nuka verdict` | one line that says what the newest run speaks for, then its findings; with `--trailer` the trailer line alone; with `--json` the envelope | nothing, except a refusal without `--json` |
| `nuka judge` | the values to judge, or one line per value judged, or with `--json` the envelope | the judgment file written, with the run that reads it; a refusal without `--json` |

A refusal under `--json` replaces the report: the envelope holds the
refusal finding and none of the command's own fields. A step record's
`error.kind` is listed under "Records".

### Tolerant reporting, fail-fast execution

A broken step file gets one of two different responses across this list.
The split follows one question: is the command about to execute a step, or
does it only report on the vocabulary? `nuka steps`, `nuka describe`,
and `nuka check` are reporting tools. Each discovers steps per
file, so one file whose import fails does not empty what the rest of the
project could still show. `nuka check` names the failure as
`step-file-import-failed`. When the cause is a relative `.js`, `.mjs`, or
`.cjs` import whose `.ts`, `.mts`, or `.cts` file does not exist, it
appends that file and the file whose import to edit, both relative to the
project root, after Node's own text. `nuka steps`/`nuka describe` carry the same finding (above). `nuka run`, `nuka do`, and `nuka init`
are about to execute a step, or set up a project that is about to, so they
stay fail-fast: the same broken file rejects the whole call outright,
because continuing past it is dangerous for anything about to run, not
merely report on. The rejection names the file, a path relative to the
project root, ahead of the thrown error's own text. A migrating suite's normal state is some glue still
broken. A reporting tool that refused to run at all in that state would not
be a useful migration dashboard. An execution tool that pressed on anyway
would be running against glue it never actually read.

## Out of scope (honest limits)

- Semantic truth of a step's implementation rests on PR review. The tool
  guarantees the shape of inputs/outputs and the fact of execution.
- nukadoko cannot stop an agent with shell access from reading `.env`
  directly. It removes the structural necessity of secrets passing through
  the agent's context.
- A green run summary is not a proof that the software is correct. It
  records that the agreed scenarios were green at one named commit, and
  says nothing about today. It does not even claim that same commit would
  be green now. A defect that depends on where or when the run happened
  (a date computed in one time zone and read in another, a boundary the
  clock crosses) is missing from the summary exactly as it was missing
  from the run's systems. A project brings it into reach by declaring the
  systems that would show it: environments whose `conditions` name a time
  zone or a pinned clock, handed to the program through
  `{condition.<name>}`, with the criterion untagged so that every cell is
  required (the bundled skill's `references/perturbed-systems.md`). A row
  whose cells then disagree is `failed`, and its reason names where it
  passed too (see "Verdicts"). Under `--base`, a fix for such a defect
  reaches `proven` through the base cell of a system that shows it, where
  a run in one zone leaves it `unproven`. What stays out of reach is
  every value no environment declares: a moment no clock pins (a
  daylight-saving change, a leap day), a zone none names, and any reading
  of the clock that bypasses the program's own seam, since nukadoko
  cannot move a program's clock. nukadoko
  does not pick those values, and does not re-run a scenario at another
  time to find one. The honesty is that a summary only ever speaks about
  the systems it ran. The limit is that a defect none of them shows is
  invisible to all of them.
- **This package ships ESM and only ESM, on purpose.** `package.json`'s
  `exports` carries an `import` condition and no `require` one. There is no
  CommonJS build beside the ESM one, and neither is planned. A project whose
  own `package.json` has no `"type": "module"` still uses nukadoko, through
  files that are unambiguously ESM whatever that field says: its config as
  `nukadoko.config.mts`, its step files as `.mts`. That is what `nuka init`
  and `nuka scaffold` write once they see such a project. So nukadoko is
  imported from ESM either way, and what a CommonJS project gets is a way in
  rather than a second build to keep working. The cost is real and falls on
  an existing suite: glue already written as `.ts` there has to be renamed
  before it can be discovered. That is more than the one import specifier
  the compat door otherwise asks for, and `nuka check` names each file that
  needs it. A config file that fails to import names that file and the
  cause. A CommonJS `.ts` config gets the same rename sentence.

- **Promoting a step to `defineStep` is one-way.** The migration door's
  promise covers compat assets: switching the import back leaves a plain
  cucumber-js suite. `defineStep` has no import to switch back to. A
  promoted step's body still moves (it is written against Playwright's own
  objects, by the same choice stated below). Its schemas do not move,
  nor does its step record's `result`, `from` and the binding-order check
  reading it, nor every contract check built on those, and nothing here
  converts one back. Stated as a limit rather than a gap to close: the
  conversion is per-step and mechanical, and the import's reversibility
  exists to make adoption's first step cheap, not to make the typed side
  optional.
- **Not driver-agnostic, deliberately.** The `page` and `request` fixtures
  return Playwright's own `Page` and `APIRequestContext`, and the compat
  door hands migrating glue the same objects it already used. Wrapping them
  behind an interface of nukadoko's own would cost every capability the
  wrapper didn't think to expose. It would also replace a vocabulary users
  already know with one only this tool speaks: the opposite of writing
  through the official SDK. The exchange is that swapping in another driver
  later breaks the public API and the compat door together. That is
  accepted, not overlooked: rewriting step bodies from one driver's API to
  another is work an agent does well, while paying for portability up front
  would slow every change that isn't a driver swap. Revisit when the
  probability of that swap is measured to have risen, not before.
- No CI reporting, and no retry that discards a prior attempt's record. No
  outbound network I/O by nukadoko itself. No HTML rendering: that is
  Allure's job. Scenarios do run in parallel (`nuka run --concurrency
  <n>`, see "Scenarios"), but only across worker processes inside one
  invocation. There is no flag that splits one suite across several
  invocations, because a suite whose records are spread over several run
  ids is one no run summary can describe as a single run.

## Roadmap

- **M1 (engine core)**: `defineStep`, `do`, `run` over pickles, step records,
  environments, `check`, `init`. Secrets onboarding redesigned.
- **M2 (compat API)**: `nukadoko/compat` (Given/When/Then/World/hooks subset),
  migration guide for cucumber-js + Playwright suites.
- **M3 (reporting interop)**: a cucumber messages (NDJSON) stream for
  scenario runs (the compatibility surface that keeps a migrating team's
  existing formatters, JUnit-based CI, and HTML reports working), plus
  allure-results as the flagship dashboard. Both were written during the
  run at first; `nuka report` now renders each from a finished run.
- **M4 (sign-off)**: implemented as a command that froze a green run into a
  committed record beside the feature, then removed: no project kept the
  records. The run summary now carries the claim a record made, as
  evidence bound to its commit and run id, and the approval itself is
  recorded wherever the team records approvals (see "Review").
- **M5 (skills)**: the skills nukadoko ships, and `nuka skill path`. The
  CLI is deliberately a set of small verbs. A skill turns them into a
  workflow an agent can follow without being told, and none of it changes
  the engine. Skills follow the Agent Skills specification, so `gh skill
  install` and a Claude Code plugin marketplace both distribute them across
  hosts. nukadoko does not copy files into any host's directory itself.
  `nuka skill path` exists for the one thing neither of those can offer:
  the skill that shipped with the installed nukadoko, at the version that
  installed it. A skill describes a CLI and drifts into fiction when the two
  diverge. Two shipped. The **acceptance skill** drives the acceptance loop
  end to end: criteria in, vocabulary read with `steps` and `describe`,
  missing operations scaffolded and implemented, the scenario written, then
  `run` until green, and the pull request a person reviews. The **migration skill** carries what the
  compat audit measured: the gaps a real cucumber-js suite actually hits,
  in the order they bite rather than the order they are documented. Its
  first stage leans on `nuka check` reporting those gaps, which `nuka
  check` now does (see docs/typescript/doors.md "Compat steps"). Neither skill writes down a fact
  the CLI already answers (vocabulary, contracts, refusal reasons), because
  a skill that copies those starts lying the moment the command changes.
  The migration skill was later removed: a migration happens once per
  suite, so its rules moved into docs/typescript/migration.md ("Working rules"),
  which an agent reads when it is pointed there.
- **M6 (chained arguments)**: `from`, the scenario-order check `nuka check`
  and `nuka run` share, `--use` on `do`, and a `used` entry that names the
  step beside the step record it cites. Where a step's inputs come from stops
  being prose inside a `run` body and becomes a declaration the tool reads
  (see "Chaining steps").
- **M7 (tending)**: a `tend` command for the findings that are about rot
  rather than breakage, kept off `nuka check` so `check` stayed worth
  stopping for. It was folded into `nuka check` later: no project ran it
  beyond one test gating on two codes, and two commands that load the same
  project and print the same findings cost every agent that reads the tool.
  Its findings are `nuka check` notes, and `--fail-on` chooses which of
  them gate (see "Checks and notes").
- **M8 (fixtures)**: user-defined resources declared under
  `nukadoko.config.ts`'s own `fixtures` (see "Fixtures"), `defineFixtures`
  for full typing, scope, `use()`-based teardown carrying the step's or
  scenario's own outcome, a fixture-specific timeout, and the `check`
  findings that come with them. This closes the one gap the typed side had
  that compat's After hooks did not: a place to put cleanup that is not
  itself an acceptance condition.
- **M9 (parts)**: `parts` on `defineStep`, the `call` fixture, the `calls`
  entries a step record gains, and the checks that come with them (see
  "Parts"). A step can be split without its feature file being rewritten.
  This is what makes a reuse granularity smaller than a scenario line
  possible at all.
- **M10 (harvesting)**: a `harvest` command that built one feature draft
  from a named `do` sequence. It was removed later: the agent that ran the
  sequence already knew its steps, and the draft left blank the claims a
  scenario exists to state. A path found by exploring still becomes a path
  fixed in a sentence, written by whoever explored it.
- **M11 (live sessions)**: `start` and `stop` under the `session` command, one `ctx` held
  open in a process so `nuka do` could land on a system already partway
  through. It was removed later: a Playwright MCP server the agent's host
  already runs keeps a browser open across calls the same way, with no
  process, socket, or idle timeout of nukadoko's own (see "State that
  cannot be repeated"). The rest of sessions, the `session list` and
  `session clear` commands and the `--session` flag of `do`, went after it: login state comes from a
  fixture, so no state carries across calls.
- **M12 (concurrency)**: `nuka run --concurrency <n>`, worker processes
  each holding whole feature files, `@nukadoko:serial` for a file that has to run
  alone, and the parent that keeps the run's identity while they work (see
  "Scenarios"). Every scenario still runs under the same serial engine;
  what changes is how many of them run at once. Worker processes make the
  gain independent of what a suite spends its time on, and leave the
  fixture teardown rule standing.
- **M13 (Markdown oaths)**: Markdown files compiled into the same pickles
  as a `.feature` file. It was removed later: a second front meant a second
  parser and a second set of findings, and a `.feature` file says the same
  thing.
- **M14 (exploring, experimental)**: the `experimental explore` command, which ran
  a model or a relation against request-only steps and printed a shrunk
  scenario to paste. It was removed later, with `defineModel` and
  `defineRelation`: the feature file is the set of sequences a person chose
  to keep, and a sequence found by exploring is written there as a scenario.
- **Later**: AI-assisted glue converter (existing regex glue → typed steps),
  tag-expression filtering, cucumber-js adapter if a real suite needs
  in-place coexistence rather than migration.

## Implementation notes

- Runtime dependencies: `@cucumber/gherkin`,
  `@cucumber/cucumber-expressions`, `@cucumber/messages`,
  `allure-js-commons`, `playwright`, `zod`, `yargs` (CLI). TypeScript is
  loaded by Node's own type stripping, with no loader package: Node
  `^22.18.0 || >=23.6.0`.
- When a format or protocol has an official SDK, nukadoko writes through it
  rather than reimplementing the format. Allure results go through
  allure-js-commons' reporter machinery; cucumber messages go through
  `@cucumber/messages`. nukadoko stays a thin mapping layer on top.
  Overriding a piece of the official machinery is a measured decision taken
  when a concrete need appears, never the default.
- id format: `<kind>-<timestamp>-<short random>`.
- `nuka steps` and `nuka describe` import step modules, because collecting
  compat registrations and patterns requires it, and importing executes a
  file's top-level code, the same caution as running. The CLI ships no shell
  completion.
- The first real-world validation gate, before M2 was designed in detail,
  bound about 10 real feature files and measured whether reviewing
  AI-drafted typed steps actually beats writing glue by hand. It ran
  against 11 feature files from seven public projects, and the answer was
  yes in six of the seven. The second gate measured the compat door rather
  than the typed one, and is reported under docs/typescript/doors.md "Compat steps".
