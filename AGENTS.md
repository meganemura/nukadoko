# AGENTS.md

Project context for agent sessions working in this repository.

## What this is

nukadoko is an agent-first engine that runs Gherkin: typed step contracts
checked before anything runs, tool-measured execution records (step
records), and a run summary that is the evidence: what ran, at which
commit, under which conditions, and which criteria and step files
changed since the approved base. The person approving reads the `.feature` and that
evidence; where the approval is recorded stays outside nukadoko. The
design source of truth is `docs/spec.md` — read it before changing behavior.

**What it is for.** Implementations are increasingly generated: someone
describes what they want and a model produces something plausible. Calling
that correct requires something fixed *before* it was generated and not
moving — otherwise the thing being checked and the thing doing the checking
are drawn from the same distribution. Acceptance criteria are already that
fixed thing, and are already written in natural language by the people who
decide what the software is for. nukadoko is the layer between those
sentences and an execution that either happened or did not, with the mapping
pinned down hard enough that it cannot quietly drift into agreeing with
whatever got built. The natural-language side stays soft, because that is
where people think; the mapping underneath is deliberately rigid, because
that is the only part that can carry a guarantee.

Gherkin is not what this protects — it is what this is built on, because the
format, its parser, and a generation of people who can read one already
exist. **This is not a tool for keeping an existing Cucumber suite alive.**
The compat door exists to let a suite in, not to be where it settles.
Writing as though the reader is a cucumber-js maintainer is a drift that has
happened before; the reader to write for is someone who needs generated work
checked against something that does not move.

Status: still 0.x — the public API can change in any release until 1.0, and
that is the whole 0.x range rather than something that ends at 0.1. M1
(engine core) and M2 (compat) are implemented, both real-world
gates have been run (typed-step drafting, and the compat audit reported
under docs/typescript/doors.md "Compat steps"). Of M3+, the Allure emitter and the
cucumber-messages emitter, both agent skills, and compat gap detection in
`nuka check` (the migration path's prerequisite) are all implemented,
closing out M1-M5. Sign-off (M4) shipped as `nuka accept` and was later
removed: no project kept the records it wrote, and the run summary now
carries the same claim as evidence bound to its commit, while the approval
is recorded wherever the team records approvals. M6 (chained arguments) is
implemented too: `from` on `defineStep`, the binding-order check `nuka
check` and `nuka run` share, `nuka do --use`, and `used` naming the step
beside each step record. M7 (tending) was built and then folded into
`nuka check`: a separate `tend` command reported what is rotting rather than
what is broken, but no project ran it beyond one test gating on two codes,
and a second command that loads the same project and prints the same
finding grammar cost every agent that reads the tool. Its findings are
`nuka check` notes now, and `nuka check --fail-on` chooses which of them
gate. M8 (fixtures) is in as well: `defineFixtures`, scope,
`use()`-based teardown, and the `check` findings that come with them.
M9 (parts) is in: `parts` on `defineStep`, the `call` fixture, the `calls`
entries a step record gains, and the three `check` findings that go with
them. A step can be split without its feature file being rewritten, which
is what makes a reuse granularity smaller than a scenario line possible.
M10 (harvesting) was built and then removed: `nuka harvest` drafted a
feature from a named `do` sequence but left every claim blank, and the
agent that ran the sequence can write the scenario itself, claims
included. M11 (live sessions) was built and then removed: `nuka session
start` held one `ctx` open in a process so `nuka do` could land on a system
already partway through, and a Playwright MCP server the agent's host
already runs does the same exploring with no process of nukadoko's own;
the nukadoko skill says how. M12 (concurrency) is in: `nuka run
--concurrency <n>` distributes whole feature files to worker processes,
and `@nukadoko:serial` declares a feature that has to run alone. Still
unimplemented: the AI-assisted glue converter.

## Layout

One engine per language, side by side: `typescript/` is the npm package
(its `src/`, `tests/`, `scripts/`, `selftest-suite/`, `examples/`, and
`package.json`; run `npm` there), and `ruby/` is the gem. What both
engines follow stays at the root: `docs/` (the spec among them),
`skills/`, `conformance/` (the cases both engines must judge the same
way), the project README, and `llms.txt`. Each engine keeps its own changelog
and its own README (`typescript/README.md` is the npm page,
`ruby/README.md` the gem's), and what holds for one
engine only goes under `docs/typescript/` or `docs/ruby/`. The npm package
still ships the shared files: `npm run build` copies them into `typescript/`,
where git ignores them. Edit the root's files; a change to a copy is lost
on the next build.

`site/` is the documentation site (Astro and Starlight, its own
`package.json`; run `npm` there), published to
https://meganemura.github.io/nukadoko/ by `.github/workflows/site.yml`
when main moves. It holds no prose of its own: `site/pages.ts` says
which `## ` sections of the READMEs and `docs/` make each page, and
`npm run build` writes the pages from them. A new `## ` in one of those
documents fails that build until `site/pages.ts` places it, and so does
a Japanese file whose `## ` headings do not pair with the English one,
or a link to a heading that does not exist.

## Naming rule

The npm package, this repository, the config file (`nukadoko.config.ts`),
and the state directory (`.nukadoko/`) are all **nukadoko**. The one thing
called **nuka** is the CLI command the package installs. Keep prose and
identifiers on that line.

## Design principles

The reasoning is in `docs/spec.md`; this is the short list to check a
change against before writing it.

- **Declaration and measurement answer different questions.** The tool
  measures what it can measure exactly, marks what it sees but cannot
  measure (`observed.unmeasured`) instead of leaving a record that looks
  complete, and trusts a declaration for what it cannot. A proxy is not a measurement: HTTP method does not stand in for
  write semantics, so the step record keeps each request as it was sent,
  never a count of writes inferred from methods. Do not automate a verdict
  on top of a proxy; a check that is wrong for GraphQL or RPC-over-POST
  every time is worse than no check.
- **The feature file names everything that ran.** Nothing executes that the
  scenario did not ask for. A missing dependency is a mistake to fix in the
  feature, never something the engine inserts quietly to make a run
  succeed — a feature that doesn't account for what ran stops being the
  record this tool exists to keep.
- **A failure a static check can reach belongs to the static check — and
  widening that reach is a goal in itself.** E2E execution costs a browser
  and minutes, so how much of a scenario can be judged wrong *without
  running it* is roughly how fast anyone iterates on it; for an agent,
  whose loop is cheap commands, it is directly how fast it can correct its
  own work. After any failed run, ask whether `nuka check` could have
  caught it first, and treat a yes as work worth doing. But only claim
  what can *only* end one way: a check that guesses is worse than no check,
  because false positives teach people to ignore the true ones. When in
  doubt, stay silent.
- **Nothing breaks silently.** A mistake either fails loudly or is
  reported. A reference that resolves to nothing must not keep returning
  `undefined` forever with no way to trace it.
- **The migration door stays open.** An existing suite keeps working
  through the switch and through partial migration; compat assets never
  break because half the suite moved on.
- **Thin over official APIs.** `ctx.page()` and `ctx.request()` hand back
  Playwright's own objects. Do not wrap a vendor API in one of our own to
  buy portability nobody asked for — the wrapper costs every capability it
  didn't think to expose.
- **`ctx` carries only what the executor must inject.** A helper that needs
  nothing from the executor is an import, not a context member.
- **A contract says what the step demands.** Not what one caller happens to
  supply, and not a weaker shape adopted to route around a missing
  mechanism. If the schema and the real requirement disagree, the mechanism
  is what should change.

## Hard rules

- **Use property-based tests with Hegel by default for new tests of pure
  functions.** A hand-written example tests the case its author already
  thought of. `src/sink/line-buffer.ts` shipped a decoder that corrupted any
  multi-byte character a chunk boundary cut through, and the line still
  parsed as JSON, so nothing failed: the property that catches it says the
  emitted lines do not depend on where the input was split, which is not a
  sentence anyone writes as a single example. Existing tests stay as they
  are; this is about what a new test should be.
- Dependencies are exact-pinned. Adding, removing, or changing a version
  requires the user's explicit approval first (their policy: release must be
  7+ days old with no superseding security fix). Never loosen a pin.
- Never run `npm publish` or any outward, irreversible operation (registry,
  visibility, deploys). Prepare the state and let the user execute.
- Commits are semantic units, in English, matching the existing message
  style; the user reviews direction, the session reviews code.
- Paired files are kept in sync: README.md/README.ja.md (and each
  engine's own README with its `.ja.md`),
  docs/spec.md/docs/spec.ja.md, and every other document under `docs/`
  with its `.ja.md` (Japanese: one sentence per line; the English file is
  the source of truth). **Query `docs/glossary.json` before translating
  anything** — it
  holds the settled term pairs, which words stay in English and why, and
  the per-file rule for headings. JSON rather than prose because what reads
  it is a model with `jq`: `en` is an array, so
  `select(any(.en[]; test("wir"; "i")))` finds wire/wired/wiring in one
  query, and the file's own `usage` field carries working examples.
  Terminology drifted twice before it existed, once per translator deciding
  on the spot; add a term there when a new one is settled rather than
  deciding it again next time.
- **The two engines stand side by side in the documents.** What holds
  for both (feature files, claims, runs, records, verdicts, findings,
  review) is written once, in a neutral document, and says `nuka`, not
  `npx nuka` or `bundle exec nuka`. An example of step code in a neutral
  document is a pair: a `ruby` block followed, with only blank lines
  between, by its `ts` twin (alphabetical, not a ranking). A block of one
  engine only carries `<!-- engine: ruby -->` or
  `<!-- engine: typescript -->` on the line above it, and code of the
  program under test, such as a Rails initializer, carries
  `<!-- engine: neither -->`. What differs per engine goes in that
  engine's own document. Take a Ruby example from code CI runs (a
  `conformance/cases/*/steps-rb` file), never from memory.
  `site/scripts/check-engines.ts` counts what still breaks this in each
  neutral document and fails when a count grows; after pairing examples,
  `node scripts/check-engines.ts --write` in `site/` records the lower counts.
- **No em-dash in prose, English or Japanese.** Split the sentence, or use
  a comma, a colon, or parentheses, picking whichever one the em-dash was
  standing in for (a break, an aside, an apposition). Code blocks are
  exempt. Japanese prose already banned it, unwritten, and it came back
  twice anyway (19 in README.ja.md, 41 in docs/spec.ja.md): the rule needs
  a place to live or it drifts back the next time someone forgets it was a
  rule at all. A string the CLI shows a user (a finding's message, a
  refusal's text, stderr) is prose under this rule too: the code-block
  exemption is for a code example pasted into a document, not for a
  sentence the code itself emits. `src/`'s own comments are out of scope
  for now (1231 of them as of this writing); a separate pass, not folded
  into whatever fixed the output strings.
- **A change to the CLI surface, to a step's contract, or to what `check`
  catches is not finished until `skills/` says so too.** The skills are how
  a user actually reaches a feature, so a skill describing the previous CLI
  teaches the previous CLI — the feature ships and nobody can find it. All
  three need checking on every such change: `skills/nukadoko/SKILL.md` (write a
  scenario, run it, open the pull request a person approves),
  `skills/nukadoko-verification/SKILL.md` (scenarios under a verification skill),
  and `skills/nukadoko-dev-tasks/SKILL.md` (steps composed into a chore in the
  developer's running environment).
  Moving a suite across has no skill: docs/typescript/migration.md ("Working rules")
  carries it, and needs the same check. Skills never copy a fact the CLI
  itself answers — vocabulary, contracts, refusal reasons go stale the
  moment a command changes — but they must name the commands, flags, and
  checks that exist, and must not name ones that don't.
- **The same change is not finished until the usage guides say so too.**
  The documentation site is built from them, and it is where a person
  learns the tool: `docs/concepts.md`, `docs/tutorial.md` (the first
  scenario), `docs/writing-scenarios.md`, `docs/layout.md` (what goes in
  which directory and file), `docs/web-app.md`, `docs/running.md`,
  `docs/reports.md`, `docs/ci.md`, `docs/agents.md`, `docs/migrating.md`,
  and `docs/commands.md` (one section for each command, with its flags,
  what it writes, its exit codes, an example, and its common mistakes),
  plus `docs/ruby/reference.md`, `docs/ruby/migration.md`, and
  `docs/typescript/reference.md`, each with its `.ja.md`. A new or renamed
  command, flag, config key, fixture, file under the run directory, or
  refusal that a user meets gets its place there in the same change, for
  both engines. A quoted output is copied from a real run of the current
  engine, never written from memory. `site/scripts/check-commands.ts` holds
  the flag tables of `docs/commands.md` to `docs/engines.json`; the rest is
  this rule.
- **A breaking change is not finished until the engine's upgrade notes say
  how to move across it:** `docs/typescript/upgrading.md` for the npm
  package, and the gem's `ruby/CHANGELOG.md` entry for the gem. The
  CHANGELOG records what changed and why; upgrading records what a
  project already on nukadoko has to do about it, and those are different
  questions from different readers.
  `docs/typescript/migration.md` is for a cucumber-js suite coming in, not
  for a project moving between nukadoko versions, so an upgrade note put there
  reaches the wrong readers. Both files are paired with their `.ja.md`.
- Code comments explain why, not what; each module opens with its
  responsibility and boundaries.
- **A comment that ships has to stand on its own, in English.** `src/` goes
  out in the npm tarball (`package.json`'s `files`), and the README's own
  claim is that an agent can read `node_modules` and find out why the code
  is the way it is. A comment that defers its reason somewhere else breaks
  that promise at exactly the place it was made. Nothing a reader outside
  this repository cannot open may be cited: not a path
  (`.claude-team/whatever.md`), and not a bare name either
  (`m6a-from-core task spec`). The bare name is the more deceptive of the
  two, because it reads like a ticket the reader could go look up, so it
  costs them the search before they learn there was nothing to find. Write
  the reason itself, and drop the internal coordinates that came with it:
  phase labels (`P5`), section numbers, revision numbers, "this task's
  spec". The same rule is why these comments are English. Quoting an
  internal document's Japanese section heading inside an English comment is
  both problems in one move: unreachable, and in a language the rest of the
  published tier does not use. Task specs are still where a decision gets
  written down before it is built; what ships is the conclusion, not the
  citation.


<!-- ARCHSTRICT_START -->
## archstrict

In projects with an `archstrict.config.ts` (module-boundary/architecture linting), run `archstrict rules <path>` BEFORE creating a file or adding an import - it reports the module, tags, and constraints that would govern that path, even before it exists. Run `archstrict check` after editing to confirm.

The full rule reference (every rule's evidence/because/do shape, the config schema, the pre-edit query) is at `node_modules/archstrict/skills/archstrict/SKILL.md` when installed via npm - read it before configuring `archstrict.config.ts`, or when a violation's `do:` text alone isn't enough.

If there is no `archstrict.config.ts`, skip archstrict entirely - it may not be installed here.
<!-- ARCHSTRICT_END -->
