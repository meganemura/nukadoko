# Changelog

Notable changes to nukadoko. Versions follow [Semantic Versioning](https://semver.org/),
with one caveat stated in the README: while this is 0.x, the public API can
change in any release. That holds for the whole 0.x range, up to 1.0, not
just until 0.1.

## Unreleased

### Changed

- Node 24 or later is required (`engines.node` is `>=24`, was `^22.18.0 || >=23.6.0`). Node 22 is in maintenance. Migration: move to Node 24 or 26.

### Fixed

- `nuka scaffold --feature` no longer shares one stub between a When line and a Then line (or lines with different attachments) in the same `--feature` call. It keeps each line as written without captures instead of writing a Then stub that fails `nuka check` with `claims-outside-then`.

- `nuka check` now reports `claim-path-unknown` for missing keys reached through `at` on a value from an earlier step, including arrays and their `each` items. A path after a `view` still depends on the value at run time.

- An environment that gives a service the fixed port of a later service now fails validation before either starts.

- ARIA snapshot comparisons now read only printed properties. A property named `constructor` or `__proto__` could cause a missing-property comparison to throw or disappear.

- The deadline for judging a poll now starts when the poll starts. Time spent setting up fixtures could leave its last reading unjudged.

- `nuka run` now selects a scenario by line even when its feature path contains a line break.

## 0.31.0 — 2026-12-08

### Added

- A step record's `observed` gains `page_http`: how many lines of the
  step's http.jsonl its pages wrote (`via: "page"`), absent when there
  were none, and run.json's copy of `observed` carries it too.
  `observed.http` still counts only what the step's own code sent, so a
  browser step whose page did all the talking reads `http: null` with
  `page_http` above 0, which no longer looks like nothing was measured.
- `nuka run --headed` launches the browser nukadoko opens for the steps
  with a window (Playwright's `headless: false`, over the config's
  `browser` options) for that run, so a person can watch it without
  editing the config. It is meant for a walk with `--step`, and works
  without it too: a walk cannot switch a browser that launched headless,
  and starting it again runs the steps that write again, so the choice is
  made before the walk starts. Each command a walk prints to start it
  again keeps `--headed`. `run.json` records `"headed": true`, and the
  summary's browser line and its walk sentence say so. On Linux and the
  other X11 or Wayland systems, a run with neither `DISPLAY` nor
  `WAYLAND_DISPLAY` set is refused with `headed-no-display` before
  anything runs, rather than failing at the first page.
- A token the program issues at run time can be kept out of the records.
  `secret(name, value)`, imported from `nukadoko`, registers it and
  returns it: from that call on, every file of the run and stderr write
  it as `{{secret.NAME}}`, and the step's own files written before the
  call are redacted again when its record is written. Until now only
  values loaded from env files were redacted, so an OAuth access token in
  a token response stayed in http.jsonl, in later requests' URLs, and in
  a step's `result`. `secrets.redactFields` in the config does the
  same without step code for the string value of each named JSON key or
  form field in an http.jsonl body, written `{{secret.field:NAME}}`;
  there is no default list. An earlier step's files are not rewritten,
  and under `--concurrency` a worker passes each value to the parent,
  which writes the system's `program.log`. `secret` throws for a value
  shorter than 4 characters, which nukadoko never redacts, and
  `nuka check` refuses a `redactFields` entry that is not a non-empty
  string.

- A third skill, `nukadoko-dev-tasks`, ships beside the other two (`nuka
  skill path` lists it). It has an agent do a chore in the development
  environment a developer already runs, such as creating a tenant or
  switching a flag, by composing the project's own steps into a short
  feature under `dev-tasks/` and running it with `nuka run --env dev`, or
  one step with `nuka do --env dev`, then reporting each step's
  `result`. The guide `docs/dev-tasks.md` shows the `dev` environment:
  services whose `url`s are the running servers, left out of
  `defaultEnvironments` so a plain `nuka run` never touches the
  developer's data. Nothing in the engine changed.

### Changed

- A walk a person stopped with `nuka step stop` says so where its exit
  code shows: `nuka step` prints `walk <n> ended: stopped by nuka step
  stop after step <k> (line <l>), not failed, exit 1`, and the
  `walk-stopped` finding adds that the scenario did not fail and that
  the run exits 1 because nothing shows it holds. The exit code stays 1.
  The nukadoko skill tells the agent to report the stop as the person's,
  not as a failure.
- The nukadoko skill now has the agent offer a walk of a scenario it just
  wrote, `nuka run <file>:<line> --step`, as the first check with the
  person, before running it alone: the person sees each step do what its
  sentence says, one pause at a time.

### Fixed

- A key listed in `secrets.redact` whose tracked env file holds a
  placeholder and whose untracked env file holds the real value had only
  the placeholder redacted, so the real value a step sent (a form body,
  a header) stayed in http.jsonl and the step record. The secret set now
  keeps every value each env file gives a key, not one merged value per
  name.

## 0.30.0 — 2026-12-06

### Added

- `nuka check` reports `program-placeholder-renamed`, an error, for a
  field of the program that writes `{world}`, what `{system}` was called
  before, and `nuka run` and `nuka do` refuse with it before any command
  runs. Such a field has no gap, since nukadoko fills no name it does not
  know, so the program would be handed those characters as they stand; the
  message names the field and the fix names `{system}`.
- `nuka steps <target>` lists the vocabulary of the scenarios a feature
  file, a `file:line`, or a directory selects: the steps their lines bind
  and the steps those call through `parts`. Each listed step names `lines`,
  the lines that bind it, and a step listed through `parts` names
  `part_of`, the listed steps that call it. A selected line that binds no
  single step is an `undefined-step` or `ambiguous-step` finding, which
  makes the exit code 1. An agent that changes one scenario reads only the
  steps it uses.
- A program can start several services in one system. `services` names
  each one, with its own `build`, `prepare`, `serve` or `url`, `env`,
  `lists`, and `root`, the directory its commands run in: a path under the
  project, or one outside it, such as another repository's checkout beside
  it. `external: true` names a service nukadoko only reaches at its `url`,
  and `primary` names the service the steps reach. Every port is chosen
  before any service starts, so `{service.<name>.url}` and
  `{service.<name>.port}` hand one service another's address, and the
  `services` fixture gives a step each service's `url`, `port`, `root`,
  `dir`, and `env` by name; a name the program does not write throws
  `UnknownServiceError`, which names the ones it does. Every request a
  step sends to a service that is not external carries the step's
  `traceparent`, so one trace runs through every service the step
  reaches, and each service's log is sliced into
  `program-log.<service>.txt` beside the step record. An environment moves
  services to URLs under its own `services`, so one set of scenarios and
  steps runs against local services and against deployed ones alike, and
  a conformance case holds both engines to that. A program that writes no
  `services` is one service named `main`.
- Every service's execution events count, not the primary service's
  alone. Each service that names `{events}` gets a file of its own, a
  step's slice of it is `events.<service>.jsonl` beside the step record,
  and `observed.events` holds one entry per service under `services`,
  with `null` for a service whose events nukadoko does not read. The
  files are read together, since a request to one service can make
  another write, and `whole` and `open` stay one answer for the step:
  the trace is one, so a line a service wrote for a request another
  passed on closes the work that one left open. A gap about one service
  carries its `service`, and the new gap `service-unrecorded` says the
  step sent a service a request and nukadoko reads none of its events,
  so no line says where that service's work ended. A step's `path`
  counts each service apart: its `entries` and `requests` carry
  `service`, each service's tables list marks its own `db` lines, and
  `run.json`'s `flags` has one row per service, flag, and side. An
  events key of a claim step takes `service` to count one service's
  lines alone, and leaves it out to count every service's; `nuka check`
  reports `events-service-unknown`, an error, for a `service` no service
  of a system the run would start has. Each line of a step's
  http.jsonl names the `service` of the system that answered it, absent
  for a request to no service's origin.
- `nuka check`, `nuka run`, and `nuka do` report
  `program-service-root-missing` for a service whose `root` is no
  directory, before anything builds: a checkout of another repository
  that is not there would otherwise fail at its first command.
- Under `nuka run --base`, a service whose code is a checkout outside the
  repository is the same directory for head's system and the base's, so
  its `build` runs once a run, and each system starts it in a directory and
  on a port of its own. run.json names the commit the checkout had and
  whether it held an uncommitted change, and the run summary names each
  checkout on a line of its own, since that code is what head's system and
  the base's both ran. A dirty checkout fails nothing.
- One set of scenarios and steps runs against services nukadoko starts and
  against services that are only URLs, such as a shared staging
  environment. `stepsReach`, on the program or on one environment, says how
  far the code that runs with the scenarios may reach into it: `"any"`, the
  default, leaves every helper as it is, and `"url"` says a service URL is
  the only way in. In a system that declares `"url"`, `runCommand` starts no
  process and throws `CommandRefusedError` wherever it is called, in a step,
  a project fixture, a hook, or the system's own `setup`, naming the helper,
  where it was called, the environment that declared the rule, and the
  request to send instead. The step record keeps the command it would have
  started with `refused: "steps-reach-url"` and no exit code, that
  execution's cell is `broke` whatever the step came to, and the run reports
  `command-refused` once per scenario and environment. `nuka check` reports
  a step or project fixture whose body calls `runCommand` while a system the
  run starts declares `"url"` as a `steps-reach-command` note, which `nuka
  check --fail-on steps-reach-command` makes fail a job.
- A system's `setup` makes the system's own test tenant through the program's
  test API, and every step reads what it returns as the `setupResult`
  fixture: one value per system, the same in every scenario of it, carried to
  a `--concurrency` worker, and in run.json as `systems[].setup_result`,
  redacted like every other recorded value. The system `setup` receives gains
  `services` and `conditions`, so it reaches another service at its URL and
  switches the environment's declared flags for the tenant it is making. A
  project declares the value's shape once, by augmenting the `SetupResult`
  interface, so every step that reads it is checked against that shape.
  Reading `setupResult` in a system whose program declares no `setup`, or
  whose `setup` returns nothing, throws `SetupResultMissingError`, and `nuka
  check` reports `setup-result-missing` before anything runs.

### Fixed

- `nuka scaffold --feature` writes one stub with captures for a line when
  a line in another feature file reads as the same pattern, no step
  binds it, it is a Then where this line is one (and not where it is
  not), and it carries the same docstring or table (or none). The stub
  binds both lines. That line counted as a line
  the capture would also match, so the stub's pattern was the line as
  written, and a Then line got no stub at all.
- A poll waits the rest of its own time, not the whole interval, before
  the reading that would pass its deadline, so it ends at that deadline
  instead of at the next multiple of 100ms after it. A step reserves one
  interval after its poll to judge the poll's last reading in, and a poll
  that slept the whole interval each time spent that reserve: a poll of
  950ms read at 1000ms, and every pause a loaded machine stretched took
  more of it, until the step ended at its own deadline with no claim
  judged. A step whose poll timeout is longer than its own timeout now
  judges its last reading on a loaded machine too. A pause after a
  reading that held is the whole interval still, since the reading that
  confirms it has to be a later frame.
- A broken `fits-text` names the first two readings that break the text
  when one reading breaks against two earlier ones at once: its own name
  has read another text, and another name has read the text it reads.
  The reading of its own name was named whichever came first, so a pair
  from later in the text stood where an earlier pair belonged, and the
  explanation did not read from the top as the text does. The earlier
  reading is the one named now. Which pair holds a text to its names is
  unchanged, and so is every text that fits.
- `--repeat`, `--concurrency`, and `--proof-runs` quote the value they
  were given. A word read as a number first, so `--proof-runs x` refused
  with `(got NaN)`, which names nothing the caller typed. The flags take
  the text as it is and read the count themselves, so the refusal says
  `(got x)`, as the Ruby engine's already did. A conformance scenario now
  holds both engines to it.

### Changed

- Loading a config, a program, or step files a second time in one process
  no longer compiles nukadoko's own modules again. Each load still gets its
  own copy of the project's files, of `node_modules`, and of
  `nukadoko/compat`, whose registries are what a load collects; the rest of
  the engine is one copy for the process. The engine's own test suite runs
  about a fifth faster, and the files that load a project many times about
  twice as fast.

- Breaking: one pass of a run against one program is a system, not a
  world. The word was nukadoko's own for one pass of the scenarios against
  one program, started for one environment and one tree, and cucumber-js
  gives the same name to the per-scenario `this` object the compat door
  carries: two different things under one word, and a program that starts
  several services holds the system under test as started, not a bag of
  scenario state. Nothing about how a run works changed. `run.json` keeps
  `systems[]` and `table.systems`, a cell's and a scenario execution's
  `system`, a step record's `system_name`, and a claim's
  `after_system_stop`; the run directory keeps `systems/<environment>/`,
  and `nuka do` its record's `system/`; the placeholder is `{system}`, the
  redaction writes `{{secret.SYSTEM_TOKEN}}`, an unjudged events claim's
  gap word is `system-unread`, and stderr opens those lines
  `system <name>:`. `ProgramWorld` and `ProgramWorldPlace` are
  `ProgramSystem` and `ProgramSystemPlace`. cucumber-js's `World` keeps
  its name wherever the compat door is what is being written about: the
  class and its constructor, `defineWorld`, `setWorldConstructor`,
  `worldParameters`, the `world_invalid` failure kind, the
  `duplicate-world` and `world-setup-failed` codes, and the step record's
  own `world` field. docs/typescript/upgrading.md names each move.
- Breaking: what a system's `setup` returns has to be a JSON value, because
  it crosses to a `--concurrency` worker and into run.json as JSON. A value
  that is not, such as a `Date` or a class instance, fails the system with
  `program-start-failed`, naming the path of the part that cannot cross
  (`setup returned a value that is not JSON at .customer.created`). A
  `setup` that only prepares data returns nothing, as before.
- Breaking: `exit_code` and `duration_ms` of a step record's
  `observed.processes[]` entry are optional. The entry of a command a
  system's `stepsReach: "url"` refused holds `refused: "steps-reach-url"`
  and neither of them, because a measurement of a process that never ran
  would be a lie. A reader that required `exit_code` reads it as optional.
- Breaking: run.json's system entry holds its services. `systems[]` keeps
  `name`, `tree`, `url`, and `error`, gains `primary`, and keeps the
  `setup_ms` and `stop_ms` timings; `commands`, `log`, `program_log`,
  `events`, `lists`, and the other timings move to
  `systems[].services[]`. The system's log moves to
  `systems/<environment>/main/program.log`, and its events to
  `systems/<environment>/main/events.jsonl`. A step's
  `observed.program_log` is `{ trace_id, stamped, services }`, one slice
  per service, in `program-log.main.txt` rather than `program-log.txt`,
  and `program_log_late` is keyed by service. A system at a `url` records
  `observed.program_log` with `services: { main: null }` where it was
  `null`. A program of one service is recorded the same way as one of
  several, so a reader needs one shape. docs/typescript/upgrading.md
  names each move.
- Breaking: a step record's execution events are keyed by service.
  `observed.events` is `{ trace_id, stamped, services, process_spans,
  whole, open }`: `lines`, `file`, `kinds`, `stamped`, `stamped_spans`,
  `unreadable`, `unowned`, and `process_requests` move into
  `services[<name>]`, and a step's slice is `events.<service>.jsonl`
  rather than `events.jsonl`. `events_late` is one entry per service,
  each `{ lines, file, truncated? }`, where it was one object, and the
  file is `events-late.<service>.jsonl`. A gap of `open` that is about
  one service carries `service`, and its sentence names it (`1 of the
  step's requests to service shop has no request line`). A `flags` row
  carries `service`, and a `path` entry and request do too; a key with
  no service is never the same key as one that has it, so a reader that
  joins a key by its text reads a record of an earlier version as
  another key. A CI step or a script that opens these files by path takes
  the new path, and a step may now attach evidence named `events.jsonl`,
  while a name of the shape `events.<service>.jsonl` or
  `events-late.<service>.jsonl` is refused instead. A program of one
  service is recorded the same way as one of several, so a reader needs
  one shape. docs/typescript/upgrading.md names each move.
- Breaking: an environment that writes `url` no longer takes the top
  level's `build`, `prepare`, or `root`. They are for the code the top
  level starts, and a `url` reaches code nukadoko does not start, so an
  environment at a deployed server had to write `build: []` and
  `prepare: []`, and with several services that was one more thing per
  service to forget. An environment that wants a command there writes its
  own.
- A fixture teardown error whose message has more than one line is one
  `fixture-teardown-failed` warning on stderr, its message folded onto one
  line; each further line used to read as a warning of its own. The
  record's `teardown_errors` keeps the message as it was.
- The bundled skill shows step code on each engine's own pages:
  `skills/nukadoko/references/ruby/` and `references/typescript/` hold the
  same pages under the same headings (step files, claim steps, fixtures,
  the program), an example that names a conformance case copied from it, and
  SKILL.md tells an agent which folder to read from the config file it
  finds. `references/ruby.md`, which translated TypeScript shapes into
  Ruby, is gone, and the worked examples moved to
  `references/typescript/examples/`.
- The package's README, the npm page, is the TypeScript engine's own:
  install, one step in TypeScript, and what this engine's commands add,
  with links to the project README and the documentation site for what
  both engines share. The project README is no longer copied into the
  package.
- The `zod` dependency is pinned to 4.6.7, up from 4.4.3. zod before 4.6.6
  can exhaust memory while it validates an oversized constrained
  collection (GHSA-mrhx-c7xc-m3w5), and `npm audit` in a project that
  installs nukadoko reported it with no fix the project could apply. Step
  contracts (`args`, `returns`) accept and refuse the same values. Their
  JSON Schema in `nuka describe` and `nuka steps --json` changes in one
  place: a `.nullable()` of a bare type is `"type": ["string", "null"]`,
  written after its `default` and `description`, where it was an `anyOf`;
  a nullable with bounds or an inner object keeps `anyOf`. zod 4.6 marks a `.default()` or `.prefault()` field as
  `defaulted` instead of `optional`, and nukadoko reads both as a key the
  line may leave out, so such a field is still filled from its default and
  never counts as a key a table or docstring has to fill.

## 0.29.0 — 2026-11-17

### Added

- `nuka verdict --trailer` prints one git trailer line that stamps a
  commit with what the newest run said about the working tree:
  `Nukadoko-Verdict: passed`, `failed`, `stale`, `none` (no run ended),
  or `unknown` (no tree id), with the run id and the tree the run
  recorded, and exits 0 whatever it says. It is the observing form of the
  gate: a `prepare-commit-msg` hook stamps every commit, and a team counts
  how often the plain `nuka verdict` would have blocked before it lets it
  block. Because the stamp names the tree, a later reader checks it
  exactly against `git rev-parse <commit>^{tree}`. `nuka verdict --json`
  carries the same line as `trailer`. Both engines.
- Under `--base`, each judgment a read cites carries `in_base`: whether
  the base's judgment file already held that very entry, or the change
  brought it. A row that stands on a judgment the change added says so in
  its `judgment` limit (`stands on a judgment by <name> that this change
  added`), so a reviewer sees which criteria the change both made and
  judged. Before, only the changed judgment files were named. Both
  engines.

## 0.28.0 — 2026-11-16

### Added

- A failed step record whose `error.kind` is `step_error` carries
  `error.at`: the project's own stack frames, each `path:line` relative to
  the project root, outside `node_modules`, at most five, redacted like the
  message. Both engines write it.
- `skills/nukadoko/references/ruby.md` says how each TypeScript shape the
  other references show reads in a Ruby project, and llms.txt's Ruby
  section names every fixture the gem gives and two playwright-ruby-client
  calls that do not behave as their TypeScript names suggest.

## 0.27.1 — 2026-11-16

### Changed

- nukadoko is tested against Playwright 1.63.0, and the `playwright-missing`
  install line names that version. The peer range stays `^1.61.1`, so a
  project on 1.61 or 1.62 keeps its own version.

### Fixed

- A step record on Playwright 1.63 had no `actions`, and the run warned
  `trace-version-unknown`: 1.63 writes trace format version 9. That version
  was measured to carry the same fields as version 8, and it is now read.

- `llms.txt` still described the program under test as
  `nukadoko.program.ts` and `defineProgram`, and the Ruby one as
  `nukadoko.program.rb`. It now describes `program` in the config, and
  names `parameterTypes` in the Ruby engine's config.

## 0.27.0 — 2026-11-16

### Changed

- **The program moves into the config.** `nukadoko.program.ts` and
  `defineProgram` are gone: the program under test is `program` in
  `nukadoko.config.ts`, a function that returns what `defineProgram`
  took. One file now holds the whole project, and `nuka run --base`
  judges a change as finely as before: the config's mapping is its text
  with the source of `program` cut out, and the program's `conditions`
  and `defaultEnvironments` are compared as they were. A change to how
  the program builds or starts is still no change to any criterion, and a
  change to an environment's conditions still is.

  A project root that still holds `nukadoko.program.ts`,
  `nukadoko.program.mts`, or `nukadoko.program.rb` stops every command
  that reads the project, `nuka check` included, with exit code 2:

  ```text
  refused	program-file-moved	-	nukadoko.program.ts is no longer read: the program under test is part of nukadoko.config.ts now, so nukadoko does not start what nukadoko.program.ts describes.
    fix: Move what nukadoko.program.ts describes into nukadoko.config.ts as its program, and delete nukadoko.program.ts; CHANGELOG.md, under "The program moves into the config", shows the move.
  ```

  A config that still imports `defineProgram` is refused with
  `config-invalid`. To upgrade:

  1. Move the object that `defineProgram` wrapped into the config, as
     the value `program` returns. Before:

     ```ts
     // nukadoko.program.ts
     import { defineProgram } from "nukadoko";

     export default defineProgram({
       serve: { command: "npm start", ready: "/" },
       env: { PORT: "{port}" },
     });
     ```

     After:

     ```ts
     // nukadoko.config.ts
     import { defineConfig } from "nukadoko";

     export default defineConfig({
       featuresDir: "features",
       program: () => ({
         serve: { command: "npm start", ready: "/" },
         env: { PORT: "{port}" },
       }),
     });
     ```

     A helper or a constant the program file declared moves with it, above
     `defineConfig`. A `url` or `setup` function stays a function inside
     the object.
  2. Delete `nukadoko.program.ts`, and take it out of any `files`,
     exclude list, or CI step that names it.
  3. Run `nuka check` until it is green, then `nuka run`.

  For the Ruby engine, `Nukadoko.program(**options)` in
  `nukadoko.program.rb` becomes `program: -> { { ... } }` in
  `Nukadoko.config`, and `nukadoko.program.rb` is deleted:

  ```ruby
  # nukadoko.config.rb
  Nukadoko.config(
    program: -> { { serve: { command: "bin/rails server -p {port}", ready: "/up" } } },
  )
  ```

  A `--base` ref from before the move needs nothing: the run still reads
  that ref's program file for its base world.

## 0.26.0 — 2026-11-15

### Added

- **A Ruby engine has started, held to the TypeScript engine by shared
  cases.** `ruby/` is the gem `nukadoko`, released on RubyGems with
  its own version and its own `ruby/CHANGELOG.md`: steps written as Ruby
  classes, `nuka check`, `nuka run`, and `nuka sig` for Steep.
  `conformance/` holds cases whose feature files both engines read; the
  TypeScript engine writes each case's `expected.json`, and
  `conformance/run-ts.mjs` and `conformance/run-rb.rb` compare each
  engine's findings and verdicts with it. Ten cases pass under both
  engines today: the todo, HTTP API, command-line, and sign-up examples,
  a page case, a step made of parts, a polling Then step, and three cases
  of check findings. A case may bring `files/`
  for its program and a `config.ts` or `config.rb` of its own. CI runs the
  cases under both engines, on Ruby 3.4, with the Ruby engine's
  unit and property tests. The npm package is unchanged.

- **The skill answers a reviewer's merge-risk questions from a run.**
  A common review rubric asks whether a change is verified, does only
  what it says, what it touches, how hard it is to undo, and whether its
  failures will be seen. `skills/nukadoko/scripts/merge-risk.jq` reads
  one run.json of `nuka run --base` and answers each question with what
  the run measured: the table's verdicts, the INTENT.md rows and the
  differences nothing declares, the tables and routes head touches
  differently (with the project's own list of sensitive ones), the
  deletes and updates new at head, and the unexpected failures and new
  errors. Each section says what the run does not measure: schema
  changes, and whether a caught error reached monitoring.
  `references/merge-risk.md` says how to read and report it, without a
  score.

- **`@expects:` tags name a failure a scenario causes on purpose.**
  `@expects:status=<500-599>`, `@expects:page-error=<name>`, and
  `@expects:error=<class>`, on a Feature, Rule, Scenario, or Examples
  line, accept one 5xx status, one name of an error the page threw, or
  one class of an error the program reported with `handled: false`, so
  a maintenance page or a declined card stays green. They are content, as
  condition tags are: under `--base`, a criterion whose `@expects:`
  tags changed is `changed`. `nuka check` reports a tag that does not
  read as `expects-tag-malformed`, and an `@expects:error=` tag where no
  world the run starts reads execution events as `expects-unread`. A run
  notes `expects-unseen` for a tag that matched nothing where every
  response, page error, or event of its kind was seen. run.json gives
  each step its `underneath` (its 5xx responses by status and its page
  errors by name, each with a count and the first one, and what could not
  be seen) and each scenario and row its `expects`, and a page error on
  a step record carries its `name`.

- **A step declares the states it requires, gives, and ends, and `nuka
  check` reports a line that can only run without one.** Some steps
  depend on what an earlier line did rather than on a value it returned:
  a person signed in, a book open on the page. `requires`, `gives`, and
  `ends` on `defineStep` take a state's name (`"book-open"`) or its name
  and the args key that tells holders apart (`["signed-in", "person"]`),
  the shape `from` uses, so `tsc` checks the key. `nuka check` walks each
  scenario and reports `state-missing` at a line whose step requires a
  state that no step gives, that no earlier line gave to the holder the
  line names, or that an earlier line ended; the fix names the giving
  step as a line to paste, with the holder filled in. A later line that
  needs the same state for the same holder folds into the first finding.
  A compat step, an unmatched line, an applicable compat Before or
  AfterStep hook, a custom World, and a composite whose parts touch the
  state while it says nothing make the state unknown, and unknown is
  never reported. `state-shape-mismatch` names a state some steps key
  and others write bare. `nuka run` refuses such a scenario before any
  step runs, under `--no-check` too, as it does for `from`. `nuka steps`
  and `nuka describe` show the three lists, each required state with
  `given_by`, the steps that give it. A step file that already passed
  one of these names as an option got a `step-option-ignored` warning
  before; `defineStep` now reads it, and refuses an entry it cannot read.

- **A Then can ask for a judgment, and a run checks that the judgment
  cites the value it read.** Some criteria no compare can decide: whether
  a greeting is friendly to a first-time visitor, whether a page reads as
  finished. A claim with `compare: "judged-as"` reads the value and
  judges nothing (outcome `for-judgment`; run.json records the value's
  `value_digest`, the sha256 of its key-sorted JSON). `nuka judge
  <feature>:<line>` shows each value, the quality the sentence names, and
  the judged view, and with `--meets` or `--misses`, `--by`, and
  `--because` records one judgment per value in
  `judgments/<feature path>.json`, a file the project commits. It refuses
  a value no channel of a step record holds, and a step record whose
  value no longer has the digest run.json recorded. The next run gives the
  row a `judgment` beside its verdict, never folded into it: `judged`,
  `pending`, `stale` (every judgment cites a value this run did not
  read, with the first difference), `misses`, or `uncitable`; anything
  but `judged` fails the run with a `judgment-<state>` finding whose
  `do:` is the `nuka judge` line. A value from a page is its ARIA
  snapshot, so a change only to how it looks keeps the judgment. Under
  `--base`, a new criterion whose Thens only ask for judgments is `held`
  on its judgment rather than `unproven`, the base world does not run
  it, and `table.judgments_changed` names the judgment files the change
  brings. The summary gains a judgment column and a "Held on a judgment"
  limit. The skill's new `references/judgments.md` says the judge is
  not the agent that wrote the change, and is given only the sentence and
  the value.

- **A change declares what it means to do differently, and `nuka run
  --base` checks each path difference against it.** "Changed paths" said
  what the program did differently at head, but only a criterion whose
  sentences changed had an account (`explained_by: criterion_change`);
  every other difference, including a refactor's and a planted side
  effect's, was `null` and left to a person to read. `INTENT.md` at the
  repository's top now holds one Markdown table, `| Target | Observation
  | Before | After |`, written in the change's first commit and approved
  as written: each row says that for the lines its target names (`@tag`
  terms and `field<op>value` terms read on the observed line), the
  observation (a kind of execution event, terms that narrow it, and at
  most one field whose value is observed) goes from before to after, as
  a count or as a value, and a row with both empty says it does not
  change. The format is in `docs/intent.md`, written so another tool can
  read the same file. A run under `--base` reads the file when the base
  does not hold the same text. Each difference a row declares carries
  `intent: <row>`, a criterion every one of whose differences is declared
  has `explained_by: "intent"`, and run.json's new `intent` names the
  commit that declared the file, whether it was the change's first, each
  later commit that changed it, and each row's result (`as_intended`,
  `not_happening`, or `not_reached` when no compared criterion is aimed at
  it). The findings `intent-unintended`, `intent-not-happening`, and
  `intent-unread` fail the run; a `not_reached` row fails nothing. The
  summary gains an "Intent" section and lists the undeclared differences
  first. A writer's own kinds (`x_...`) now take part in paths: counted
  by kind alone, or by the `x_` fields an intent row names, with the
  values redacted like every other recorded value, so a decision the
  application logs as its own event can be what a row observes.

- **`nuka verdict` says whether the newest run speaks for the working tree
  you have.** run.json's `commit` said whether the tree had uncommitted
  changes, and `dirty: true` is the same for every edit, so a later reader
  could not tell a run of the tree there is now from a run of an earlier
  edit. `commit.working_tree` now records the tree as one git tree id when
  the run starts: tracked files as on disk and untracked files
  `.gitignore` does not leave out, the state directory left out. It is
  `HEAD^{tree}` on a clean tree, so a commit after the run does not move
  it. It is computed through a copy of the index in a temporary directory,
  never staging into the real one and writing no file's contents to the
  object database, in about 20 ms on a repository of 2,000 tracked files.
  `nuka verdict [--json]` reads the newest run that ended, never starts
  one, and exits 1 with `run-missing`, `run-stale` (the tree moved after
  the run started), `run-partial` (a `:line` target, `--tag`, or a walk),
  or the run's own failed findings, relayed as it printed them. A pass
  says that run judged exactly this tree and left nothing red, and no
  more: a change no scenario touches passes while the old criteria hold,
  which the notes `criteria-unchanged` and `run-without-base` point at.
  Outside git it notes `working-tree-unknown` and leaves the verdict to the
  run's own table. The skill runs it before a change is called done, and
  `skills/nukadoko/scripts/claude-code-verdict-hook.mjs` is an example
  Claude Code hook, opt-in and installed by nothing, that holds a turn
  that changed the tree once while the verdict is failed
  (`skills/nukadoko/references/done.md`).

- **A Then that reads a page keeps what the page showed when its claims
  were judged.** `final.png` is taken when the scenario ends, and a page
  that changes on a timer can show another state by then: in a measured
  run a Then held on a badge reading "Saving..." while `final.png` showed
  "Saved". A claim step whose `observe` reaches `page`, `context`, or
  `pageAs` now takes a screenshot of each open page, then an ARIA
  snapshot of each, right after the reading its claims were judged on and
  before they are judged, under `judged/` in its record's directory. The
  step record and run.json carry it as `judged_view`, each file with
  `after_reading_ms`; a claim that compared an ARIA snapshot already holds
  one, so the view takes none (`aria_in_claims`). The view's calls run in
  a trace group of their own and stay out of `actions`. The run summary
  links it as `seen`: a column in the verdict table, the end of each
  Claims entry, and a red row's failure line; a Then that read no page
  links its step's `http.jsonl` instead. The links are relative to the run
  directory, so they open from `summary.md` and a copy of the run
  directory, not on a GitHub job summary page (docs/ci.md). Allure attaches
  the files to the step as `judged view` and `judged view ARIA`, the
  cucumber-messages `claims.json` names them, and `nuka do` records the
  same. It costs 50 to 100 ms and about 10 KB for each such Then;
  `judgedView: false` in the config turns it off.

- **Against the base, a changed path says what accounts for it.** Under
  `nuka run --base`, each criterion of a base pair in run.json's `paths`
  whose `result` is `changed` now has `explained_by`: `criterion_change`
  when the criterion is new or changed, so a person approves new
  sentences for it, and `null` when it is unchanged, so nothing in the
  feature files asked for what it did differently. The summary's
  `base → head` heading adds a line that counts the unchanged criteria
  compared, `Each of the 2 unchanged criteria compared did the same at
  the base and at head.` when each did, and lists the changed criteria in
  groups, each under a line of its own: the unchanged ones first, then
  the new or changed ones, then those that may differ. A refactor's
  reader finds its evidence, or the criteria that break it, without
  reading every difference.

### Changed

- `secrets-redact-key-too-short` says nukadoko never redacts the value,
  instead of naming a source file a reader of the message cannot open.
- `llms.txt` has a "Ruby" section: how the gem writes a step, a Then step,
  a fixture, the program file, and `sig`, and what the gem does not have
  yet. The nukadoko skill points a Ruby project at it.
- **The README is shorter, and its reference sections moved to
  `docs/guide.md`.** The README now reads in the order a new reader needs:
  what nukadoko is and why, the install for each engine, the first
  scenario, how a run is judged (the check before a run, claims, and the
  verdict table), CI in one step, the skills, the way in for an existing
  suite, what nukadoko does not do, and the status. An HTTP API, setup
  details, upgrading, secrets, the before and after of a promoted step,
  reports, self-healing, the compat door audit, the evaluation prompt, CI
  runs in depth, and the notes `nuka check` adds are in the guide, with
  their text unchanged. `docs/guide.ja.md` follows it.
- **The TypeScript engine moved to `typescript/`, beside `ruby/`.** The
  repository holds one engine per language now: `typescript/` is the npm
  package (`src/`, `tests/`, `scripts/`, `selftest-suite/`, `examples/`,
  `package.json`), and `ruby/` is the gem. What both engines follow stays
  at the root: `docs/`, `skills/`, `conformance/`, the READMEs, this
  changelog, and `llms.txt`. `npm run build` copies those shared files into
  `typescript/`, so the npm package ships the same 1478 files at the same
  paths as before, and nothing changes for a project that installs it. A
  contributor runs `npm` in `typescript/`.

- **A scenario whose claims held over a failing program is no longer
  green.** Claims that held over a page that answered 500 said nothing
  about the criterion, and the row read `held`. A passed execution whose
  steps got a response with a status from 500 to 599, whose page threw an
  error nothing caught, or whose trace holds an `error` the program
  reported with `handled: false`, is `broke` in its cell at that step
  when no `@expects:` tag of its scenario names the failure: its row is
  `failed`, and `unexpected-failure` names each failure, the step, and
  the tag that would accept it. Only a pass moves, so a control or base
  cell that failed at a Then still proves. The step's status is
  unchanged. What could not be seen (a line of http.jsonl that was not
  written, page errors past the cap) is a limit, never a failure. Not
  judged yet: a page error between steps or during a hook, a 5xx on a
  request a Before or After hook sends, and a 5xx on a script,
  stylesheet, image, or font, which http.jsonl does not record.

- **The run summary says in one place what the run does not show.** A
  green table read as covering more than it did, because each gap was
  stated somewhere else: "Scenarios with no claim" and "Unmeasured
  actions" after the claims, a left-out line under the table, a
  `check: skipped` line and a line per world for the program's log and
  execution events among the condition lines, and a held row whose
  control broke before its Then (`broke@<line>`) only in run.json's
  `reason`. They are now one section, "What this run does not show",
  right after the table's reasons, and the places they were no longer
  state them. run.json gains `limits`, the same entries, each with a
  stable `kind` (`left-out`, `check-skipped`, `control-not-proving`,
  `no-claim`, `unmeasured`, `after-record`, `unrecorded-log`,
  `unrecorded-events`), the place it is about, a `detail`, and a `do`
  where a command closes the gap or a `fix` where an edit would, so a
  jq query counts which criteria and kinds recur across runs. A head
  step's late lines are named once, on its own entry, and no longer
  counted again on its world. stderr ends with `limits: <n> <kind>, ...`
  for a run that has any. The summary computes the list from run.json's
  other fields and never reads `limits`, so a run.json an earlier build
  wrote renders with the section too. Left out on purpose, each because
  another section already states it with its consequence: red rows, held
  rows no control or base could prove, the commit, the selection, a
  walk, "Routes", "Flags", and "Changed paths".

- **A `failed` row's reason says where it passed, and names every
  environment where it broke the same way.** It named only the first
  required cell that did not pass, so a row red in `tokyo` and green in
  `utc` read as if one environment fell short, and the contrast was left
  to the columns. The reason now groups the required environments whose
  cells came to the same thing, as base and old cells already were, and
  ends with the required environments that passed: `a claim broke at
  line 5 in tokyo-midmonth, tokyo-monthend, and passes in utc-midmonth,
  utc-monthend, where it is required too`. That split is the shape a
  defect of the time zone or the clock leaves when environments declare
  them as `conditions`. The reason names no cause, since environments
  can differ in more than their conditions. A row with one required
  environment reads as before. No new verdict word: a split between required
  cells is just as often a regression on one side of a switch, and
  `failed` is right for both. The skill gains
  `skills/nukadoko/references/perturbed-worlds.md`, the recipe for
  time-zone and pinned-clock environments read through
  `{condition.<name>}`, with the clock seam the program has to offer and
  the pitfalls a trial run found, and docs/spec.md's "Out of scope" now
  points there and says what stays out of reach.

- **A path compares an outgoing call to a loopback host without its
  port.** A test run starts the services it calls on ports it picks as it
  runs, so the same call to `http://localhost:41873` at the base and
  `http://localhost:39211` at head read as one call gone and another
  come. An `http` line's `origin` on `localhost`, `127.0.0.1`, or `[::1]`
  is now kept without its port in every path key, and an `INTENT.md`
  `origin` term is read the same way, so a row aims at the call whatever
  port it was written with; any other origin keeps its port.
  `docs/intent.md` also says that a `@tag` only narrows which scenarios a
  row covers and that a tool with no scenarios reports a `@tag` row as
  `not_reached`, recommends that a decision event carry its inputs
  (`x_input`) so every tool evaluates a target on the same fields, and
  says that a value change that also changes the count is two rows.

### Fixed

- **A refactor gets its paths compared against the base.** `nuka run
  --base` built the base world only when a selected criterion was new or
  changed, so a change that left every criterion unchanged, a refactor's
  shape, compared no path, and each criterion read `did not run at the
  base`. The base world is now built too when head's program file names
  `{events}` in an environment of the run, and runs each row for
  `paths` alone (`for_paths`). Those executions are no cells: the table,
  the verdicts, and the exit code are what they were. It costs one more
  world per environment, its build and its start included.

## 0.25.0 — 2026-11-02

### Added

- **A step's WebSocket traffic is in its record.** A step that talked to
  the program only over Node's global `WebSocket` left nothing of that
  traffic in its record: the connection read as an `unmeasured` socket,
  and a failed step could say what it last saw only by putting it in its
  error text. Each socket's open and close, and each frame sent or
  received, is now a line of the step's `websocket.jsonl`
  (`evidence.websocket`, counted by `observed.websocket`): `event`,
  `socket` (a number per socket, so two people's sockets to one URL stay
  apart), `url`, `at`, and a text frame's `data`, redacted and cut as a
  body is, or `binary` and `bytes` for a binary frame. A frame sent
  belongs to the step that sent it; an open, a frame received, and a
  close belong to the step running when they arrived, since a socket kept
  in a fixture delivers them outside every step. One that arrives after a
  step's record, before the next step, is written beside that record with
  `after_step_end: true` and is not counted. The connection under such a
  socket is no longer an `unmeasured` socket. A WebSocket from a library
  over `node:http` (the `ws` package) is not seen this way and stays
  `unmeasured`. `nuka report --format allure` attaches the file as
  `websocket log`.

- **`nuka check` prints one `playwright-missing` for every step that
  needs the same install.** A suite with 18 steps that build `page` or
  `request` printed 18 errors with the same `do:` line, which hid that
  there is one thing to do. The text output now prints one finding,
  `(18 steps)` in its location column, with each step's line and what it
  builds under it, and the install line once. `--json` keeps one finding
  per step.

- **The Allure report attaches a step's MCP calls.** `nuka report
  --format allure` attaches `evidence.mcp` as `mcp log` beside the
  `http log`, so a reader of the report sees the measured MCP calls of a
  step, as they see its HTTP requests.

- **A step's MCP calls are measured, and the server's work for them
  counts for the step.** A step that called a tool through an MCP client
  left nothing in its record: the calls had no line, carried no trace
  context, and a step whose only work was an MCP call read as
  `no-requests`. `measureMcp(transport)` from `nukadoko` wraps the
  client's transport, so a project keeps the official SDK `Client`
  (stdio or streamable HTTP) and nukadoko imports no SDK:
  `client.connect(measureMcp(new StreamableHTTPClientTransport(url)))` in
  a fixture. Each request and notification a step sends through it is a
  line of the step's `mcp.jsonl` (`evidence.mcp`, counted by
  `observed.mcp`): the method, the id, the tool, prompt, or resource it
  names, `params` and `result` as JSON text redacted and cut as a body
  is, `is_error` for a tool that reported an error, a JSON-RPC error's
  `code` and first line, `duration_ms`, and `unanswered` or
  `send_error`. Each call carries the step's trace context in
  `params._meta.traceparent` (a caller's own value is kept), and over
  HTTP to the world the same value as its `traceparent` header, so the
  program's `request` line closes the call and a count of what it wrote
  can be exact. A call over stdio, or to another origin, leaves the
  step's events open with the new gap `mcp-unbounded` (with `calls`),
  since no line reports its end: an `at-least` claim can hold, an exact
  count is unjudged. `observed.events` gains `mcp_spans`, an MCP call
  clears `no-requests`, a call that starts after its step's record is
  counted in `after_step_end.mcp` and named on the summary's Unmeasured
  actions line, and `mcp.jsonl` is a reserved evidence name. A step that
  sends no MCP call reads as before, and no `schema_version` changes.
  The tests run it with the official client, `@modelcontextprotocol/client`
  2.4.0, a development dependency only, over both transports.
- **`nuka check` notes an MCP transport nothing can wrap.**
  `client.connect(new StdioClientTransport(...))` builds the transport
  inside the argument, so no `measureMcp` can reach it and none of that
  client's calls reach a step record. The new note
  `mcp-transport-unmeasured` names the config fixture or typed step that
  holds it. A transport built first and passed by name is not reported,
  since it may be wrapped where it is built.
- **A Then that reads a page says what the page had received from the
  world.** Such a Then sends no request, so its record kept
  `observed.events` not whole with the gap `no-requests`, and nothing
  said which state of the world the page showed when it was read. A
  claim step whose `observe` reaches `page`, `context`, or `pageAs`,
  in a run with a world, now records `pages`: for each page each browser
  context had open, the latest request whose response the page had
  finished receiving before the reading began (`last_response`) and every
  request in flight at some moment of the reading (`in_flight`), as
  indexes into `page_requests` (`method`, `url`, `trace_id`, `span_id`,
  `sent_at`, `finished_at`, `failed_at`, and `sent_during`: `this-step`,
  `earlier-step` with its `step`, `hook`, or `pause`). The two ids
  come from one read of the `traceparent` the request went out with:
  every page of one step shares the step's trace id, so when three
  pages each sent the same `GET` in one step, only the span id says
  which of the program's three request lines is which page's. The step's
  `pages` are the reading its claims were judged on; under `poll`, each
  reading has `pages` too, and a reading whose pages changed is a change
  point. It is the order nukadoko received Playwright's `request`,
  `requestfinished`, and `requestfailed` events in, never what the page
  drew, and no outcome changes. The summary's Claims entry for a Then
  read with a request in flight names each one (`, read with a request
  in flight (GET <url> on page 1, sent during the step at line 9)`), since
  a claim that held then may have held on a page about to change.
  Documents, `fetch` calls, and XMLHttpRequests to the world count; an
  EventSource, whose response never ends, does not. run.json and the
  cucumber-messages claims attachment carry both fields, `nuka do` records
  them, and `nuka report` checks that each index names a request. The
  record fields are additive, so no `schema_version` changes.
- **A polled Then stops once its reading has settled.** A broken claim
  that polls read until `poll.timeout_ms`, so while a scenario was being
  written, when most rounds break, each broken Then cost the whole
  timeout (5 s, against 0.1 to 0.3 s for one that holds). `poll: {
  timeout_ms, settled }` names a state a reading cannot leave once it
  reaches it (no busy element, the screen that loaded), as comparisons of
  a key `observe` returns with a literal the step writes. Two consecutive
  readings on which every settled condition holds and a claim does not end
  the poll, and the last reading is judged as before. A settled reading
  never makes a claim hold, and a step with no `settled` polls exactly as
  before. The failure message's first line ends with why the poll stopped
  (`; the poll stopped on reading 4, before its 5000 ms timeout, since
  readings 3 and 4 settled (screen equal "scoring")`, or `; the poll read
  until its 5000 ms timeout, and no two consecutive readings settled
  (...)`). The step record, run.json, and the cucumber-messages claims
  attachment carry `settled`: the `conditions`, and `stop` with the
  reading and what each condition read there. Each reading has `settled`.
  The summary's Claims entry says `settled on reading 4 (...)` or `not
  settled (...)` for a failed step, `nuka steps` prints each condition,
  and `nuka do` records the same fields. `defineStep` refuses a condition
  that would hold on no reading (a count or an order compare with a
  literal that is not a number, a blank text, an `is-a` that names no
  kind, an ARIA snapshot that names no node), a boolean literal, a key
  `observe` does not return, and a list that names every claim of the
  step, which would never stop a poll. The record fields are additive, so
  no `schema_version` changes.
- **A Then claims on the files an earlier step's commands changed.** A
  claim step's `files: { written: { of: runBuild, change?, under? } }`
  names a list that nukadoko makes from the producer's step record: the
  paths its `runCommand` processes added, changed, or removed
  (`observed.processes[].files`), with the changes `change` selects and
  the directory `under` keeps. A claim reads the key alone, as `equal`,
  `not-equal`, `has-item`, `has-same-items`, or a count, with its
  expected value from the sentence, so "the build writes nothing", "wrote
  the migration file migrations/0002_add_note.sql", "wrote exactly these
  files" (the docstring read as lines), and "changed no file under src/"
  are judged on what nukadoko measured, never on a list the step
  returned. An expected `{ from }` or `{ observe }`, a `view`, an `at`,
  and an `under` no recorded path can be inside are refused at import.
  The list is made only when every process of the producer was walked
  whole: a producer that ran no `runCommand`, a walk that was not made, a
  process that left its group running, or processes in two working
  directories leave the claim `unjudged`, with the reason, since a list
  nukadoko never measured is not an empty one. `measured` names the
  producer's `observed.processes[0].files`. The producer is chosen as an
  events key's is: `nuka check` reports the new errors
  `files-producer-missing` and `files-producer-ambiguous`, `nuka do`
  takes the producer's record through `--use`, and `nuka steps` and
  `nuka describe` show each key. The record fields are additive, so no
  `schema_version` changes.
- **`nuka run --tag` selects scenarios by tag.** `--tag "not @ios"` runs
  only the scenarios whose tags, those of their `Feature:` line and
  `Examples:` block included, meet the expression, `@name` or `not @name`;
  repeated, a scenario has to meet every one. A suite whose scenarios need
  different machines then splits by tag instead of by directory. The tags
  narrow the targets before the static check. A run whose tags leave out
  a scenario is `partial`, run.json's new `tag_selection` holds the
  `expressions` and how many scenarios they `left_out`, and the
  `selection` line of the summary's header names the flags and that count.
  A run whose tags leave out every
  scenario fails with `nothing-selected`, and another expression (`and`,
  `or`, parentheses) or `--tag` beside a `:line` target is refused with
  `invalid-value`. Under `--base`, a targeted file whose every scenario the
  tags left out stays in the comparison, so its criteria do not read as
  removed. The field is additive, so no `schema_version` changes.
- **A claim can state what a page shows by role and name.**
  `fits-aria-snapshot` judges the ARIA snapshot of a page or a locator
  that `observe` returns against an expected snapshot the line states,
  written in the YAML that Playwright's `ariaSnapshot()` prints, and asks
  nothing the expected snapshot does not name: each expected node fits an
  actual node of the same role and name at any depth, its children are
  found in order among the actual node's children with others between
  them (`/children: equal` and `deep-equal` ask for exactly those), and a
  state or a prop must be the one the actual line prints. nukadoko takes
  the snapshot itself, right after `observe` returns, through the
  `ariaSnapshot()` of the value's class, so a string or a plain object
  step code wrote breaks the claim rather than standing in for the page;
  the record keeps the whole snapshot as `actual`, labeled `ARIA snapshot
  of observe:<path>`. A broken line names the first expected line that
  fits nothing, the actual node it was looked for under, and the nearest
  actual node (`; expected line 2 (button "Submit") fits no child of form
  "Scores" (actual line 3); nearest: button "Skip" [disabled] (actual
  line 7)`); when no node there has the expected role, it names the
  actual children at the place the expected line would go, between the
  children its previous and next siblings fit (`, and no node there is a
  spinbutton; the 3 children at that place are actual lines 7 to 9`).
  The line shows the actual side as the numbered snapshot lines the
  misfit points at, from the child the previous sibling fit, at most 12,
  rather than the page's first characters (`(lines 6 to 9 of ARIA
  snapshot of observe:page)`). A snapshot the browser could not take,
  such as a locator that matched no element or more than one, leaves the
  claim `unjudged` with the browser's first line. `defineStep` refuses the compare on an
  actual from `from`, inside `each`, or with `view`, `at`, or `count`, and
  on an expected value that is a literal, `{ from }`, `{ observe }`, read
  through `expected_view`, or not a plain `z.string()`, since the expected
  snapshot is the text the line states and a tree a program wrote could
  be the actual one copied. A name or text between slashes, the `[active]`
  state, a prop beside a single top-level node, and a plain text YAML
  reads as another value are refused with their line, and an expected
  snapshot that names no node breaks the claim, since every page holds
  it. `nuka check` reports a docstring or a capture whose expected
  snapshot does not read (`claim-aria-snapshot-unreadable`) or names
  nothing (`claim-aria-snapshot-names-nothing`).
- **A claim can state the few fields of a large value.** `has-fields`
  holds when the actual object holds every field of the expected object
  with a value that fits, at every depth, whatever other fields it holds:
  an expected array fits an array of the same length whose items fit one
  by one, and any other value fits an equal one. A Then whose sentence
  states the status and the total of a response that also holds an id and
  a time no longer splits into one claim per field, or claims less than
  the docstring says: `{ actual: "body", compare: "has-fields", expected:
  "fields", expected_view: "json" }`. An expected object with no field,
  at any depth, breaks the claim and names where it sits, since every
  object holds it, and a `where` claim that overlaps an item claim cannot
  use the compare. `defineStep` refuses a literal expected value, and a
  sentence key read without `expected_view: "json"`: neither is ever an
  object, so the claim could only break. A broken `has-fields` line in the run summary and the
  failure message ends with the first expected field that does not fit,
  with its path and both sides (`; first field that does not fit at
  owner.name: actual "aki", expected "kei"`).
- **A claim can state a program's output whose parts change each run.**
  `fits-text` splits both texts into lines at `\n` or `\r\n` (one final
  newline on each side does not count, and output a program on Windows
  prints fits a docstring) and holds when the expected lines take up the
  whole actual text: an expected line that is exactly `...` always
  stands for any run of lines, none included, and `[..]` inside any
  other line stands for any characters within that line. A docstring
  such as `built [..] files in [..]ms` then `...` then `done` claims the
  build's output without one claim per stable line. The expected text
  comes from the sentence: `defineStep` refuses one from `{ from }` or
  `{ observe }`, since stand-ins a program printed would let any output
  fit. Judging tries each expected line only where it can start, so an
  expected text with no `...` costs time linear in its lines, and many
  `...` lines never make it slow. An expected text with nothing but
  whitespace outside its `...` lines and `[..]` breaks the claim, and a
  `where` claim that overlaps an item claim cannot use the compare. A broken
  `fits-text` line ends with how far the expected text fit and where it
  stopped (`; expected lines 1 to 2 fit, and expected line 3 fits
  nothing from actual line 2: actual "wrote dist/a.js", expected "wrote
  dist/c.js"`).
- **A `fits-text` claim can say two changing parts are one value, or two.**
  A named stand-in, `[..:name]`, fits as `[..]` does, and then every
  one of a name must have read the same text, and two names two texts, so
  `created run [..:run]`, `...`, `finished run [..:run]` claims the run
  that finished is the run that was created without stating its id. A
  name never moves a line: the text fits as though each were `[..]`, the
  first way it fits is taken (each `...` and each stand-in taking as
  little as it can, from the top and the left), and the names are read
  there, so judging stays one more walk of the expected lines rather than
  a search, which took 5 seconds on a 20,400-line output where two names
  could each read 200 lines. A broken line names the stand-ins, what
  each read, and the actual lines (`; every expected line fits, but
  [..:run] reads "r1" and then "r2" in actual lines 1 and 4: actual
  "created run r1 at 12:00", then "finished run r2"`). A `[..` that `]`
  or a name and `]` do not follow stays ordinary text, so a range a
  compiler quotes, such as `&buf[..n]`, still fits only itself; a text
  that read `[..:name]` literally before now reads a stand-in there.
- **A claim can name the kind of a value the sentence cannot state.**
  `is-a` holds when the actual value is of the kind its expected text
  names, read after trimming and ignoring case: `string` or `text`,
  `number`, `integer`, `boolean`, `list` or `array`, `object`, `null`,
  `uuid`, `date` (a real `YYYY-MM-DD` day), `timestamp` (a date and a
  time with seconds, joined by `T`, `t`, or a space, and `Z`, `z`, or an
  offset `+hh:mm`, `+hhmm`, or `+hh`), or `url` (an absolute `http` or
  `https` URL with no whitespace, control character, or format
  character). "The order id is a UUID" claims a generated id with
  `expected: { literal: "UUID" }`, where the sentence could only weaken
  to "the order has an id". An expected value that is not a string, or
  names no kind, breaks the claim and lists the kinds, and a `where`
  claim that overlaps an item claim cannot use the compare. `defineStep`
  refuses a literal that names no kind, and a kind the claim's `view`
  always makes (`string` through `text`, `list` through `lines`), which
  states nothing; `nuka check` reports a line whose capture names no kind
  (`claim-kind-unknown`).
- **The spec and the skill say how a sentence states exactly the fields
  of a value.** `equal` on two objects already broke on a field that only
  one side holds, a field set to `null` included, and named that field
  (`; first difference at password: actual null, expected nothing`), so
  a docstring read as JSON that states a whole response is claimed with
  `equal`, and one that states some of its fields with `has-fields`. A
  property test now holds the compare to it.
- **A claim can count.** `count: true` replaces the array that `view` and
  `at` leave with the number of its items, so "the list shows 3 orders",
  "at least one row came back", and "no item is left" are judged on the
  list itself, not on a length that step code worked out and returned:
  `{ actual: "orders", count: true, compare: "at-least", expected: {
  literal: 1 } }`. The expected number comes from the sentence, as a
  capture or a number word, and the count takes `equal`, `not-equal`,
  `greater-than`, `at-least`, `less-than`, or `at-most`. A value that is
  not an array breaks the claim and names its type, so an object with a
  `length` key, or a text, is never counted. The record keeps `count:
  true`, the label and the run summary line say `count of` before the
  place (`2 (count of from:list-orders@3.orders) equal 2 (sentence:n)
  held`), and `measured` still names the channel that held the list.
  `defineStep` refuses a count with any other compare, a count of a value
  read through `view: "text"` with no `at`, a literal that is no number,
  and an `expected_view` that makes a string or an array, since each
  claim would end one way on every line. A count and the list it counts
  are two places, so `nuka check` does not report them as one
  (`claim-compares-itself`), and an `each` judges a `where` claim and an
  item claim as one value only when both count or neither does.
- **A claim can state that a field is not there.** `lacks-field` holds
  when the actual object has no own key of the expected name, so "the
  response has no password field" is `{ actual: "body", compare:
  "lacks-field", expected: { literal: "password" } }`, or a capture such
  as `{field:word}` names the field. A field set to `null` is there, and
  the broken line names it and its value (`; field "password" is present
  and holds null`); an actual value that is not an object breaks the
  claim and names its type, and a missing parent breaks it as any
  undefined value does, so neither holds for a field nothing looked for.
  A blank name, which almost every object lacks, breaks the claim too.
  `defineStep` refuses a literal that is not a string, an `expected_view`
  that makes a list, and an actual value read as text, lines, or a comma
  list with no `at`, since each claim would break on every line. A
  `where` claim that selects the items with no `deleted_at` field reads
  that field's place, so it leaves a claim on another field of theirs to
  the data and is refused beside one on `deleted_at` or the item itself.
- **`nuka check` reports a `lacks-field` claim on a field the producer's
  `returns` drops (`claim-field-stripped`).** A step's result passes
  through its `returns` schema before the next step reads it: `z.object`
  drops every key it does not declare, and `z.strictObject` refuses the
  result. A claim that a `from` value lacks such a field then never
  breaks, and its `where` never leaves an item out, whatever the
  behaviour is. The check
  reads the field from a literal or from a capture of plain text, walks
  the claim's `at` (or, in an `each`, the item path) through the
  producer's schema, unwraps `optional`, `nullable`, `nonoptional`,
  `readonly`, and `prefault`, and stays silent for an object that keeps
  other keys (`z.looseObject`, a `catchall`), below a `default` or a
  `catch` anywhere on the path, whose own value skips the schema at every
  depth, and for any schema it cannot read to the end. Declare the field
  as optional in `returns`, such as `password: z.unknown().optional()`,
  so its presence reaches the claim.
- **A step record names the keys a step's `returns` dropped.** A typed
  step's `passed` record gains `returns_dropped`: each place in
  `result` where `returns` dropped keys that the step's code returned,
  such as `{ "at": ["user"], "keys": ["password"] }`, and `[]` when it
  dropped none. A `z.object` drops every key it does not declare, and so
  does a union or an intersection of one, so a key that `result` lacks
  was either never returned or thrown away, and the record now says
  which. Where nukadoko cannot see which keys were dropped (a getter, a
  Proxy, a key a class instance takes from its prototype, a pipe or a
  transform, or a record whose key schema can change a key), the entry
  gives the reason in `unmeasured` and covers every place inside it.
  nukadoko runs no code of the returned value to measure it. A claim
  step, a compat step, and a record an earlier nukadoko wrote lack the
  field.

- **Each step record holds what the program did inside the step.** A
  program file that names the new `{events}` placeholder
  (`env: { EXECUTION_EVENTS: "{events}" }`) hands a world nukadoko
  serves the path of a private, empty file, and the program appends one
  JSON line to it per operation it ends: a request, a database statement,
  a transaction, a job, an outgoing HTTP call, a flag, an error.
  docs/execution-events.md defines the line format, version 1, for
  production as much as for tests. Each step record gets the lines whose
  `trace` carries its trace id, from every process the program runs, in
  `events.jsonl` beside it, redacted and written again as JSON, and
  counts them in `observed.events`: by kind, how many did not read, the
  span ids of the requests it stamped (`stamped_spans`), and whether the
  step's work is `whole`, every stamped request reported
  and every enqueued job performed, with `open` naming each reason it is
  not (`no-lines`, `request-unreported`, `jobs-pending`, and the rest).
  A step that sent the world no stamped request and ran no `runCommand`
  process, such as a Then that only reads the page, is `no-requests`, and
  one that ran a `runCommand` process, whose requests nukadoko cannot
  count, is `processes-unbounded`.
  A line that arrives after the record goes to `events-late.jsonl`, the
  world's redacted copy to `worlds/<environment>/events.jsonl`, and its
  counts to the world's `events` in run.json. The file lives in a 0700
  directory of its own outside the run directory and is removed when the
  world stops. A world at a `url` refuses `{events}` by name, and its
  steps' `observed.events` is `null`. Only the program gets the
  variable that names `{events}`: the steps, and every process a step
  starts, get the rest of `env`, so no step's code can append a line
  that reads as the program's. A Then claims a count of the lines (the
  next entry).
  `evidence.attach` and `evidence.path` refuse `events.jsonl`,
  `events-late.jsonl`, and `events-read.jsonl`, names the harness writes.
- **A `runCommand` process carries the step's trace context.** When the
  run has a world, the process gets `TRACEPARENT`, the OpenTelemetry
  convention for trace context in the environment: the step's trace id
  and a span id made for the process. A command-line tool that copies it
  into the `traceparent` header of its requests makes the program's log
  lines and execution events for those requests the step's. A
  TRACEPARENT the step set itself is kept; one that is the runner's own,
  which a step that spreads `process.env` passes on, is replaced. The
  process's entry names the value as `traceparent`, `observed.events`
  lists the processes' spans in `process_spans` and counts the request
  lines that carry one in `process_requests`, and docs/execution-events.md
  asks a command-line tool to send the variable on. A process's requests
  are never waited for, so its step stays `processes-unbounded`.
- **run.json says, per flag and side, which criteria ran there and what
  they came to.** When a head step's execution events hold a `flag`
  line, run.json's new `flags` has one row per flag `name` and `side`,
  the side as the line names it, never as an environment's `conditions`
  declare it, so a scenario that turns a flag on for one person in a
  world declared off stands in both rows. Each row lists the criteria
  whose steps evaluated the flag on that side, with their table row's
  `verdict` and the cells there (`environment`, `role`, `outcome`,
  `line`, and the `gates` the lines named), and counts them by verdict.
  A criterion seen on the side only in controls is counted as
  `controls`, since its verdict is about another side, so a control
  that broke there is never counted as proof. The lines are read when
  the world stops, so a flag line a job wrote after its step's record
  counts too. A run whose lines name no flag, a world at a `url`, and
  the base and old worlds under `--base` add no row. The rows are
  evidence to join with the program's own record of the flag by `name`
  and `side`; nukadoko does not judge whether a flag may be turned on.
  The run summary gives each row one line under "Flags", with its
  counts and the gates its lines named; a line that named none adds
  nothing, since a side no gate turned on has none to name. The field is additive, so no
  `schema_version` changes.
- **A Then can claim what the program did inside an earlier step.** A
  claim step's new `events` key names a count of an earlier step's
  execution events, `{ writes: { of: placeScore, count: { kind: "db", op:
  ["insert", "update", "delete", "other"], committed: true } } }`, and a
  claim names the key alone as its `actual`: "nothing was written" is
  `{ actual: "writes", compare: "equal", expected: { literal: 0 } }`.
  nukadoko counts the lines the program wrote for that step, and no value
  step code returned stands in for the count. `of` is a step or a list of
  candidates, one of which ran earlier in the scenario. `count` selects
  by kind and field values, a value may come from the sentence
  (`{ sentence: "table" }`), and `defineStep` refuses a selection the
  format cannot judge: a writer's own `x_` kind, an undefined kind or
  field, a value outside a field's values, and a `db` selection that may
  count a write and does not state `committed`, since a rolled-back write
  would count as written. A claim on a count compares as a number, with
  `equal`, `not-equal`, `greater-than`, `at-least`, `less-than`, or
  `at-most`, against a number the line states. When the step judges its
  claims, it reads the earlier step's lines and waits while they may still
  become whole, up to the step's `timeout`, or 10 seconds, or a shorter
  `stepTimeout`, and never until a claim holds. The count is a range,
  and the claim holds or breaks only when every count in it gives that
  answer: otherwise it is `unjudged`, and its reason names the gap word,
  so an absence never holds on a step that sent no request
  (`no-requests`), a job that has not performed (`jobs-pending`), a
  program that has never reported the kind (`kind-unreported`), or a
  world at a `url` (`world-unread`). The record holds the count as
  `actual`, or as `actual_range` when it is not one number, `measured`
  names the step's own `events_read.<key>`, and `events_read` and
  `events-read.jsonl` keep the reading and the lines it counted. When the
  world stops, each reading is counted again over every line of the
  trace, and a claim that the whole count judges otherwise gets
  `after_world_stop` in run.json and makes its cell `broke`, since it was
  judged on lines still on their way: `nuka run` reports it as the
  finding `claim-judged-early`, since its scenario may have passed, and
  the summary's claim line says what the whole count came to, naming
  the lines it counted that the claim did not. A claim line shows a count
  that is a range as its range, and, under every
  outcome, the lines the count counted, grouped by what each one reports
  (the table and the statement, the route and the status, the job, the
  flag and its side), at most three groups and then how many lines the
  rest hold: "nothing was written" on a page that records each flag it
  asks breaks with `counted 1 line: db insert into events`, so the reader
  sees which table took the write without opening `events-read.jsonl`.
  The reading's `counted` and the claim's own `counted` list every
  group. `nuka check` names a claim it can
  only leave unjudged before a world starts: `events-producer-missing`
  when no earlier line runs a candidate, `events-producer-ambiguous` when
  two do, and `events-inlet-missing` for a served world whose program
  file names no `{events}` are errors, and `events-unread`, for a world
  at a `url` or a project with no program file, is a warning, since the
  other scenarios still run there.
- **`nuka do --use` supplies a claim step's `events` keys.** A step
  record whose step a key's `of` names supplies that key's execution
  events: the claim counts the lines the record kept, its `events.jsonl`
  and `events-late.jsonl`, with the world's copy for the kinds the
  program reported, and names the producer `<step>@<step record id>`.
  Two records for one key are refused, and a key no `--use` supplies
  leaves its claims `unjudged`. Before it stops its world, `nuka do`
  waits up to 10 seconds while the step's own execution events may still
  become whole, so a line written after the response reaches the
  record's `events-late.jsonl`, and the record names those lines in
  `events_late`, as run.json does for a run's step, so a later reading
  knows whether every one is there.
- **A line can state a count with `once`, `twice`, or `never`.** The
  literal rule reads the fixed words `once` and `twice` as `1` and `2`,
  under any compare, as a number word, so "the score row was inserted
  once" claims `{ literal: 1 }`. `never` joins the word table and fixes
  `0`, compared with `equal` alone (or `not-equal` alone right after
  `not`), as `no` does. `nuka scaffold --then` writes a literal for each
  of the three words.
- **The program file can name the places the program has.** `lists`
  in `nukadoko.program.ts` names one command per kind of place,
  `routes` and `flags`, and each prints one JSON object per line in the
  words the execution events use: `{ method, route, handler? }` for a
  route, the method uppercase and the route's template, and
  `{ name, sides }` for a flag. A key of the program's own starts with
  `x_`; any other key the kind does not have is refused, and so is a
  lowercase method, which would match no request line. In a world
  nukadoko serves with `{events}`, each command runs once after `setup`,
  in the tree's root with the world's env and placeholders, so it can
  ask the running program; it has 60,000 ms, `{ command, timeout_ms }`
  sets another limit, and its stderr goes to `program.log`. A list is
  read whole or not at all: a command that cannot start, exits with
  another code than 0, passes its limit, prints more than 16 MiB, or
  prints one line that is not one entry of its kind leaves the list
  unread and raises the new `program-list-unread` warning, which names
  the command and the line, and the world still runs every scenario.
  run.json's world gets `lists`, with each kind's `entries` count or
  the `error` that says why it was not read, and a `lists` phase in
  `commands` and `lists_ms` in `timings`. A world at a `url`, a world
  with no events file, the base and old worlds under `--base`, and
  `nuka do` read no list. docs/spec.md "Lists" gives the one-line
  command a Rails application prints its routes with.
- **run.json names the routes no step requested.** When a head world
  reads a routes list, run.json's new `routes` has one entry per method
  and route that a list or a head step's `request` line names, ordered
  by route and then method: its `handlers`, `listed_in` (each
  environment whose list holds it, empty for a route no list names),
  `requests` and `statuses` (every `request` line a head step owns,
  late ones included, each in exactly one entry), and the `criteria`
  that sent them with `counts` by verdict, by the rules of `flags`,
  each cell with its own `requests` and `statuses`. The requests the
  program matched to no route have the entry whose `route` is `null`.
  A request counts the same in a Given as in a Then, and an entry says a
  step requested the route, never that a claim read the answer. The run
  summary's new "Routes" section counts the listed routes the steps
  requested, names the ones no step requested apart from those whose
  handler a request reached through another route (a PATCH beside the
  PUT of one resource), counts the requests to a route the world's list
  does not name and the ones no route matched, and names each world
  whose list was not read. When every world whose list was read names
  the same routes, it counts them as the program's one list and says in
  how many worlds it is the same. With no routes list read, `routes` is absent,
  so a list that was not read never reads as one whose every route went
  unrequested. The field is additive, so no `schema_version` changes.
- **run.json's `flags` names the sides no criterion evaluated.** When a
  head world reads a flags list, every side it declares has a row, and a
  side no criterion's steps evaluated has one with no `criteria`, so the
  sides no step reached stand beside the ones that were. Each row then
  has `listed_in`, each environment whose list declares the side, empty
  for a side the lines named and no list declares. A flag whose criteria
  evaluated one side alone marks that row `only_side_evaluated: true`,
  list or not. The summary's "Flags" says `no criterion's steps evaluated
  it on this side` for such a side, adds `only this side was evaluated`
  and `no flags list that was read declares this side` where they hold,
  and names each world whose flags list was not read. With no flags list
  read, the rows are what the lines named, as before; the fields are
  additive, so no `schema_version` changes.
- **A broken `has-same-items` line names the items the two lists do not
  share.** It ended with the outcome alone, so a reader compared the two
  lists by eye. It now names the expected items that no actual item
  pairs with and the actual items that no expected item pairs with,
  paired as the compare pairs them, so a duplicate counts, each with its
  value and its index on its own side, the first three of each and how
  many more (`; 1 actual item is extra: ["4","chair","2"] (item 3)`).
  The failure message, the run summary, the Allure step, and the
  messages stream's exception all carry it. Two lists whose part between
  the items equal in place at their start and their end makes more than
  250,000 pairs of items get the line without it.
- **Each step in run.json carries its coarse execution path.** When the
  world stops, the one pass over its events file folds each step's trace
  into the step's new `path`: `requests`, the method, route, and status
  of each `request` line, in the order the step sent them, and
  `entries`, every other line counted by what it did: an error by class
  and whether it was handled, a write by table and op, an outgoing call
  by method, origin, path, and status, a job by name and phase, and a
  flag by name and side, with the gates its lines named. A line that
  arrived after the step's record counts as one in it does, so `open`
  names the trace's gaps over every line, and a job that performed late
  no longer leaves a path open. `maybe` counts the lines that may be
  any line. A path leaves out database reads, `tx` lines, row ids, and
  actors; reads stay out for now, since a query count moves with every
  cache. run.json's `flags` and `routes` read the flag entries and the
  requests of these paths in place of folds of their own, and their
  rows are the same. The field is additive, so no `schema_version`
  changes.
- **run.json and the run summary say what the program did differently
  between two environments.** When two environments of a run declare
  `conditions` that differ in exactly one condition, run.json's new
  `paths` compares their steps' paths criterion by criterion, steps
  aligned by their line, each side read from its cell's first execution.
  A count on a side is a range, as a count claim's is: two counts are
  the same when both are exact and equal, `changed` when their ranges
  cannot meet, and `open` otherwise, so a count a side's missing lines
  could still reach never reads as a change. A step one side never
  reached, since its execution stopped before it, makes its criterion
  `changed`. An open criterion whose every open count has one range on
  both sides, under the same gap words, is `same_so_far`, counted apart:
  correct, but nothing the run saw differs, so the summary lists it last
  in one line that names the gaps. A flag's side is what the pair
  switches, so no flag entry is compared there. A pair one of whose worlds read no events says so
  in `unread`, and a criterion that did not run on a side is listed in
  `not_compared` with why. The run summary's new "Changed paths"
  section gives each pair a heading that names the condition, a count
  line, and up to 20 changed or open criteria, ranked errors, writes,
  outgoing calls, jobs, requests, then flags, each with its steps'
  differences. The comparison is evidence, not a verdict: no finding
  gates on it. The field is additive, so no `schema_version` changes.
- **run.json and the run summary say what the program did differently
  at head than at the base.** Under `nuka run --base`, `paths` pairs
  each environment's base world with its head world
  (`between: { kind: "base" }`), for the rows the base world ran there,
  aligned by line as a pair of environments is, since the base runs
  head's pickle. Against the base, a flag's side is what the program
  did, so a flag whose side changed is a difference, which the summary
  reads as `off` → `on`. A row the base world did not run is
  `not_compared` with `did not run at the base`, and a base whose
  program file names no `{events}` makes the pair `unread` with that
  reason. The summary gives every base pair one heading, `base → head`,
  which counts each criterion once, and lists a criterion whose lines are
  the same in several environments once, naming them.
- **Against the base, `paths` compares the criteria that did not
  change too.** A code change under unchanged criteria is the case a
  person most needs to read before turning it on, and no cell of the base
  shows it. Where both program files name `{events}` for an environment,
  the base world now also runs, once, each row whose head cell there is
  required and ran and that no base cell runs, for `paths` alone. Such an
  execution is no cell: it gets no proof runs, the table and the verdicts
  never read it, so `table` is the same, byte for byte, as without it,
  and its `scenarios` entry carries `for_paths` with what it came to in
  a cell's words. Its scenario line on stderr ends with `(for paths)`. It
  costs about one more pass of head's rows at the base.
- **The program says what each of its tables holds, and "nothing was
  written" counts state.** `lists.tables` in the program file names a
  command that prints `{ "table": "events", "holds": "bookkeeping" }`
  per line: `state`, the default, `bookkeeping` (telemetry, an audit
  trail), or `infrastructure` (applied migrations, a job queue, a
  cache), from where the program already declares it. A page whose GET
  records the visit used to break every "nothing was written" claim, and
  every such Then had to name the tables it meant. Now a `db` count that
  names no `table` leaves out each line on a table that holds
  bookkeeping or infrastructure, and its record and its line name each
  line it left out: `events_read.<key>.left_out` and the claim's
  `left_out` group them with their `holds`, and the line reads `held;
  left out 1 line: db insert into events (bookkeeping)`. A count that
  names the table counts it as before. The list is read wherever a count
  is judged: head's worlds, the base and old worlds of `nuka run --base`,
  `--concurrency` workers, and `nuka do` when its step counts execution
  events. A table printed with two holdings is refused. A tables list
  that was not read leaves each line it would decide as one that may
  match (`holds_unknown`), so the claim is `unjudged` instead of counted
  either way, and `nuka do` now warns `program-list-unread` for it too.
  A program file with no tables list counts as it did.
- **`nuka run` notes a step whose `mutates: false` the program's own
  writes contradict.** The note `undeclared-write` names the scenario,
  the step's line, the step, and each table and op, for a head step that
  declares `mutates: false` whose trace holds a `db` write that
  persisted on a table that holds state, late lines included. It reads
  the program's execution events alone, never a request's method, and
  names no write that rolled back, none whose commit state no line
  decides, and none at all while a declared tables list was not read.
  It changes no status and no exit code.
- **A step's path says which writes are bookkeeping, and the summary
  reads them last.** A `db` entry on a marked table keeps its count and
  gains `holds`, and so does a difference in `paths`. A criterion's
  `result` reads the other differences, and is the new `marked_only`
  when its only differences are on marked tables, counted in `counts`.
  "Changed paths" lists those differences after the rest, under their
  own line, so a reader goes first to what a sentence is about and still
  sees a telemetry write that another reader of that table, such as a
  guard that turns a flag off, depends on.
- **`nuka run --order shuffled` runs each pass in an order a seed
  names.** The scenarios of one environment share one world, so a
  scenario that passes only because an earlier one left data in the
  program, or only because the one that spoils it runs later, passes on
  every run in file order. A shuffled run sorts the feature files, then
  each file's scenarios, by a key made from the seed and each path or
  line; a file stays whole, so one seed names one order at every
  `--concurrency`, and `@nukadoko:serial` keeps its meaning. nukadoko
  draws the seed, and `--order shuffled:<seed>` runs that order again.
  The seed is on stderr before the first scenario (`order
  shuffled:<seed>`), in run.json's new `order` field (`{ "kind": "file"
  }` otherwise), in the summary's condition list, and in every rerun
  command. A failed scenario's `do:` line in a shuffled run names the
  scenarios that ran before it in its pass, then it, since the line that
  runs it alone passes; under `--repeat` or `--concurrency` above 1 it is
  the run itself. Under `--base` the base and the old world run their
  cells in the order head ran the rows. File order stays the default,
  and its rerun lines are unchanged.
- **`nuka check` reports a count or an `each` on a value that is never
  an array (`claim-not-an-array`).** A claim that counts the items of a
  `from` value, an `each` over one, or an item claim that counts, read
  with no `view`, always broke when the producing step's `returns`
  parsed the value there as a string, a number, a boolean, an object, or
  a union, literal, or enum of only such values. The check now names the
  place and what the producer returns there. It sees through
  `optional`, `nullable`, and `readonly` alone, and stays silent on a
  schema that may parse to an array (`z.unknown`, a transform, a
  `default` or a `catch`).
- **`nuka check` reports a `from` path the claim step's own `args`
  drops (`claim-args-dropped`).** A claim step whose `args` declared a
  value as a `z.object` without the key a claim's path reads, while the
  producing step's `returns` could hold it (a `z.looseObject`, say),
  passed the check, and the run left the claim `unjudged` when the step
  returned the key and broke it when the step did not. The check now
  names the args object, the keys it declares, and the key it drops, for
  an actual path, an expected `{ from }`, and an item path of an
  `each`. A `lacks-field` claim, or a `where` that selects by one, whose
  field that object drops is reported too: it never breaks, and the
  `where` never leaves an item out.
- **`defineStep` refuses a view that always makes a type its compare
  does not read.** `text` makes a string, and `lines` and `comma-list`
  an array, so with no `at` after the view, `has-fields` or
  `lacks-field` on any of the three, `has-item` or `has-same-items` on
  `text`, a text compare (`contains-text`, `starts-with-text`,
  `ends-with-text`, `matches`, `fits-text`) on `lines` or
  `comma-list`, and an order compare on any of the three broke on every
  line. Only `lacks-field` was refused. The refusal names the view, the
  type it makes, the type the compare reads, and how to read the value
  instead. An item claim follows the same rule.
- **An `is-a` item claim that its `where` clause's type already
  implies measures nothing.** An order compare holds only on a number,
  and a `not-equal` only on a value of its expected value's JSON type,
  while a `where` that cannot compare an item breaks the `each`, so
  "every item over 10 has a number price" held whatever the prices
  were. The run breaks such a pair as measuring nothing when the kind is
  that type alone (`number`; `string` or `text`; `boolean`; `list` or
  `array`; `object`; `null`), and `defineStep` refuses it when the
  kind is a literal, and for a `not-equal` when its value is a literal
  too.

### Changed

- **A page's http.jsonl line names the `traceparent` it went out with.**
  A `via: "page"` line had no `traceparent`, so pages that sent the same
  request in one step had lines a reader could not match to the
  program's request lines, which all carry the step's trace id. Such a
  line now has `traceparent`, as Playwright read it off the request once
  its response arrived (nukadoko's, or the page's own), and
  `traceparent_sent_to`, the origin of its `url`: each hop of a redirect
  is a line of its own, so the origin is exact. The lines still follow
  the order the responses arrived in. A line whose header Playwright did
  not give within 500 ms has neither field. A `ctx.request()` line
  already had both, so a reader handles both kinds the same way.

- **A step that ran a command-line tool can have whole events.** A step
  that ran a `runCommand` process was never whole (`processes-unbounded`),
  so a count claim after a step that runs a CLI stayed unjudged, and a
  path compare left such a step open on both sides. Once each process
  the step ran has closed with no process of its group left, nothing it
  started can send the world another request, and the gap is no longer
  open: `whole` can be `true`, and a count claim after the step can
  hold or break. A process still running when the step's record is
  built, one that left a process of its group running, and one on
  Windows, where nukadoko sees no group, keep the gap. A process that
  leaves its group, as a daemon does with `setsid`, is not seen: a line
  it causes after a claim was judged is still found when the world
  stops (`claim-judged-early`). The program writes the line of a
  request whose client went away once it notices, which can be after the
  process closed: measured on a fixture whose tool leaves a streamed
  response early, under load, 3 of 210 such lines reached the file
  after the step's slice read it. A step that gave a process its trace
  context now waits for its lines as a step that stamped a request does
  (30 ms of quiet after the step ends, 300 ms at most), and none of 210
  came late. A step that ran a process is never `no-requests`.
- **Inside a step on POSIX, a `runCommand` process runs in a process
  group and a session of its own.** Its entry in `observed.processes`
  gains `group`: `"ended"` when no process of its group still ran as it
  closed, `"running"` when one did. It has no controlling terminal, and
  a terminal's Ctrl-C no longer reaches it directly: the process that
  runs the steps passes each SIGINT, SIGTERM, or SIGHUP on to every such
  group still running, before its teardown, so a `kill` of nukadoko's
  pid now reaches the command too. `timeout` sends SIGTERM to the whole
  group, so a helper that holds the output open no longer keeps
  `runCommand` from settling. A call outside a step keeps the caller's
  group, and Windows is unchanged.
- **A broken `equal` line on two lists with an item inserted or removed
  names the items the two do not share in order.** It named the first
  difference by place, and once an item is inserted every item after it
  differs by place, so the line pointed at the item after the insert.
  The line now keeps the longest run of equal items, in order, and
  names the missing and the extra items as a `has-same-items` line
  does, so an inserted row is one extra item (`; 1 actual item is
  extra: ["4","chair","2"] (item 3)`, where it read `; first difference
  at 3.0: actual "4", expected "3"`). Between two items it keeps, a
  stretch with as many items on each side holds items changed in place,
  and the line names how many and where the first differs (`; item 4
  (expected item 3) changed at 2: actual "2", expected "1"`). Two lists
  that differ only in items changed in place keep the first difference,
  which names the field, two that hold the same items in another order
  say so before it (`; the same items in another order, first
  difference at 0: actual "b", expected "a"`), and two lists past the
  same 250,000 pairs keep the first difference.

### Fixed

- **A process group whose last member is exiting reads as ended.** On
  Linux, an exiting process closes its files before it becomes a zombie,
  so `runCommand` could see a shared pipe end while that member still
  showed its old state, and record `observed.processes[].group` as
  `running` for a group that was already ending. A member whose
  `/proc/<pid>/stat` flags carry the kernel's exiting bit now counts as
  gone, as a zombie does, and a world's stop no longer waits for it.

- **A directory removed while `runCommand` walks the working directory
  no longer leaves the walk unmeasured.** The walk listed a directory,
  found it gone when it read it, and gave `observed.processes[].files` as
  `{ unmeasured: "the working directory could not be read: ENOENT ..." }`
  for the whole tree, so a program that makes and removes directories as
  it runs, or anything else doing so in that directory at the time, cost
  the step its file list and left a `files` claim on it unjudged. A
  directory below the working directory that is gone, or replaced by a
  file, when the walk reads it is now absent from that walk, as a file
  removed between the listing and the stat already was. A working
  directory that cannot be read still leaves the walk unmeasured.
- **`nuka run --base` runs the base world of the change that adds
  execution events.** When head's steps count execution events and the
  ref's program file names no `{events}`, the base tree's check stopped
  the whole tree on `events-inlet-missing`, so every base cell was not
  run, and a new row there could be neither proven nor compared. The
  base and old trees now leave that finding out, as they leave out the
  condition findings: each claim on a count there is `unjudged` with
  `inlet-unnamed`, and every other claim runs. Head keeps the error.
- **A pattern word that every object answers no longer breaks the
  literal rule.** `defineStep` threw `values?.some is not a function`
  for a claim with a literal on a pattern that holds the fixed word
  `constructor`, `toString`, or another name every object has, since
  the word table answered it with a function. The table is read by its
  own keys now, so such a word states nothing and the claim is refused
  with the literal rule's message. `nuka scaffold --then` threw the same
  way on such a pattern.
- **An `each` line counts one item as `1 item`.** The claim line of an
  `each` over one item read `(1 items)` in the run summary and the
  failure message; it now reads `(1 item)`, as a `has-fields` line
  already did for an array of one.
- **A Chromium page's requests carry a `traceparent` on Chromium 141
  too.** The DevTools filter that stamps a page's requests named the
  `EventSource` resource type, and Chromium 141.0.7390.37 refuses the
  whole filter over it ("Unknown resource type in fetch filter:
  'EventSource'"), so no page request was stamped and every step's
  `observed.program_log.stamped` read `0`, with nothing to say why.
  The filter now names a document, a `fetch`, and an XMLHttpRequest:
  Chromium pauses a page's `fetch` and its EventSource as an
  XMLHttpRequest (measured on 141 and 153), so an EventSource is still
  stamped.
- **A page's session that cannot stamp is no longer silent.** When the
  DevTools session of a page cannot be opened or its filter is refused,
  each step whose page then sends a document, `fetch`, XMLHttpRequest,
  or EventSource request to the world gets one `observed.unmeasured`
  entry of the new kind `page_request`, whose `detail` holds the
  browser's message, and the run summary names it on the step's line.
- **A claim no longer holds without a key an earlier step's `returns`
  dropped.** A `from` value reaches a claim after the producing step's
  `returns` has parsed it, and a `z.object` drops every key it does not
  declare. So under `nuka run --no-check` and `nuka do --use`, a
  `lacks-field` on such a field held, and a `where` over it selected
  every item, whatever the step returned. An `equal`, `has-item`, or
  `has-same-items` on an object that schema parsed held the same way
  when the step returned a key the expected value lacks, and so did a
  `not-equal` whose expected value differed only in such a key, and a
  `has-fields` whose expected object lost a key. The run now reads the
  keys the producing step's record names in `returns_dropped`, and
  leaves `unjudged` only a claim that those keys could change, with a
  reason that names the step, the place, and the keys (`step
  "a-user-signs-up" returned password at from:a-user-signs-up@3.user,
  and its returns dropped it, so the password field was there, and the
  claim was not judged`). A claim that holds whatever those keys held,
  such as a `lacks-field` on a field the step did not return, is judged
  as before, and so is a claim that breaks. A `where` claim that a
  dropped key could change stops its `each` at that item. A place the
  record names as `unmeasured` may have dropped any key. A record
  without the field, which an earlier nukadoko wrote, is read through the
  producer's `returns`: a key that a `z.object` there does not declare
  counts as one it may have dropped.
- **An `each` line names the item nukadoko could not judge.** The run
  summary line and the failure message of an `each` that an item claim
  left `unjudged` read only `unjudged`. They now end with the first such
  item, what it held, and why, as a broken `each` names its first broken
  item.
- **A where clause and an item claim read one value only when their
  `at` matches too.** An `each` broke with "the claim measures nothing"
  when its `where` and an item claim read one text through one view and
  compared in one order direction, even when their `at` named different
  paths: "every row whose a is over 10 has b over 5" broke on
  `{"a":20,"b":7}`. The two `at` paths are compared after a view now,
  and the reason names the `at` it read.
- **An undefined path names the first segment that found nothing.** A
  claim whose path's parent was missing and one whose last field was
  missing both broke with `<place> is undefined`. The reason now ends
  with where the walk first found nothing when that is above the last
  segment: `from:a@3.body.profile.name is undefined, since from:a@3.body
  has nothing at profile`, or `, since from:a@3.body is undefined` for
  a `from` value that is missing itself. An actual side, an expected
  side, and an item claim all say it.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `workflow`
example, Claude Opus 5.5, without `workflow.md` in the installed skill.
A fresh agent ran it, with only the installed package to read.
`nuka check` and `nuka run` passed (6 scenarios, 6 criteria held), in
file order and shuffled.

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Each Then claims the outcome a step returned, or that two refusal messages are equal. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The ticket states no refusal text for three cases, so the agent wrote the question under `Feature:` and claimed only the outcome there. It also wrote down that it read "shorter than 8" as 7 refused and 8 accepted. |
| S4 | met | The sentences name a registration, the confirmation link, and the sign-in, never the store. |
| S5 | met | Every email and password is in the sentence or the Examples table. |
| S6 | not met | Each refusal is its own scenario, but the unconfirmed sign-in, the second registration, and the short password claim `refused` without the reason. The ticket gives no text, so S3 and S6 pulled in different directions. |
| S7 | met | The Outline's name carries `<length>` and `<outcome>`. |
| S8 | met | A fixture gives each scenario its own store. |
| S9 | not met | The wrong-password scenario has two actions: the wrong password and the unknown email. Comparing the two messages needs both, and the skill does not say how to write that. |
| S10 | met | The registration is a Given where it sets up and the When where it is under test. |
| S11 | met | No step failed in the final run. The one failure read during the work, from `nuka do`, named the token and that no registration held it. |
| S12 | met | The ticket sits under `Feature:` word for word, and each scenario proves one of its sentences. |

The agent reported four things that slowed it. The skill has no shape
for a program that is a library called in-process: a per-scenario
fixture fit, but `fixtures.md` says the program under test is not a
fixture, and every claim then reads `measured: none` with nothing that
says this is expected. `nuka do` cannot run a step that needs state an
earlier step left in a fixture, since `--use` fills args only. The note
`repeated-scenario-prefix` closed every run about two shared steps that
took no measurable time, with "No change is necessary". The claims of
both Outline rows are listed under the Outline's Then line, so only the
expected value tells them apart.

## 0.24.0 — 2026-10-29

### Added

- **`showRequests` (experimental) puts a step's own requests on the
  screen.** A step that calls an API from its own process (the `request`
  fixture, `fetch`, `node:http`) left the trace viewer blank, or left no
  trace at all. With `showRequests: true` in `nukadoko.config.ts`, each
  such request is drawn on a page of its own, from the redacted http.jsonl
  line, and that page is traced: one trace group per request (`POST /notes
  → 201`), with the bodies sent and received. The step record lists the
  trace as `evidence.requests_trace` (`requests.zip`; a hook's is
  `<chunk>-requests.zip`), and its actions stay out of `actions`. The page
  uses the scenario's browser and launches it when no step has. A browser
  that cannot start costs the trace, never the step: the run warns once
  with the new `show-requests-failed` code. Default `false`.
- **`nuka run --step` walks one scenario with a person, one step at a
  time.** After each step the run pauses with the world, the browser,
  and the fixtures still open, writes a screenshot and an ARIA snapshot
  of each open page under `runs/<run_id>/pauses/<n>/`, and waits.
  `nuka step wait`, `nuka step next <pause> --walk <n>`, and `nuka step
  stop <pause> --walk <n>` answer it from another shell, so an agent can
  explain each step record and go on only once the person has answered.
  An answer names its walk and its pause, so a repeated call is safe: the
  same answer reports what followed it, another answer to that pause is
  refused (`pause-answered`), and an answer for an earlier walk is
  refused (`walk-not-current`) instead of moving the walk that replaced
  it. A stop skips the steps after the pause, runs the
  After hooks and the teardown, and records the scenario as `stopped`
  with the `walk-stopped` finding, not as failed. What a page sends
  while the run waits goes to the pause's `http.jsonl`, not to the
  step's. The run refuses more than one execution
  (`step-needs-one-scenario`) and a second walk in the project
  (`walk-in-progress`); `nuka step` reports a walk a signal ended as
  interrupted, and one whose run was killed as gone (`walk-gone`). A
  wait reports the newest walk until some `nuka step` call has printed
  how it ended, so a walk that ended before the wait started is still
  shown once. A pause where the scenario failed, at a step or at an
  AfterStep hook after one, prints its `failure` with the `walk-failed`
  finding and exits 1. A view's URL, title, and ARIA snapshot are
  redacted with the loaded secrets, its screenshot covers what shows one
  (see Changed), and a page that gives no view within
  5 seconds leaves it `null` instead of holding the pause. `nuka clean`
  keeps the run directory of a walk that is live (`walk-run-kept`).
  `run.json`'s `walk` lists the pauses and their answers, and the run
  summary says the run was walked, which is not the run a reviewer
  approves. The nukadoko skill's `references/reviewing.md` walks a real
  paused run now, in place of reading a finished run's records in order.

### Changed

- **`run.json`'s `counts` always has `stopped`,** 0 outside a walk. Under
  `--step`, a scenario's `status` and a cell's `outcome` can be
  `stopped`, and an After hook's `result.status` can be `SKIPPED`, which
  the compat `HookParameter` type now allows. `schema_version` does not
  move: the fields and the values are added.
- **A screenshot nukadoko takes covers the loaded secrets the page
  shows.** The scenario's final screenshot (`final.png`) and a pause's
  views mask with a black box each element, in every frame, whose text
  holds a loaded secret, and each input or textarea whose value does,
  through Playwright's `mask`; the page is left as it was. When those
  elements are not found within 5 seconds, no screenshot is written. A
  secret split across elements, on a canvas, in an image, or in another
  spelling is not covered, and traces are still not redacted.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `cli`
example, Claude Opus 5.5, without `cli.md` in the installed skill. A
fresh agent ran it, with only the installed package to read.
`nuka check` and `nuka run` passed (5 scenarios, 5 criteria held, each
claim measured on the process the When ran).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Each Then claims an exit code, the exact output lines, a JSON object, or the exact error line. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The ticket gives no data, so the agent worked out the totals from the stated rule before the first run and listed each assumption (exit 0, stderr, numbers in the object, whole amounts) and its open questions under `Feature:`. It named the tension it saw: S3 says to stop when the criteria give no example, and `writing-the-feature.md` says chosen values are expected once they are surfaced. |
| S4 | met | The sentences name the command, the file, the output, and the exit code. |
| S5 | met | The file contents, the arguments, and the expected text are in docstrings and the sentences. |
| S6 | met | The unreadable file and the bad line are their own scenarios and claim the exit code and the exact message. |
| S7 | met | The Outline's name carries `<line>`. |
| S8 | met | Each scenario writes its own file in a scratch directory. |
| S9 | met | One When per scenario, and one claim per Then line. |
| S10 | met | `Given an empty directory` establishes, and running tally is always the When. |
| S11 | not applicable | No step failed in the final run, so no first line was read. |
| S12 | met | The ticket sits under `Feature:` word for word, and each scenario proves one of its sentences. |

The agent reported three things that slowed it. `nuka do <step> --use`
with the record of a Given that made a `scratch` directory failed with
`spawn /opt/node22/bin/node ENOENT`: the directory was gone, since it
lasts one call, and the message blames the node binary. `scratch.dir("tally-")`
made `tally--<random>`, with a second hyphen. The `next:` lines of `nuka
scaffold --feature` give no `--description`, so the stubs say `TODO:
describe`.

## 0.23.0 — 2026-10-29

### Changed

- **A key `observe` returns under a `from` key's name no longer
  vanishes in silence.** A claim's actual resolves a `from` key first,
  so such a reading never reached the claim, and `nuka check` and the
  run stayed green. `defineStep` now refuses a step with `observe` whose
  claims read nothing it returns (every actual is a `from` key and no
  expected value is `{ observe }`), and the run breaks a claim whose
  actual `from` key `observe` also returned, naming the key.
- **`observe` no longer receives the actual `from` key of a claim whose
  expected value is `{ observe }`.** Such a claim compares an earlier
  step's value with a value `observe` works out from other inputs, and
  `nuka check` refused it as `claim-compares-itself` because `observe`
  received the actual key, with a fix no step file could carry out. The
  key is now withheld, as an expected key is, so the claim is judged;
  reading it throws with a message that names it as the claim's actual
  value, and the step is `unobserved`. A second `from` key
  that holds the same value is still refused, and the finding now says to
  take that key out of `from`.
- **`measured` no longer names a channel that only happens to hold the
  same number.** A claim on a line number of 1 read out of a JSON report
  named `observed.processes[0].exit_code` because the program exited 1.
  A number that another channel of the same record also holds (a second
  exit code or status, or the number written on its own in an output)
  now gives `measured: null`, the run summary's `measured: none`. So
  does any value while a text channel of that record (an output, a
  response body, a file's content) was cut, is not text, or was not
  read, since what it held is unknown: a code read out of a cut response
  body named `http.jsonl[0].status` because the status was the same
  number.

### Added

- **A claim can compare a prefix or a suffix.** `starts-with-text` and
  `ends-with-text` hold when the actual text starts or ends with the
  expected text. A Then whose old code checked `startsWith("--- a/")`
  keeps that strength, where `contains-text` was one step weaker. Like
  `contains-text`, an expected text of only whitespace or nothing breaks
  the claim, and a `where` claim that overlaps an item claim cannot use
  either compare.
- **`neither` states an empty value, as `no` does.** "Neither host path
  links to it any more" may claim `{ literal: [] }` (or `0` or `""`),
  compared with `equal`, where only `no`, `none`, `nothing`, and
  `empty` could before.
  `neither` and `nor` right before a table word negate it as `not`
  does ("neither empty nor blank" claims `not-equal ""`), and a
  `neither` that a `nor` follows states nothing, so "the reply is neither
  blank nor whitespace" cannot claim `""` with `equal`.
- **A number word in a pattern states its number.** A fixed word from
  `zero` to `twelve` states that whole number as its digits would,
  under any compare: "a relationship path follows at least three routed
  points" may claim `{ literal: 3 }` with `at-least`, and "one relation
  line was drawn" may claim `1`. A word inside a capture, an optional
  group, or an alternation still states nothing, and `{int}` still reads
  digits alone. `nuka scaffold --then` writes the number word's literal
  for a line that states its value with one, given a `z.number()`
  `--from`, with `equal` and a comment that a number word takes any
  compare.
- **A claim can compare a list in any order with the list a sentence
  states.** `has-same-items` holds when two arrays hold the same
  items, each as many times, in any order, so `["a", "a"]` against
  `["a"]` breaks. The view `comma-list` (on `view` or `expected_view`)
  splits a text at each comma and trims each item, so "the namespaces
  "CFP, Schedule, Registration"" claims a drawing that lists them in
  another order without the sentence or the reading being sorted.
  Like `equal`, it decides the value it reads, so a `where` clause that
  compares with it on an item claim's place is refused, and the nukadoko
  skill's reference lists it with the other compares refused there.
- **A broken `equal` names where its two values first differ.** On a
  text with more than one line or too long to show whole, the line
  printed both values and left a reader to compare them, or cut both at
  120 characters before the difference. The claim line now ends with the
  line or character where the texts first differ and what each side
  holds there (`first difference at line 2: actual "rent: 100", expected
  "rent: 101"`), and for two arrays or two objects the path of keys and
  indexes (`first difference at 1.name: actual "lamp", expected
  "desk"`). A short one-line text or a number shows the difference in
  its values already, and gets no addition. A character position counts
  code points, and the text shown around it never splits one, so an
  emoji before the difference moves it by one and prints whole.

### Fixed

- **A broken claim's failure message no longer shows part of a secret.**
  The message was built from the claim's values before they were
  redacted, then redacted as a whole, so a value cut at 120 characters,
  or around its first difference, could end inside a loaded secret that
  redaction then no longer found. The message is now built from the
  redacted values, as the step record and the run summary are, so the
  three name the same positions.
- **The `--base` summary no longer says the old world ran what it did
  not.** Under a changed mapping it said "the old world ran each
  unchanged criterion" even when the old world started for none of them,
  as when the base's config does not load. It now says how many it ran
  in every environment each one needed ("it ran none of them", or "only
  3 of the 16") and that each moved row says why. A `moved` or `unproven` reason now names every
  environment whose cell came to the same thing, where it named the
  first one alone. Each name is written as it is spelled, so a name
  holding `$&` or `$$` does not turn into other text.
- **`features-dir-missing` no longer names a config file that is not
  there.** In a directory with no config file, the finding pointed at
  `nukadoko.config.ts` and asked to correct `featuresDir` in it. It now
  points at the missing directory and says to create it or to run
  `nuka init`. When a parent directory holds a config file, the fix
  says to run nuka from that directory instead, since `nuka init` would
  start a second project inside it.
- **A broken `each` claim names the item that broke and what it held.**
  The run summary's line, and the Allure step named by it, stated only
  the declaration (`counter equal "#1"`), not the `#2` the item held.
  The line now ends with the first broken item and its comparison, and
  an item that is an object is also named by the first of its `id`,
  `name`, and `key` fields that holds a string or a number, recorded as
  `identity` on the item result: `item 1 (name "caller"): "#2"
  (observe:calls.1.counter) equal "#1" (sentence:counter)`. The step's
  failure message names the item the same way.
- **The spec no longer says a command-line project needs nothing for
  `--base`.** The base and old trees hold nothing git ignores, so a step
  that runs `dist/` output or a path into `node_modules` breaks there,
  and the cell reads like a product result. "Program" now says such a
  project needs a program file whose `build` makes that output in each
  tree, and that head needs it built before `nuka run`.
- **`docs/upgrading.md` names 0.19.0 and 0.20.0 as releases that need
  no action.** Neither had a section, and the list of such releases did
  not name them, so a reader could not tell "no action" from "missing".
- **"0.21.0 to 0.22.0" in `docs/upgrading.md` covers four more moves.**
  A reworded sentence makes its row `changed` and `unproven`, not
  `moved`, and `@held` is the tag for a base that already has the
  behaviour; a Then that returned a value for a later Then hands it to a
  step that runs; a fact an old Then checked that no sentence states (an
  exit code, a status of 200) goes in the When as a precondition; and a
  command-line tool that runs ignored build output needs a program file
  with `build` for `--base`, named wherever a tool's configuration names
  `nukadoko.config.ts`.
- **The skill no longer gives two answers for a note on a step being
  rewritten.** `SKILL.md` said not to act on a note unasked, and
  `checking-steps.md` said to describe every field, so a
  `schema-field-undescribed` note on a Then under rewrite read both ways.
  The rule to describe each field now covers a step you write or
  rewrite, and the rule on notes covers the steps you are not changing.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `http-api`
example, Claude Opus 5.5, without `http-api.md` in the installed skill.
The agent that prepared this release ran it, not a fresh one, so it had
read the 0.22.0 eval above and the opening lines of `cli.md` and
`workflow.md` before it wrote the feature.
`nuka check` and `nuka run` passed (7 criteria over two environments, 13
scenario runs and 2 control runs: 6 held, 1 proven).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Each Then claims a status code, a name, the created item, a list item, or a count. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The ticket gives no data, so the agent chose the names, the unknown id, and the bad bodies, and listed each under `Feature:` as an assumption. Every status the Thens claim is one the ticket states. |
| S4 | met | The sentences name the route, the body, the status, and the answer, never a handler or the store. |
| S5 | met | Names, the unknown id, and the bodies are in the sentence or the docstring. |
| S6 | not met | The 404, 400, and 422 paths are their own scenarios and claim the status the ticket gives, but the 404 Then does not claim "with an error" at all: the ticket gives no error text, and the agent listed that as a question instead of stopping before those scenarios. |
| S7 | not applicable | The feature has no Scenario Outline. |
| S8 | met | Each scenario that reads an item creates it with a Given, and the count scenario compares the count with a reading of the list it took itself, since the server serves every scenario. |
| S9 | met | One When per scenario, and one claim per Then line. |
| S10 | met | The Givens create items, and the request under test is always the When. |
| S11 | met | A Given that cannot create its item names the status and the first 200 characters of the answer. |
| S12 | met | The ticket's sentences sit under `Feature:` word for word, and every scenario traces to one of them. The created id is proven by reading the item back with it, which the feature states as an assumption. The count criterion is proven by its control: with `ITEM_COUNT` off the count Then fails. |

The agent wrote its HTTP steps with the `baseURL` fixture and `fetch`,
because the project did not have Playwright. Two steps that declare
`returns` and no `args` failed to load with "defineStep args must be a
zod schema", as in 0.22.0: the message still does not name the missing
key, and `nuka check` also listed three files that only import those
steps under the same error.

## 0.22.0 — 2026-10-28

### Changed

- **A typed Then declares claims instead of running code.** A step
  either runs (`run`) or claims (`claims`), and `defineStep` refuses a
  claim step that also declares `run`, `returns`, `mutates`, or
  `parts`. A claim names the value it reads (`actual`, a path into a
  `from` value or into what `observe` returns, with an optional `view`
  of `text`, `lines`, or `json` and an `at` path), one of nine
  compares, and where the expected value comes from: a key the sentence
  fills, an earlier step's result (`{ from }`), a literal the pattern's
  fixed words state (`{ literal }`), or a second reading (`{ observe }`).
  A literal that is not exactly a run of the pattern's own words, or `0`,
  `""`, or `[]` for `no`, `none`, `nothing`, or `empty` (compared with
  `equal` only, or with `not-equal` only right after the fixed word
  `not`, as in "the list is not empty"), is refused at import, and so is a boolean literal
  against a value `observe` computed. So is an args schema that rewrites
  a value a claim reads (`z.coerce`, a transform, a preprocess, a pipe,
  `trim` and the other overwrite checks, `catch`, a default or a
  prefault, a refine on an object or an array, or any of these on the
  args object itself): a claim names `expected_view` to read the line's
  text as `json`, `lines`, or `text` instead. Each side of a claim is
  judged as one plain JSON snapshot, taken where the value comes from:
  when `observe` returns, at each poll reading, when the producing step
  returns for a `from` value (each later step receives a fresh copy of
  it), and before the args schema runs for a sentence value. The
  snapshot is of the place the claim reads alone (the path with its
  `at`, or the array of an `each`), so `users.0.name` and `users` at
  `0.name` record one value, and an object key set to `undefined` is
  absent, as in JSON. The record shows that snapshot. An args schema
  that still changes a value at a place a claim reads leaves the claim
  `unjudged`; one that strips a key no claim reads changes nothing.
  `observe` receives a structured clone
  of its inputs, made again for each call; an input that cannot be
  cloned (a `Proxy`, a class instance that holds a function) leaves
  every claim `unjudged`, naming the key, and `observe` does not run.
  A claim step with no `observe` judges every value its line states: a
  pattern capture no claim reads is refused at import, and a docstring
  or table key no claim reads is the new `nuka check` error
  `claim-sentence-unread`, and the run breaks the step's claims for it. A `Date`, a
  bigint, `NaN`, a `Proxy`, or a value nested deeper than 256 levels
  leaves the claim `unjudged`, and the reason names it. An expected
  value from `from` or `observe` gets `expected_measured`, the channel
  that holds it, and the summary prints `expected measured: none` for a
  constant a When step returned.
  `defineStep` validates one copy of the claims, `from`, `parts`,
  `poll`, and patterns, frozen at every level, and the run reads only
  that copy: a getter, a setter, a Proxy, a class instance, or a hole in
  an array in them is refused with its path, and so is a claim with a
  key it does not have (a misspelled `at`). Only a step `defineStep`
  returned, in a `from` tuple or in `parts`, is kept as it is; an
  object that merely carries the step brand is copied. A change to the
  step file's objects after the call throws at import. Discovery runs
  only the step `defineStep` returned, not a copy of it. A `where` claim whose path
  (`actual` then `at`, with or without a `view`) starts the path an
  item claim reads, or the other way round, is refused when it compares
  with `equal`, `contains-text`, `matches`, or `has-item`. With an
  order compare or `not-equal`, the run breaks the claim when the
  `where` claim implies it (`greater-than 10` then `greater-than 5`)
  and judges any other pair on the data. `matches` runs on
  a worker thread, and judging as a whole is bounded by the step's
  deadline: a pattern still running when it passes is stopped, and each
  claim and item not judged by then is `unjudged`, with how many. `observe` receives every
  args key except the ones a claim compares with, and `resultOf` throws
  inside a claim step, so an earlier step's value reaches a claim only
  through `from`, under a label that names it. `poll: { timeout_ms }`
  reads again until every claim holds on two readings in a row, and
  stops 100 milliseconds before the step's deadline when its timeout
  would run past it, so its last reading is judged.
  nukadoko compares and records each claim. Before
  this, a Then was code that called `expect`: in ten small projects that
  use nukadoko, 32 of 35 Thens kept the expected value in step code, where
  a reader of the feature could not see it, and a value compared with
  itself or with a constant passed unnoticed. A Then that calls `expect`
  now fails `nuka check` with `then-without-claims`; docs/upgrading.md
  says how to move one across.

- **The `then-mutates` warning is retired.** It read a declaration it
  had to trust; whether a step in Then position acts is now a fact of the
  step file (`run` or `claims`), so `nuka check` reports a Then bound
  to a step that runs as the error `then-without-claims`. The
  `then-compat-step` warning now says that a compat step cannot declare
  claims, so nukadoko cannot see what it judges.

- **`scenario-without-then` covers every scenario no claim judges.** It
  also warns for a scenario of only `*` lines, which it used to leave
  alone, and for one whose Then lines each bind a step that is not a
  claim step, such as a compat step. Each of those passes whenever its
  steps run without an error.

- **`nuka scaffold --then` writes a claim step.** With one value the line
  states and one `--from`, it writes one `equal` claim, with `view:
  "text"` for a chained `stdout` or `stderr`; with any other mix of
  stated values and `--from`, it writes an `observe` stub that throws
  `not implemented: <name>` and one claim on what `observe` returns. The
  expected value is always one the line states: a capture, the docstring,
  the table, or the literal of a word such as `none` or `empty`, never a
  value `observe` computes, so a pattern that states no value is refused
  (exit 2), and `nuka scaffold --feature` skips such a Then line with a
  note. A word's literal is the one of the JSON type the single `--from`
  value's `returns` schema declares (`""`, `0`, or `[]`), compared with
  `equal`, or with `not-equal` right after the word `not`; with no
  `--from`, several, or one whose type the word fixes no value of,
  `--then` refuses and `--feature` skips the line with a note. A stated
  value and a `--from` value of two different JSON types (a `{string}`
  capture against a `z.number()`) are refused: a claim across them never
  holds, and a claim on a word of the line instead would leave the stated
  value read by nothing. Neither writes a claim across two JSON types, or
  a step with no `observe` whose line states a value no claim reads.
  `nuka scaffold --feature` writes the same claim step for a Then line.
  Neither writes `mutates: false` or an `assert` body any more.

- **`nuka check` reports notes, and `--fail-on` gates on any code.** A
  check report has three severities: errors, warnings, and notes. The
  notes are the findings `nuka tend` reported (`fixture-unused`,
  `from-unused`, `package-type-missing`, `parameter-type-unused`,
  `pattern-unbound`, `schema-field-undescribed`, and
  `step-description-todo`), and they are computed only on a check of the
  whole project, because `pattern-unbound` needs every feature file. The
  two secrets codes, `secrets-public-key-unknown` and
  `secrets-redact-key-unknown`, are warnings of every check. A note never
  changes the exit code by itself: `nuka check --fail-on <code>[,...]`
  turns a listed code into a failing exit, prints `fail-on: <code>
  reported <n> finding(s)` on stderr, and `--json` carries
  `fail_on_hits`. A code that `nuka check --codes` does not list as a
  check code is refused with `fail-on-unknown-code`. One command that
  reports everything static is less for an agent to read than two
  commands that load the same project and print the same findings.
  `pattern-unbound` now names the feature directories it scanned.

- **`repeated-scenario-prefix` is a note of `nuka run`.** The run that
  just ended computes it from its own scenarios and step records, before
  `run.json` is written, so it is in `run.json`, the summary, `--json`,
  and the text after the count line. It never changes the exit code. It
  measures one run, and that run is the one whose output a person or an
  agent is already reading; a separate command that reread the newest run
  reached almost nobody.

- **A step record measures each channel a step reaches, and names what
  it cannot measure.** `observed` gains three keys. `http` counts the
  requests the step's process sent through `fetch`, `node:http`,
  `node:https`, or a Playwright request context, and each one is a line
  in `http.jsonl` with its `request_body` and `response_body`, kept as
  redacted text of at most 16 KiB each; headers are never written.
  `files` lists the paths the step changed in a scratch directory or
  wrote through `node:fs`, with their content after the step, at most
  8 KiB per file, from at most 64 KiB read per step, text or binary; a
  path whose identity cannot be read is named in `unmeasured` instead,
  and reading it never throws
  into the step or ends the run. A `fetch` in a step gets exactly the
  arguments the step passed, whatever object its `init` is, so a stream
  or FormData body there is unread. A `fetch` body is read only to
  just past 32 KiB, so recording a body of any length costs about that
  much memory, and a body nukadoko stopped reading has `bytes_read`
  instead of `bytes`, with `incomplete` only when nukadoko stopped
  waiting for it, and `error` when it failed on its own. Each line is
  written when its request completes, so a finished request costs only
  its count. A `node:http` response with no body by protocol (HEAD, 204,
  304, `content-length: 0`) is written at its status, and one the step
  never read is written at the step's end without a wait, as unread. A
  request with no response when the step ends is written with
  `status: 0` and an `error` that says so and how long it had, from
  every client; an upgrade or a CONNECT is a line with its real status.
  A request or a `runCommand` process a step starts after its record
  was written is written beside that record, marked `after_step_end`,
  never in the next step's files, run.json's `after_step_end` names
  the `http.jsonl` that holds the requests, and a request still open
  when the run ends gets its line before run.json is written. `unmeasured` lists, as
  `{ kind, detail }`, each process started without `runCommand`
  however it ended (by its program and argument count, never its
  arguments, a `NAME=value` word, or a directory), `Worker`,
  connection that carries no recorded request, one the step opened or
  one opened before the step that it wrote to, and UDP datagram sent
  through `node:dgram`, once per address, and the run
  summary gives each such step one line under "Unmeasured actions",
  with what it started after it ended. Each
  `runCommand` process gains `env`, its environment as a difference
  from the runner's, and `stdin`, the file that holds its `input`;
  `ctx.evidence` refuses `process-<n>.stdin.txt` and `process-<n>.json`
  as harness names (see docs/upgrading.md).
  `env` names every variable, and shows a value only when it is an
  absolute path that exists when the process ends, a decimal integer, or
  `true` or `false`; any other value is `{ "hidden_bytes": <n> }`,
  so a token a step passes through `env` stays out of the record, even
  one that starts with `/`. `args_origin` names where each key of `args` came
  from: a capture, the docstring, the table, an earlier step's result,
  the command line, or the schema. `nuka do` writes the same shape.
  Before this, a step that called `fetch` or `node:child_process`
  directly left a record that looked complete and was not. Each channel
  is now measured where it can be measured exactly and marked where it
  cannot, and a write is still never inferred from a method. The patches
  install once per process, record only inside a step, and keep each
  builtin's name, length, promise form, and synchronous throws, so msw
  and nock keep working (measured with msw 2.15.0 and nock 14.0.17), and
  nukadoko's own I/O is not recorded as the step's. Neither is a write
  Playwright's server makes on its own (a trace chunk, a network log, a
  HAR, a video), whichever code launched the browser, told apart by the
  code that made the call; a file the step asked Playwright to write,
  such as `page.screenshot({ path })` or `download.saveAs(path)`, is
  listed. The directory Playwright writes to for a browser nukadoko
  launches is now inside the execution's evidence directory, so
  retention and `nuka clean` remove it after an exit that left it.

- **`baseURL` and `environments` move from the config to
  `nukadoko.program.ts`.** The config holds the criteria, and the program
  file holds the program under test, so a change to how the program is
  reached is not a change to a criterion. A program nukadoko does not
  start is `url` there; an environment is an `environments` entry there,
  with its `policy`, `envFiles` (after the config's), and `version`,
  and it can override any field of the program. `baseURL` or
  `environments` in the config is refused with `config-key-removed`: the
  message names what replaces each, and the `fix:` line says where each
  goes in `nukadoko.program.ts`. `browserContext.baseURL` and
  `requestContext.baseURL` stay refused, now naming the world's URL as
  the one source.

- **A run ends in a verdict table, which replaces run.json's
  `verdicts`.** A row is a criterion and a column an environment; a
  cell reads `pass`, `fail@<line>` (a claim broke at a Then line),
  `broke@<line>` (it stopped before a claim was judged, or a hook failed,
  which its reason names with when it ran), `flaky@<line>`
  (its runs disagree), or `·` (it did not run, with the reason), and each
  row is `held`, `proven`, or `failed` (and under `nuka run --base`,
  below, `removed`, `unproven`, or `moved`), with one sentence that
  says why. The exit code is 1 when a row is red: `failed`, `unproven`,
  or `moved`. run.json's `table` holds it, with `base: null` unless the
  run compares with a base, each
  scenario entry names its cell's `role`, and `counts` gains
  `controls` and `controls_not_run`, while `scenarios`, `passed`,
  `failed`, and `not_run` count required cells alone, as the stderr count
  line does; a run with a control adds a `<n> control runs` line under
  it. The run summary opens with the table and one line per red
  row, and its per-feature tables and durations are gone; its "Claims"
  section marks a control's entries, and it names `--proof-runs`
  (`table.proof_runs`) when it is not 2. A passing
  scenario says the code does what it says, not that the scenario would
  notice otherwise; a control that fails is the run that shows it would.

- **A run without `--env` runs every environment that declares
  `conditions`.** It runs `default` only when none does. An environment
  with no conditions, such as a deployment target, needs a URL or
  credentials a local run may not have, so it runs when `--env` names it.
  A program file that names `defaultEnvironments` chooses the selection
  itself, so a deployment target can declare the switches it runs with
  and still stay out of every local run.

### Removed

- **`nuka run --since` is removed; `nuka run --base` replaces it.**
  `--since` quoted what moved in the criteria since a base and the step
  files behind them, and never failed a run, so a criterion approved at
  the base could change meaning under a rewritten step with nothing red.
  `nuka run --since` now refuses with `removed-flag` and names
  `--base`, and its `do:` line is `nuka run --base` with the ref given
  to `--since`. run.json's `since` and each scenario's `criteria` are gone,
  with the summary's "Criteria since" section and the refusal codes
  `since-ref-unknown`, `since-outside-git`, and `since-git-failed`.

- **`nuka tend` is removed.** Its findings are notes and warnings of
  `nuka check`, its `--fail-on` is `nuka check --fail-on`, and its
  summary lines (`scanned:` and the field-description totals) are gone.
  No project that uses nukadoko ran it except one test that gated on two
  codes, and its summary was read nowhere. `nuka tend` now refuses with
  `removed-command` and points at `nuka check`.

- **Four notes are removed: `fixture-replaces-builtin`,
  `fixture-touches-app`, `parameter-type-support-origin`, and
  `post-navigation-read`.** A survey of the projects that use nukadoko
  found the first three reported nowhere, and `post-navigation-read`
  reported only the wait step itself, never a read that raced the page.
  No job gated on any of them, so each one only added to what an agent
  reads. Their modules and tests go with them.

- **`nuka run --probe` is removed.** It ran a passed read-only Then a
  second time with one capture changed and noted a Then that still
  passed. The second run was an execution the feature did not name, it
  reached only typed steps that declared `mutates: false`, and its note
  was wrong by design for a sentence such as "at least n", so a quiet
  probe said less than it seemed to. A Then is judged from its step
  record and its step file instead. `nuka run --probe` now refuses with
  `removed-flag`, the `then-passed-with-changed-capture` and
  `then-probe-not-measured` notes are gone, and run.json's scenarios
  have no `probes`.

- **`observed.http_reads` and `observed.http_writes` are removed**, from
  the step record and run.json, with the Allure parameters `http reads
  (observed)` and `http writes (observed)`. They counted requests by
  HTTP method, and a method is a proxy for a write, not a measurement of
  one: a GraphQL or RPC-over-POST read counted as a write, and a server
  that writes on a GET counted as a read. They also saw only `request`,
  `page`, `context`, and `pageAs`, so a step that called `fetch`
  counted nothing. Fields were removed, so the step record's
  `schema_version` is 4. The envelope's is 4 as well, for this and for
  the verdict table below.

- **The run summary's "Declared vs observed" section is removed.** It set
  `mutates: false` against the method counts and against the files a
  `runCommand` process changed. It put a proxy beside a declaration as if
  the two could disagree, and every read over POST appeared there by
  design. A reviewer reads the declaration and the step record side by
  side.

- **`runServer` and `nuka init --server` and `--server-url` are
  removed.** A server started from a fixture was the documented way to
  run an HTTP program, so every project started its program its own way,
  nukadoko could not start a second tree's program, and a record could
  not say which program answered. `serve` in `nukadoko.program.ts`
  replaces it, with a free port per world, a ready path that answers 2xx
  rather than a port that accepts a connection, and the program's output
  in `program.log`. `nuka init --server` and `--server-url` refuse with
  `removed-flag` and name the program file; `runServer` is no longer
  exported, and a config or a step file that still imports it is refused
  with a sentence and a `fix:` line that name `nukadoko.program.ts` and
  the entry of docs/upgrading.md that shows the move, where Node's own
  message named only the missing export.

### Added

- **`nuka run --base <ref>` compares each criterion with the base and
  judges it.** A criterion is its feature file and name; its content is
  its steps with their effective keywords, docstrings, and tables, its
  Examples row, and its condition tags and `@held`, so a rename, a move,
  or a tag such as `@smoke` leaves it `unchanged` (with `renamed_from`,
  taken only where one candidate matches, the same file first, so the
  answer never depends on the order the files are read in; a criterion
  whose other tags changed is marked `retagged` and runs in the old
  world, since a tag can select a hook, and so does a renamed or moved
  one, since a hook can read the name; both sides are read whole,
  whatever the targets, and a run given targets calls removed only a
  criterion of a file they name, so a `do:` line that targets one row
  makes the same comparison), and any
  edit to what a person approved makes it `changed`; the others are `new`
  or `removed`. The mapping (the files under the features
  directory other than `.feature` files, the whole config but
  `stateDir` and `retention`, which cannot change what a step sends or
  sees, compared by its loaded value and by the config file's own bytes,
  so a constant a config function closes over counts, and each
  environment's `conditions` and the `defaultEnvironments` list) is
  compared as one unit. Two more worlds run where a row needs them, each
  in a tree under the run directory that the run removes: `base`, the
  ref's code under head's criteria and mapping, runs a new or changed row,
  and its Then has to fail there in `--proof-runs` runs for the row to
  be `proven`; `old`, head's code under the ref's criteria and mapping,
  runs an unchanged row when the mapping changed or the row is retagged
  or renamed,
  in each environment the ref's program file requires it in, with head's
  recipe of that name, and it has to pass
  there. A control proves an unchanged row as it does without `--base`,
  unless the row is moved. The rows are `held`, `proven`, `removed`, `failed`,
  `unproven` (nothing shows a Then failing without the change, which a
  compat Then never can, and its reason then says so), or
  `moved` (an approved sentence no longer holds under the steps it was
  approved with), and the gate is red on the last three. The base world
  builds the ref's program file, a `url` function receives `tree` to say
  where the base is deployed (one that answers the base with head's URL
  leaves the base world's cells not run, with the reason), and neither
  tree installs anything: both
  resolve packages from head's project. The stderr `steps` line counts
  the step records of every world, since a tree's are in its directory too. A tree's worker redacts what it
  writes with head's secret set as well as its own, so a ref whose config
  marks a value public never prints head's secret. A signal stops a tree's workers
  (SIGTERM, the 5 seconds a world gets, then SIGKILL) before its world
  and the trees, and a worker's files are written in the run directory;
  a signal while the trees are made waits for the checkout, then removes
  the trees and the worktree registration. Either way the run exits with
  128 plus the signal's number and writes no run.json, however soon a
  stopped worker closes.
  git runs against a tree with the
  repository's hooks off, and the next `nuka run --base` and `nuka clean`
  remove a worktree registration a killed run left under `runs/` once its
  directory is gone. run.json's `table` gains `base`,
  `mapping_changed`, and `mapping_changes`, a row gains `change`,
  `renamed_from`, and, removed, `lines`, and a base or old execution
  names its `world` and its `row`. The summary opens with what was
  compared, adds a `change` column and the base and old columns, and
  quotes each removed criterion. A shallow clone that lacks the base is
  refused with `base-shallow` and the `git fetch` that gets it (a full
  hash or a branch by its name, and `git fetch --unshallow origin` for an
  abbreviated hash or a revision expression, which no server fetches); a ref
  that names no commit, a project outside git, a git failure, and a
  `featuresDir` at the project root are refused too. A base feature file
  that does not parse is the warning `base-feature-unparsed`. Each
  `unproven` or `moved` row is a `criterion-unproven` or `criterion-moved`
  finding with its reason, whose `do:` line, `nuka run <file>:<line>
  --base <commit>`, judges the row again against the commit the ref
  resolved to, by its full hash, so a branch that moves on does not
  change what it compares with; a removed row, which has no cells,
  is not a `criterion-without-required-cell` finding. `--base` does not
  support yet a symbolic link at, above, or under the features directory
  or at the config file, a feature file outside the features directory
  named on the command line, a workspace package linked into
  `node_modules` from inside the repository (the base world alone), or a
  submodule or a nested repository (the state directory, where the run
  makes its own trees, is never read as one): each leaves the world it reaches
  unbuilt, its cells not run with the reason, and the `do:` line of a
  row that turns red runs the row without `--base`, with a `fix:` line
  where an edit lets `--base` build the world. Where one hides part of
  the mapping, `mapping_changes.unseen` says why and the mapping counts
  as changed, so an unchanged row is `moved`, never `held`.

- **Conditions, and controls that prove a scenario.** An environment in
  `nukadoko.program.ts` declares the switches of its program as
  `conditions` (`true`, `false`, or a string a tag can name: no
  whitespace, no `@`, and not `"true"` or `"false"`, which would read as
  on), and a scenario names what
  it needs with `@with:<condition>`, `@with:<condition>=<value>`, or
  `@without:<condition>` on its `Feature:`, `Rule:`, `Scenario:`, or
  `Examples:` line. Its cell is `required` where the environment meets
  every tag and a `control` elsewhere. A control never turns the run red:
  when it breaks a claim at a Then line, it runs again until it has broken
  the same claim at the same line `--proof-runs <n>` times (2 by default),
  and then the row is `proven`. The values need not agree, since an id
  that differs per run would make every proof flaky, and the cell keeps
  each run's value in `actuals`. One failure could be the program being slow once, and
  proof is the one verdict that reads a failure as good news. Under
  `--concurrency`, a proof round runs in a worker of its own, which runs
  BeforeAll and AfterAll again; what goes wrong there makes the round's
  control cells `broke` with the reason and a `proof-run-incomplete`
  warning, and the row reads as one no control proves, so under
  `nuka run --base` the base world runs for a new or changed row. `nuka check`
  reports `condition-tag-malformed` (`@with:x=true` among them, which
  names the boolean as text), `condition-unknown` (a condition no
  environment declares, with what to do once its switch is removed), and
  `condition-unmet` (a scenario no environment of the default selection
  meets). Under `--env`, such a scenario is not run: its row is left out
  of the table, `table.left_out` counts it, and stderr and the summary say
  so in one line, so a hook failure's `do:` line, which names one
  environment, runs as printed. A row with no required cell, which only a
  run under `--no-check` reaches, has a `criterion-without-required-cell`
  finding whose `do:` line runs the scenario where it is met. `@held`
  says the base already has the behaviour, which `nuka run --base`
  checks.
  `conditions` are declarations nukadoko trusts and does not check
  against the program, so the placeholder `{condition.<name>}` hands the
  program its environment's value as text (`env: { BANNER:
  "{condition.banner}" }`), and the switch and the declaration cannot
  disagree. Each table cell names the conditions its role came from, and
  the summary's column heading shows each environment's.
  The messages stream, which a JUnit-reading CI gates on, leaves out
  every control execution, proof runs included, so a green run reads
  green there, and each test case carries a `verdict.json` attachment
  (`application/vnd.nukadoko.verdict+json`) with its row's verdict. Each
  Allure result keeps the status it ran to, with the row's `verdict` as
  an `excluded` parameter and the cell's `role` as a label, and a
  control's is named `<scenario> (control)`: a control that failed is a
  failed result there by design, and a CI gates on `nuka run`'s exit
  code. `examples/acceptance/http-api` runs one
  flag-gated scenario that a control proves.

- **`nukadoko.program.ts` builds, prepares, starts, and stops the program
  under test.** Its default export, written with `defineProgram`, holds
  `build` (commands run once per run in the tree's root), `prepare`
  (once per world, with the world's env), `serve` (`command`, `port`,
  `ready`, `timeout_ms`) or `url`, `env` with the placeholders
  `{port}`, `{url}`, `{dir}`, `{root}`, `{world}`, `{token}`, and
  `{condition.<name>}`, `setup(world)`, and `environments`. A command is an argv array or a
  string split on whitespace, never a shell. Every phase has a limit:
  600 s for each `build` or `prepare` command, and 60 s for `setup`
  and a `url` function, each changed with `timeout_ms` (`{ command,
  timeout_ms }`, `setup: { run, timeout_ms }`, `url: { resolve,
  timeout_ms }`), a whole number of milliseconds from 1 to
  2,147,483,647, the longest delay a Node.js timer keeps. Every command
  runs in a process group of its own, and a `build` or `prepare`
  command's group is killed when the command exits, so nothing it left
  running outlives it. Stopping a group, `serve` or a command past its
  limit, sends SIGTERM and gives the whole group up to 5 seconds to end
  before SIGKILL, so a server a shell started still writes its last
  lines after the shell exits. On Windows, which has no
  process group, `serve.command` is the server itself or a launcher that
  stays running with it, since nukadoko cannot stop what a launcher that
  exits leaves behind. Each phase prints one line on
  stderr as it starts, and what the work of `setup` or a `url` function
  prints reaches stderr and `program.log` redacted, while what other code
  prints meanwhile goes where it always goes. A `setup` or `url` function
  past its limit is abandoned: the world fails, the log says so, and the
  `signal` in the function's argument is aborted, which stops it if it
  honours the signal. A signal while a world starts stops it at once
  and leaves no program running, in `nuka do` and under `--concurrency`
  as well, and aborts a running function's `signal` too. `serve.ready` is a path on the world's own server, starting
  with one `/`; the ready check counts only a 2xx answer and never
  follows a redirect, and a world that never gets one names the last
  answer it got. `url` is an `http:` or `https:` URL with no user or
  password, refused when the file is read, and a url function's answer
  is held to the same rule when the world starts. Step files load before
  any world's env is set, at every `--concurrency`, and a step reads the
  world's env when it runs. `{port}` has a value in every world with a
  URL: in a `url` world it is the URL's port, as written or the
  scheme's. A placeholder a world has no value for is the check error
  `program-placeholder-unfilled`, for the worlds a `nuka run` with the
  same `--env` flags would start (`nuka check --env`), and `nuka run`
  and `nuka do` refuse it with that code, for the worlds they start,
  before any command runs. `nuka run` starts one world
  per environment, in `.nukadoko/runs/<run_id>/worlds/<env>/`, before the
  BeforeAll hooks, and stops it after the scenarios; under `--concurrency`
  the parent process owns it. `nuka do` starts one for its execution. The
  world's URL is the base URL of `page`, `context`, `pageAs`, and
  `request`, and its `env` reaches the steps' process too. `program.log`
  holds what every command printed, redacted (for a world at a `url`,
  only what its `url` function, `setup`, and `prepare` printed), and
  `{token}` is redacted as
  `{{secret.WORLD_TOKEN}}`. A write the step's own process makes in the
  world's directory is in its `observed.files`; the program's own writes
  there are not, and its log is where its work shows. run.json gains `worlds` (`name`, `tree`,
  `url`, `commands`, `timings`, `log`, `error`), each step record gains
  `world_name`, and two run codes are new: `program-start-failed`, which
  fails the run and runs no scenario in that world, and `program-exited`,
  a warning for a program that exited during the pass. Both name the log
  by its path from the project root, and the run summary's first lines
  name a world that did not start and its log. The fields are
  additive, so no `schema_version` changes. A tree with no program file
  starts no world and behaves as before. Before this, a terminal or a CI
  step kept the program running, or a fixture started it per scenario.

- **Each step record holds the program's log lines its own requests
  caused.** Every request a step sends to the world's origin carries a
  W3C `traceparent` with the step's own trace id and a span id per
  request: through `fetch`, `node:http`, `node:https`, a Playwright
  request context, and a Chromium page's documents, fetches, XHRs, and
  EventSources. A Before, AfterStep, or After hook's requests carry a
  trace id of the hook's own, through the same clients, and are recorded
  in the scenario's directory; a BeforeAll or AfterAll hook's go without
  one, as do the `fetch`, `node:http`, and `node:https` requests of a
  fixture's setup or teardown. For a `localhost` world, a name below
  `localhost` at the same port counts as the world's origin. A request that sets its own
  `traceparent`, or whose request context's `extraHTTPHeaders` set one,
  keeps it; a `node:http` request is stamped as its headers are sent, so
  one the step sets after creating the request is the one kept. A
  request to another origin gets no header, and neither does
  a redirect to one: `fetch` is stamped on each hop as undici sends it,
  through the `undici:request:create` diagnostics channel, only on a hop
  to the world, and with the step's arguments untouched, so a `fetch`
  given a Request or a non-plain `init` is stamped too. The exception is
  a Playwright request context, which follows a redirect inside
  Playwright and sends the call's headers on. Every http.jsonl line
  that names the `traceparent` a request went out with, nukadoko's or
  the step's own, also names in `traceparent_sent_to` the origins that
  received it, so a redirected request's final URL is never taken for
  where the id went, and a step's `stamped` counts only the requests
  that went out with nukadoko's value. A page's requests are stamped
  through the DevTools Protocol,
  since `setExtraHTTPHeaders` sent the header to other origins and broke
  a CORS request with a preflight, and `context.route` turned the HTTP
  cache off; Firefox and WebKit pages, a popup's first requests, and a
  service worker's requests go unstamped. When nukadoko serves
  the program, a line of `program.log` belongs to the step whose trace
  id it carries, wherever and whenever it appears, so a server that logs
  the trace id with a span id of its own is read correctly and a line
  from an earlier step's request never lands in a later step.
  Redaction leaves a trace id of the world, and a `traceparent` value
  that holds one, as it is everywhere: nukadoko made it at random, and a
  short secret that happened to occur in one changed the id a line
  carried. A step's
  lines go to `program-log.txt` beside its record, and
  `observed.program_log` counts them (`{ trace_id, lines, file, stamped }`).
  A step that stamped a request waits for its lines up to 300 ms, until
  none carrying its own trace id has arrived for 30 ms after the step
  ended, so a log that other work keeps busy does not hold it longer.
  `ctx.evidence` refuses those two file names, and under `nuka do`
  `world`, the world's directory beside the record, with
  `ReservedEvidenceNameError`, so a step's attachment and the program's
  lines never replace each other.
  A line that arrives after the step's record was written goes to its
  `program-log-late.txt` when the world stops, run.json's step gains
  `program_log_late` (a `--records` line, written as its scenario
  finishes, does not), and the run summary names it on the step's line;
  `nuka do` names it in a `program-log-late` note. run.json's `worlds` entries
  gain `program_log: { stamped, lines, late, tagged }`, and the run
  summary says once per world, decided from the whole log, when the log
  carries no trace ids, how many lines arrived after their step ended
  (and, only when none came in time, that output buffered on a pipe looks
  like that, with `STDOUT.sync = true` for Ruby and `PYTHONUNBUFFERED=1`
  for Python), or when it was not read because the world runs at a `url`
  (there `observed.program_log` is `null`). The
  program has to write the id into its lines: docs/spec.md shows the
  Rails `config.log_tags` and logger lines and the Node one-liner, and
  the todo and HTTP API examples' servers tag their lines that way. On a
  Rails suite of 16 scenarios, 146 steps got their requests' lines,
  8,223 in all, and the run took 77.5 and 79.3 s against 73.6 and 74.4 s
  with nothing stamped and the log in its file. The fields are additive,
  so no `schema_version` changes.

- **Six check codes for claims.** `then-without-claims`: a Then bound
  to a typed step that runs. `claims-outside-then`: a claim step bound in
  Given or When position, or on a `*` line. `claim-compares-itself`: a
  claim whose two sides resolve to the same place, `view` and `at`
  counted and `each` items included, or a claim step whose `observe`
  receives a `from` value an expected `{ from }` reads, or the `from`
  value an actual reads when the expected value is `{ observe }`. A run that
  the check did not gate (`--no-check`, `nuka do --use`) breaks such
  a claim too, naming the key `observe` received.
  `claim-path-unknown`: a `from` path the producer's `returns` does not
  declare, or one that names an inherited member such as `constructor`.
  `claim-poll-unstated`: a claim step whose `observe` reaches `page`,
  `context`, or `pageAs` and does not state `poll`.
  `claim-expected-transformed`: a pattern fills a claim's expected key
  with a parameter type whose transformer rewrites the line's text; under
  `--no-check`, a claim that compares with such a key on the line is
  `unjudged`. All six are errors.

- **A claim step's record holds its claims.** `claims` lists each claim
  with its `actual` and `expected` values, `actual_from` and
  `expected_from` (`sentence:<key>`, `from:<step>@<line>.<key>`,
  `literal:<words>`, or `observe:<path>`, each naming its `view` and
  `at`), `expected_text` (the text the line stated), the compare, its
  `outcome` (`held`, `broken`, `unobserved`, or `unjudged`), a
  `reason` when it broke for something other than the comparison, and
  `measured`, the recorded channel that holds the raw actual value, or
  `null`. An `each` claim records its `where` and item claims, and
  for each item whether `where` selected it and why. `observation` and
  `attempts` say whether and how many times the step read its values.
  A claim step that polls also has `readings`: the attempt number, the
  time, whether every claim held, and each claim's actual value (and its
  expected value, when an expected value comes from `observe`), for
  every reading of a poll of up to 40 and, past that, for the first, the
  last, and up to 38 readings where a value changed, compared in full
  before a long value is cut, with
  `readings_left_out` saying how many it left out, so an `observe`
  that walks toward the expected value is visible. `measured` also finds a process's exit code
  and a response's status, as numbers, in the producing step's record or
  the claim step's own. run.json's step entries carry `claims`,
  `observation`, and `attempts`, and the run summary lists every claim
  under "Claims" with its outcome and `measured: <channel>` or
  `measured: none`, which is what a constant looks like. The fields are
  additive, so no `schema_version` changes.

- **run.json says what judged each scenario, and whether the check
  ran.** Each scenario entry has `claims`, its claims counted by
  outcome, and a scenario in which no claim on a Then line was judged
  (held, broken, or unjudged, read from the step records) has
  `judged_by`, `compat` or `nothing`; the run summary lists those under
  "Scenarios with no claim". run.json has `check`, `ran` or `skipped`, and a run
  under `--no-check` says so in the summary's condition lines.

- **Three error kinds: `claim_broken`, `unobserved`, and
  `claim_unjudged`.** A broken claim fails the step with `claim_broken`
  and the message `claim broken: <actual> (<actual_from>) <compare>
  <expected> (<expected_from>)`; an `observe` that throws is
  `unobserved`, and no claim is judged; a claim nukadoko failed to judge
  is `claim_unjudged`. A deadline that passes while `observe` runs or a
  poll reads is `timeout`, and each claim is `unjudged` with the reason,
  beside the readings read before it. Allure has ten categories, one per kind, and
  `nuka init --allure` writes ten rules.

- **Reports show each claim.** An Allure step gets one zero-width child
  step per claim, named by its claim line, passed, failed, or broken,
  with `actual`, `actual from`, `expected`, `expected from`, and
  `measured` (`none` when no channel holds the value) as parameters, and
  `expected measured` for an expected value from `from` or `observe`,
  one per declaration in an `each`. The messages stream attaches the
  claims, with a polled step's readings, as
  `claims.json` (`application/vnd.nukadoko.claims+json`), and a step
  that failed with `claim_broken` carries an `exception` of type
  `nukadoko.ClaimBroken`. `nuka steps` prints one `claim:` line per
  claim, and `nuka steps --json` and `nuka describe` include `claims`
  and `poll`.

- **The skill says how to drive an app through an e2e session.** A project
  already on e2e (`tester-army/e2e`) opens its sessions from nukadoko
  fixtures through `e2e/runner`'s `openHost`, with no dependency added to
  nukadoko. `references/fixtures.md` shows the two fixtures, keeps a
  Then's claims on what `screen` reads rather than `agent.assert`, folds e2e's
  multi-line error into the one line `nuka run` prints, and attaches the
  session's steps as evidence.

### Fixed

- **`repeated-scenario-prefix` no longer offers a Background for steps
  that already sit in one.** When every shared step of the opening comes
  from the feature's or a Rule's Background, the fix and the message say
  so, in place of "A Background can hold the shared steps".

- **`claim-path-unknown` and `from-structural-violation` say where the
  key is missing and what to name instead.** A path that misses at the
  top of the producer's result read "under ," with no place; it now
  reads "at the top of its result". A `from` key with a dot, such as
  `nested.list`, is one key, not a path, and both findings now say so.
  The fix for a `from` key that the producer's `returns` does not
  declare lists the keys it does declare, and for a dotted key it says
  to name the first part in `from` and read the rest in the claim's
  path, in place of a fix about a step that no step file registers.

- **`--fail-on` refuses a note code with targets.** A check with
  targets computes no notes, so `nuka check features --fail-on
  pattern-unbound` accepted a gate that could never fire and exited 0.
  It is refused now with `fail-on-note-with-targets` (exit 2), and its
  `do:` line is the whole-project check with the same `--fail-on`.

- **A feature path after `--fail-on` is a target.** `--fail-on` took
  every word after it, so `nuka check --fail-on pattern-unbound
  features/a.feature` refused the path as an unknown code. Each
  `--fail-on` takes one value now, a code or a comma-separated list, and
  still repeats.

- **A `{condition.<name>}` refusal in the default world names an
  environment that declares it.** Its fix told the user to declare the
  condition under conditions of world default, which the program file
  refuses at the top level. The fix now names the environments that
  declare the condition, and `nuka do` adds a `do:` line that runs the
  same call with `--env` and the first of them.

- **A finding that quotes a worker's output is redacted in run.json.**
  A line a `--concurrency` worker or a tree of `--base` wrote on its
  stdout that was not an envelope, such as what a child process with
  inherited stdio printed, became a `worker-output-unreadable` warning
  that stderr showed redacted and run.json and the summary held as it
  was. Each finding of `nuka run` is now redacted with the secrets
  stderr is redacted with before it is stored.

- **A step that calls `process.exit` no longer ends the run.** A
  `process.exit(0)` in a step, hook, or fixture ended `nuka run` with
  exit code 0 after an earlier scenario had failed, with no run.json and
  no finding, and ended `nuka do` with exit code 0 and no record. In
  `nuka run` and `nuka do`, `process.exit` now throws an error that
  names the call and its code, so the step fails and the run ends with
  its own verdict. A call from a timer or a promise that nothing awaited
  fails the next step or hook to finish. `--concurrency` already failed
  such a run with `run-incomplete`.

- **A world's progress lines name `{dir}` from the project root.** The
  line a world of `nuka run` or `nuka do` prints as a phase starts held
  the command as filled, so a `{dir}` or `{root}` in it was an absolute
  path. The trees of `--base` already printed it relative to the
  project; head's world and `nuka do`'s world do too now.

- **What a step prints reaches stderr with its secrets redacted.** A
  step, hook, or fixture that printed a loaded secret through
  `console.log`, `console.error`, or `process.stdout.write` put the value
  on stderr as it was, in `nuka run`, its workers under `--concurrency`,
  and `nuka do`, while every record held `{{secret.NAME}}`. Each write to
  the process stdout and stderr now passes through the same redaction
  once the env files are read.

- **A step that timed out no longer hangs `--concurrency`.** A step
  whose request never got an answer failed with its timeout, and its
  worker then waited on the open socket forever, so the parent never
  printed the summary. A worker now ends once its scenarios and its
  AfterAll hooks are done, after its last envelope reaches the parent.

- **The `do:` line of `check-errors` runs as printed.** A `nuka run`
  given `:line` targets that `nuka check` stopped printed `nuka check`
  with the same targets, and `nuka check` refuses a `:line`
  (`line-not-supported`). The line now names each targeted file once,
  without its line, and keeps the `--env` flags.

- **A run that selects no scenario fails.** A target that holds no
  scenario, or an `--env` that leaves out every scenario the targets
  hold, ran nothing and exited 0, which read as criteria that hold. It
  exits 1 now with a `nothing-selected` finding that says what selected
  nothing, and still writes no run directory. When `--env` left every
  scenario out, the fix says which environments a run without `--env`
  selects (`defaultEnvironments` included), and the `do:` line is that
  run when they meet every scenario, a run with `--env` naming one
  environment that meets them otherwise, and absent when none does.

- **A record keeps a JSON object's own `__proto__` key.** Redaction
  rebuilt each object by assignment, and assigning `__proto__` sets the
  prototype instead of adding a key, so a response body or a returned
  value that held that key lost it from the step record, run.json, and
  the summary. A claim then showed `{}` not-equal `{}` as held. The key
  now stays a key.

- **A limit no timer can keep is refused where it is written.** A
  Node.js timer keeps a delay of at most 2,147,483,647 ms; a longer one
  printed a `TimeoutOverflowWarning` and fired after 1 ms, so the step,
  the fixture, or the poll failed at once for a limit it never waited
  for. `stepTimeout`, `fixtureTimeout`, and a fixture's
  `options.timeout` past it are `config-invalid`, a `poll` call's
  `timeout` or `interval` throws `InvalidPollOptionsError`, a
  `runCommand` `timeout` throws a `RangeError` before the program
  starts, and a compat step's or hook's `{ timeout }` and
  `setDefaultTimeout` throw while the glue registers them (`-1` still
  means no limit). `defineStep({ timeout })` already refused it.

- **Every path a refusal prints is from the project root.** The
  refusals of the config and the program file (`Invalid config at`,
  `Could not import config at`, `Invalid program at`, and the default
  export ones), `features-dir-missing`, `additional-feature-dir-missing`,
  `no-step-files-found`, `no-feature-files`, and `nuka scaffold
  --command`'s entry point refusal printed an absolute path; they name
  the path from the project root now, as every other path nukadoko
  prints does. `ConfigError.configPath` still holds the absolute path.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `http-api`
example, Claude Sonnet, without `http-api.md` in the installed skill.
`nuka check` and `nuka run` passed (7 criteria over two environments, 13
scenario runs and 2 control runs: 6 held, 1 proven).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Each Then claims a status code, a name, an id, a list item, or a count. The 404 Then claims that an error text is present, because the ticket gives no text. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The ticket gives no data, so the agent chose the names, the unknown id, and the bad bodies, and listed each under `Feature:` as an assumption. |
| S4 | met | The sentences name the route, the body, the status, and the answer, never a handler or the store. |
| S5 | met | Names, the unknown id, and the bodies are in the sentence or the docstring. |
| S6 | not met | The 404, 400, and 422 paths are their own scenarios, but none claims the exact refusal: the ticket gives no error text, and the agent listed that as a question instead of stopping before those scenarios. |
| S7 | not applicable | The feature has no Scenario Outline. |
| S8 | met | Each scenario that reads an item creates it with a Given, and the count scenario claims growth from a reading it took itself, since the server serves every scenario. |
| S9 | met | One When per scenario, and the status and the body are claimed on separate Then lines. |
| S10 | met | The Givens create items, and the request under test is always the When. |
| S11 | met | A Given that cannot create its item names the status and the first 200 characters of the answer. |
| S12 | met | The ticket's sentences sit under `Feature:` word for word, one per line, and every scenario traces to one of them. The count criterion is proven by its control: with `ITEM_COUNT` off the status Then fails. |

The agent wrote its HTTP steps with the `baseURL` fixture and `fetch`,
because `nuka scaffold --request` and the `request` fixture need
Playwright, which the project did not have. A step that declares
`returns` and no `args` failed to load with "defineStep args must be a
zod schema", which did not name the missing key.

## 0.21.0 — 2026-10-23

### Changed

- **The two skills are renamed.** `acceptance` is now `nukadoko`, and
  `verification` is now `nukadoko-verification`, in `skills/` and in
  each `SKILL.md`'s `name`. A bare "acceptance" or "verification" in a
  host's skill list did not say which tool it came from, and the second
  one collided with a project's own verification skill, which it is meant
  to sit beside.

### Removed

- **The migration skill is removed.** A suite moves across once, so a
  skill loaded on every session was the wrong place for it. Its rules and
  the facts it carried that the guide lacked (the two-stage rule, what not
  to do, env files, CommonJS, report formats, the feature walk, `poll`,
  and the typed-step DSL door) are now in docs/migration.md, under
  "Working rules" and "Coming from a typed-step DSL". Point an agent there
  instead.

### Added

- **A step record keeps what each `runCommand` process printed.** Each
  entry of `observed.processes` names `stdout` and `stderr` files in the
  record's directory (`process-<n>.stdout.txt`, `process-<n>.stderr.txt`)
  when the process wrote to that stream. They hold the whole stream,
  redacted like http.jsonl, with the step's own `redact` values replaced
  too. A person reviewing a step needs what the program printed, and the
  step's result keeps only what the step chose to return. The run.json
  entry stays small because the output is a file, not a field.
  `ctx.evidence` now refuses those two names with
  `ReservedEvidenceNameError` (see docs/upgrading.md).

- **The acceptance skill walks a person through a run, one step at a time.**
  A new reference, `references/reviewing.md`, has the agent run the
  scenario once and then show each step record in order: the sentence,
  what was measured (arguments, result, requests, processes and the files
  they changed, values taken from an earlier step), whether that matches
  the sentence, and the file to open to confirm it. It waits for the
  person before the next step. Raw step output is rarely enough for a
  person to judge; the agent reads it for them and says where it read it.

### Fixed

- **A backslash in a run summary stays a backslash.** Plain text such as
  a scenario name used to lose a `\` that sat immediately before a `|`,
  or before the `&` of an escaped `<`. The summary now writes that
  backslash so the rendered name is the name that ran. Text inside a
  code span was already left as written.

- **`nuka scaffold` refuses a capture named with a reserved word.** A
  pattern such as `{if:string}` was a legal capture name, and the file
  it wrote destructures that name (`{ if }`), which does not parse. The
  command now refuses and writes nothing.

- **A secret in a `URLSearchParams` query is redacted.** That serializer
  writes a space as `+` and percent-encodes `!`, `'`, `(`, `)`, and `~`.
  `encodeURIComponent` leaves those characters as themselves and writes a
  space as `%20`, so a password or a token logged from `URLSearchParams`
  stayed in the step record and in http.jsonl. That spelling is now the
  same `{{secret.NAME}}` token. A URL href that keeps `%20` and only
  rewrites `'` is unchanged.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `http-api`
example, Claude Sonnet, without `http-api.md` in the installed skill.
`nuka check` and `nuka run` passed (7 scenarios, 21 steps).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Each Then claims a status code, a name, a list of names in a docstring, or the item the scenario created. "the answer carries an error" claims only a non-empty `error` field, because the ticket gives no error text. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The ticket gives no data, so the agent chose the names, the unknown id, and the bad bodies, listed them under `Feature:` as assumptions, and asserted no literal id. |
| S4 | met | The sentences name the route, the body, the status, and the answer, never a handler or the store. |
| S5 | met | Names, the id, and the bodies are in the sentence, the docstring, or the Examples table. |
| S6 | not met | The 404, 400, and 422 paths are their own scenarios, but none claims the exact refusal: the ticket gives no error text, and the agent listed that as a question instead of stopping before those scenarios. |
| S7 | met | The Outline's name carries `<body>` and `<status>`. |
| S8 | met | A fixture starts the server per scenario, and each scenario that reads an item creates it with a Given. |
| S9 | met | One When per scenario, and status and body are claimed on separate Then lines. |
| S10 | met | The Givens create items, and the request under test is always the When. |
| S11 | met | Each assertion message names the expected and the actual value. |
| S12 | met | The ticket is copied verbatim under `Feature:`. The empty-list scenario reads "every item created so far" as covering none; the agent flagged it as its own reading for the person to keep or delete. |

The agent ran `nuka init --server` first and could not use what it
generated: the program exports `startServer()` and does not listen on its
own, and the generated `request` fixture needs Playwright, which this
project does not have. It wrote a per-scenario fixture around
`startServer()` and used Node's `fetch` instead.

## 0.20.0 — 2026-10-21

### Added

- **run.json names the instance each environment judged, and its own
  directory.** Each `environments` entry gets `base_url`, the `baseURL`
  that environment resolved to (`null` without one), redacted like
  `target_version`, and the summary's environment line names it. A run
  against the wrong instance used to look the same as a correct one. A
  new top-level `run_dir` is the run directory relative to the project
  root, so a script passes `nuka report "$(jq -r .run_dir)"` without
  knowing the state directory's layout. Both fields are absent in a
  run.json an earlier release wrote, and `nuka report` still reads one.

- **`runCommand` takes `redact: { NAME: value }` for a secret the step
  holds.** The executor redacts only values it loaded from env files, so
  a token a step signed or read from a response and then passed as an
  argument reached `observed.processes`, the run summary, and every
  report in plaintext. Each named value is now written as
  `{{secret.NAME}}` in the recorded `command`, with the same rules as a
  loaded secret; the program still receives the real value.

- **A read-only CLI step is checked against the files it changed.**
  Declared vs observed compared `mutates: false` with HTTP writes only, so
  a step that ran a writing program through `runCommand` was never
  compared. Each `observed.processes` entry recorded inside a step now has
  `files`: the paths added, changed, and removed under its working
  directory between a walk before the spawn and one after the close (size,
  times, and inode, never content). `node_modules`, `.git`, and the state
  directory are not walked and are named in `skipped`; past 20000
  entries the entry reads `{ "unmeasured": "<why>" }`. The run summary
  lists such a step with up to three changed paths, and counts a
  read-only step as compared when either channel was measured.

- **`runCommand` returns the files it measured.** The result carries
  `files`, the same added, changed, and removed paths the step record
  gets, so a step whose claim is "the command writes nothing" returns the
  measurement instead of hashing the directory itself. It is present
  inside a step; outside one, `files: true` measures it too, for a
  control CLI that drives the same program. `ProcessFiles` is exported.

### Fixed

- **A fixture written in `defineConfig` gets its parameter types.** The
  config type gave a fixture no type, so under `strict` both shapes,
  `name: async ({}, use) => ...` and the `[fn, { scope: "process" }]`
  tuple, failed `tsc` with "Parameter 'use' implicitly has an 'any'
  type", the spec's own example included. `deps` is now `FixtureDeps` and
  `use` is `UseFn` in both.

- **`runServer` starts and stops a program on Windows.** It spawned the
  command as given, so `runServer("npm", ["start"])` was not found
  there, and `stop()` ended only the process it started, so a server that
  `npm` or a `.cmd` file started kept its port and the next scenario was
  refused. It now finds and starts the program the way `runCommand` does,
  and `stop()` on Windows ends the whole process tree with
  `taskkill /t /f`.

- **`nuka run --probe` measures a Then whose expected value is a table or a
  docstring.** A read-only Then probed only its captures, so a Then whose
  whole claim was a docstring (`the output is`) or a table got no probe
  entry and no note, and a reader could not tell it was never measured.
  Such a Then now runs once more with its docstring suffixed with
  `-probe`, or with the last cell of its table's last row suffixed (the
  first row is often a header). The probe's `key` is the docstring's args
  key, or `<key>[<row>][<column>]` for the table cell.

- **A failed step whose error starts with a colon-ended line names the
  cause.** A step that reports a program as `init exited 1:` followed by
  its stderr showed only `init exited 1:` on the progress line and in the
  run summary, and nothing said the reason was on the next line. A first
  line that ends in a colon is now joined to the next visible line, once,
  with Node's throw header skipped there as before.

- **A producer that refused on stdout is named by what it printed.** The
  `used` line of a failed step read `(no stderr)` when the program it ran
  exited nonzero with an empty stderr, as a program run with `--json`
  does, so the cause was only in the step record. The line now reads
  `stdout: ` and stdout's first visible line, a JSON stdout compacted
  onto one line and cut at 200 characters. With nothing visible on either
  stream it reads `(no output)` instead of `(no stderr)`.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `cli`
example, Claude Sonnet, without `cli.md` in the installed skill.
`nuka check` and `nuka run` passed (4 scenarios, 16 steps).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Every Then claims a value: an exact exit code, the exact stdout in a docstring, the exact stderr line, or the exact JSON object. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The feature was written before the first `nuka run`. The ticket gives no data, so the agent chose the input lines and wrote the totals from them; it listed the success exit code 0 under `Feature:` as an assumption. |
| S4 | met | The sentences name the file, the arguments, the exit code, and the output a user reads. |
| S5 | met | File names, arguments, and the expected output are in the sentence or the docstring. |
| S6 | met | The unreadable file and the bad line are their own scenarios, each claiming the exit code and the exact refusal text. |
| S7 | not applicable | The feature has no Scenario Outline. |
| S8 | met | Each scenario writes its own file into a new `scratch` directory. |
| S9 | met | One When per scenario, and the exit code and the output are claimed on separate Then lines. |
| S10 | met | The Givens only write files, and running `tally` is always the When. |
| S11 | met | Each assertion message names the expected and the actual value. |
| S12 | met | The ticket is copied verbatim under `Feature:`, and each scenario proves one of its sentences. |

The agent asked, in its report, the questions the ticket leaves open (the
order "sorted by name" means, other malformed lines, a missing argument)
instead of writing scenarios for them. Its When step runs `tally` through
`runCommand` and declares `mutates: false`, so this release's file
channel compares that declaration with what the run changed on disk.

## 0.19.0 — 2026-10-21

### Added

- **A third bundled skill, `verification`, puts scenarios under a
  project's verification skill.** A verification skill (a control CLI
  that drives one long-lived instance of the app, plus a feature map of
  what the app does) lets an agent check its own work, but its proof is a
  transcript and a screenshot judged by the agent that made the change.
  The new skill keeps the control CLI and the map, and adds nukadoko as
  the proof layer under them: each sub-feature of the map links the
  scenario that proves it (`<file>:<line>`) or says `no scenario`; the CLI
  and the steps call one library, and when the instance's handle is a
  value (a directory, a URL) `nuka do --args` and `--use` run single steps
  against the state the CLI built; expected values come from promises the
  project made, never from program output; a report is reproduced red on
  the base branch before the fix; and evidence leaves the run directory
  through `nuka report --out` before retention or cleanup removes it.
  It was written from three trial runs: a web app, a command-line tool,
  and the reproduction of a past bug. `nuka skill path` and
  `gh skill install meganemura/nukadoko --all` now include it.

### Fixed

- **`runCommand("npm", ...)` starts npm on Windows.** Node looks up only
  `.com` and `.exe` files and refuses to start a `.cmd` or `.bat`
  file without a shell, so a step that ran `npm`, `npx`, or a
  `node_modules/.bin` shim by name failed there with `ENOENT` or
  `EINVAL`. On Windows, `runCommand` now looks a bare name up through
  `PATH` and `PATHEXT`, and runs a `.cmd` or `.bat` file through
  `cmd.exe /d /s /c` with each argument quoted and escaped so it arrives
  unchanged. A timeout ends the whole process tree there. The step
  record's `command` keeps the name the step wrote. Other platforms are
  unchanged. A CI job runs the escaping against a real `cmd.exe`.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `http-api`
example, Claude Sonnet, without `http-api.md` in the installed skill.
`nuka check` and `nuka run` passed (8 scenarios).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | not met | Two Thens claim presence, not a value: `the response carries an error` and `the response item has an id`. The ticket gives no error text and no id, and the agent listed that as an assumption instead of asking. |
| S2 | met | Every scenario ends with its Then lines after its When. |
| S3 | met | The feature was written before the first `nuka run`, and no expected value was copied from a run. |
| S4 | met | The sentences name the route, the status, and the item a user reads back. |
| S5 | met | Names, the unknown id 999, and the bodies are in the sentence, the docstring, or the Examples table. |
| S6 | not met | The bad-body rows claim the status and that an error is present, not the exact refusal text. |
| S7 | met | The Outline name includes `<body>` and `<status>`, so each row runs under its own name. |
| S8 | met | The fixture starts a new server for each scenario, and each scenario creates the items it reads. |
| S9 | met | One When per scenario, and the status and the body are claimed on separate Then lines. |
| S10 | met | The Givens only create items, and the request under test is always the When. |
| S11 | met | Each assertion message names the expected and the actual value. |
| S12 | met | The ticket is copied verbatim under `Feature:`, and each scenario proves one of its sentences. |

Playwright was not installed in the scratch project, so the agent wrote a
fixture that starts the server and sends requests with `fetch` instead of
the `request` fixture. The two rules not met share one cause: where the
ticket gives no value, S3 says to write the question and stop, and the
agent wrote an assumption and a weaker claim instead.

## 0.18.0 — 2026-10-19

### Breaking

- **Five surfaces are removed: `--quiet`, Markdown oaths, sessions,
  `nuka experimental explore` with its model API, and `nukadoko/mcp`.**
  Each was a second way to do something the rest of nukadoko already
  does, and each is refused by name with what to do instead, never
  ignored. A removed command is refused with `removed-command`, a removed
  flag with the new `removed-flag`, and a Markdown target with the new
  `markdown-target`; each carries a `fix` that names the replacement and
  no `do`, since no one command is the next step for every caller.
  - `nuka run --quiet` is refused with `removed-flag`; `--json` already
    prints one document on stdout and nothing on stderr.
  - The `oaths` config key is refused with the new `config-key-removed`
    refusal code, and a `.md` target of `nuka check` or `nuka run` is
    refused with `markdown-target`. The Markdown parser and the
    `feature-parse-error` wording for an oath are gone.
  - `nuka session list` and `nuka session clear` are refused with
    `removed-command`, and `nuka do --session` with `removed-flag`; the
    fix names the configured state directory's `cache/`. Each `nuka do` call starts clean, and
    nothing is written under `.nukadoko/cache/`. `browserContext` and
    `requestContext` now pass `storageState` through to Playwright
    instead of refusing it, so a login state file is named in the config.
    The step record's `schema_version` is 3: its `session` field is gone.
    `nuka clean` has no cache category; it lists and removes the
    `cache/` and `records/` directories an earlier release left (the
    former holds browser storage state, cookies included) under `legacy`
    in its `--json` plan, beside `records` and `export`. The `invalid-session-name`,
    `session-clear-failed`, `session-file-malformed`, `session-locked`,
    `session-not-found`, and `invalid-environment-name` refusal codes are
    gone.
  - `nuka experimental explore` and `nuka explore` are refused with
    `removed-command`. `experimental_defineModel`,
    `experimental_defineRelation`, `experimental_modelCommand`, and
    `experimental_relationEntry` are no longer exported, and the
    `explore-*` check and run codes and `explore-target-unknown` are gone.
  - The `nukadoko/mcp` export and the optional peer dependency on
    `@modelcontextprotocol/client` are removed.
  docs/spec.md drops "MCP servers", "Markdown oaths", and "Models and
  relations", and "Sessions, environments, secrets" is now "Environments
  and secrets". docs/upgrading.md says what a project changes.

- **`nuka report` renders a finished run; `nuka run` writes no Allure
  results or messages stream.** Writing reports during the run tied each
  format to a config key set before the run, made every worker of a
  concurrent run write its own share, and left nothing to render a run
  again from. A run directory now holds everything a report needs, so a
  run directory copied off a CI machine renders the same as one in place.
  Such a directory is untrusted input: every path a record names is
  resolved, symlinks included, and read only while it stays inside the
  run directory, for a run of this project's own too; a path that leaves
  is a `report-incomplete` finding and is never read. The files the
  report opens itself (run.json, `sources.json`, each `record.json`, and
  the `exports` manifest) are held to the same rule by their real path,
  so a symlink among them is refused rather than followed. The messages
  stream reports a scenario screenshot or a hook trace that leaves the
  run directory too, though it has no envelope for either, so a forged
  run directory reads as incomplete in every format. A run.json
  whose `run_id` is not the one path segment `nuka run` generates is
  refused with `run-invalid`.
  - `nuka report [<run dir>] --format markdown|allure|messages [--out
    <path>] [--json]` renders one run: the newest one when no run
    directory is given. `markdown` is the run summary, on stdout or to
    `--out`. `allure` writes Allure results to
    `.nukadoko/export/allure-results/` or the directory `--out` names, with
    the same `fullName`, `historyId`, and `testCaseId` the run-time writer
    gave, environment included, so an Allure history carries on. `messages`
    writes a cucumber-messages stream on stdout or to `--out`. `--json`
    prints the envelope with `run_id`, `format`, and `written`, and needs
    `--out` for `markdown` and `messages`.
  - A file `nuka report` writes under the state directory is noted in the
    run's exports manifest, so retention removes it with the run, and
    rendering the same run into the same place again replaces it and its
    manifest lines. Each Allure result, container, and attachment is named
    from the run id, the scenario record, and the environment, not at
    random, so a second render of the same run overwrites the first
    wherever it goes, an `--out` directory outside the state directory and
    a copied run included.
  - Each run writes `sources.json` (`schema_version` 1) beside `run.json`:
    the text of every feature file it parsed and the project name. A run
    directory without it, such as one from an earlier release, is refused
    with the new `run-sources-missing` refusal code; a directory with no
    `run.json`, or no run at all, with the new `run-not-found`. A copied
    run directory is untrusted input: a `run.json` of another schema
    version, or one with a field any of the three formats reads missing,
    null, or of another type, is refused with the new `run-invalid`,
    naming the field, and a `sources.json` that does not
    parse or has another version with the new `run-sources-invalid`.
  - The `allure` and `messages` config keys are refused with
    `config-key-removed`, and `nuka run --summary <path>` is refused with
    `removed-flag`. `nuka run` still writes `summary.md` into the run
    directory and appends it to `$GITHUB_STEP_SUMMARY`.
  - In a messages stream of a run over more than one environment, each
    pickle gets one copy per environment, with fresh ids and the
    environment in parentheses after its name, since cucumber-messages has
    no field for the environment. Each `--repeat` execution is a test
    case of its own, `attempt` 0 and never to be retried, since every
    execution counts; a retry shape would let a reader keep only the
    last. `meta` names the nukadoko version that ran
    the scenarios, and both run timestamps are the run's.
  - Allure results no longer carry the `host` and `thread` labels, which
    named the machine that rendered rather than the one that ran.
  - The live Allure progress snapshots (`*-progress-result.json`) and the
    ten-second heartbeat that fed them are gone; the progress output on
    stderr is the live view of a run.
  - Under `.nukadoko/export/`, `nuka clean` removes only what nukadoko
    wrote: the files a run's exports manifest names, and the contents of
    `allure-results/`. Every other entry stays, such as an Allure history
    file or an `allure generate` report. It no longer reads paths from the
    config, so
    the `export-path-outside-project` refusal code is gone. The
    `emitter-failed` run code is gone. A render that left out part of the
    run (a scenario, a step record, or an attachment it could not read,
    map, or write) writes the rest, reports the new `report-incomplete`
    with severity `failed`, and exits 1, so a script that publishes the
    report does not take it for the whole run. One missing attachment
    costs that attachment only. A step whose step record is gone is
    `broken` in Allure, and so is its passed scenario, and `UNKNOWN` in
    the messages stream; it is never shown passed. The count beside the
    Allure directory is the results written. Every format goes through
    one tail that writes, notes the exports manifest, and sets the exit
    code, so a Markdown file written under the state directory is noted
    in the manifest too. A run that could not write `sources.json` fails
    with `run-sources-not-written`, written first so the finding is in
    the summary, in `run.json`, and in the `--json` document.
  - `run.json`'s `target_version` is redacted like the rest of the run.

- **One directory per run: `.nukadoko/runs/<run_id>/` holds everything a
  `nuka run` measured.** A run's files were spread over
  `records/steps/`, `records/scenarios/`, and `records/runs/<run_id>/`,
  joined only by the ids inside them, so a CI job could not upload one
  run, a downloaded `run.json` named paths that did not exist beside it,
  and retention had to read every record to learn which run owned it.
  Each `nuka run` now writes `run.json`, `summary.md`, `exports`,
  `steps/<step_record_id>/` for each step record, and
  `scenarios/<scenario_record_id>/` for a scenario that wrote evidence of
  its own, all inside `.nukadoko/runs/<run_id>/`. A `nuka do` step record
  goes to `.nukadoko/do/<step_record_id>/`, outside every run. The
  `records/` directory is no longer written. Every path inside `run.json`
  (a step's `record`, a `used` entry's `record`, a scenario's
  `evidence.dir`) is relative to the run directory, so it reads `steps/<id>`
  rather than `.nukadoko/records/steps/<id>`, and the summary's `record`
  cell follows it. A step record's own `evidence.dir` stays relative to
  the project root. The stderr location rows name the new paths: the
  failed step's `record` line and the `steps` row point into the run
  directory. Retention removes whole run directories with one rule: the
  newest `retention.runs` runs that ended are kept and every older run
  directory is removed with its export files and messages stream; a run
  directory with no `run.json` (in flight or killed) and a `do/` record
  leave once older than `retention.adHocDays`. Its stderr line now reads
  `N unfinished runs and nuka do records older than D days
  (retention.adHocDays)`. `nuka clean` lists and removes `runs/<run_id>`
  and `do/<id>` entries. `nuka do --use <id>` looks in `do/` first and then
  in each run's `steps/`. `nuka tend` reads step records from both places.
  Sessions, the cache, and the export output do not move. docs/ci.md gains
  a step that uploads `.nukadoko/runs/` with `actions/upload-artifact`
  pinned to a commit. See docs/upgrading.md.
- **`run.json` holds the whole run, and the run summary is rendered from
  it.** An agent or an auditor that read `run.json` still had to open each
  scenario record, then each step record, to learn which step failed, on
  which line, and why. `run.json` is now the `nuka run --json` envelope
  itself, byte for byte what `--json` prints, with `commit` (`sha`,
  `dirty`), `environment`, `target_version`, `selection`, `counts`, every
  scenario with its steps (each with `line`, `text`, the `step` it matched,
  `status`, `step_record_id`, `record`, `mutates`, `observed`, or
  `record_unreadable` with a `step-record-unreadable` warning for a step
  record that could not be read back, and for a
  failure `error` with `kind` and `message` and the `used` results it
  read, each bounded to 4096 bytes of JSON with `truncated` and
  `result_bytes` when it was cut), a failed scenario's `do`, and every finding the run raised,
  warnings included. `selection` is `partial` when a `:line` target left
  out a scenario of its file; it replaces the "Partial run" paragraph on
  stderr, which is gone. The scenario record files under
  `records/scenarios/<id>/record.json` are no longer written: a scenario's
  entry in `run.json` is its record, and `--records` streams those entries.
  `records/scenarios/<id>/` now holds only a scenario's own evidence (its
  final screenshot, a hook's trace or attachment) and is removed when it
  stays empty. The `rerun`, `record`, and `summary` fields are gone (a
  failed scenario's `do` replaces `rerun`), `run.json`'s `schema_version`
  is the envelope's 2, and the `scenario_record` and `run_result` schema
  versions are retired. `summary.md` is rendered by one pure function from
  the `run.json` document, so it cannot say what `run.json` does not, and
  it can be rendered again from a `run.json` copied off a CI machine; it
  gains a `- selection:` condition line and a "Findings" section for the
  warnings a run raised. A `run.json` that cannot be written fails the
  run with a `run-result-not-written` finding, which the summary and the
  `--json` document carry (run.json is written before the summary is
  rendered, so such a run never reads as passed in `$GITHUB_STEP_SUMMARY`),
  a summary that cannot be written is a `summary-not-written` warning in
  the `--json` document and in `run.json` too, and the `run` location line names only a file that was written. Retention and `nuka tend` read runs from `run.json` alone. Step records, the Allure results, and the messages
  stream do not change. See docs/upgrading.md.
- **One grammar for every finding, refusal, and failed scenario, and one
  `--json` envelope for every command.** A finding is one line,
  `<severity>\t<code>\t<where>\t<message>`, then at most one `  fix:`
  line and at most one `  do:` line. `do:` is always a command a shell
  runs as written; an edit, or a next step with a value nukadoko cannot
  fill, is a `fix:`. The severity is `error` or `warning` (check), `note`
  (tend), `refused` (a command that stopped before it had anything to
  report), or `failed` (a failed scenario, an explore failure, a BeforeAll
  or AfterAll hook). Every refusal now has a code (`invalid-arguments`,
  `target-not-found`, `config-invalid`, `check-errors`, and so on, or the
  check code of the same cause, such as `feature-parse-error`), and `nuka
  check --codes` lists the check, run, and refusal codes in the same
  grammar, each with its severity and its general `fix`; `nuka tend
  --codes` lists the tend codes. Every command's `--json` prints one
  document, `{ schema_version: 2, nukadoko, command, verdict, findings,
  ... }`, with `verdict` `passed`, `failed`, or `refused` for exit 0, 1,
  and 2, and the command's own fields beside `findings` (`steps`, the
  `describe` contract, `run.json`'s fields, `summary` and `fail_on_hits`
  for tend, the clean plan, `sessions`, `codes`). It replaces `{ errors,
  warnings }`, `{ errors, notes, summary }`, `{ steps, import_failures }`,
  and the refusal's `{ error, do }`. A failed scenario is a
  `scenario-failed` finding with `do: nuka run <feature>:<line>`, and the
  separate `failed` and `rerun` lines are gone. Warnings (a run.json or a
  summary that was not written, a failed fixture teardown, an emitter
  failure, the no-config notice as `config-missing`, and the others) are
  findings with codes too; under `--json` they are in `findings`, and
  stderr is empty. The codes registries' `do` became `fix`, and a
  `--codes` entry's `description` is its `message`. The message
  no longer repeats the command (`undefined-step`, `playwright-missing`,
  the `:line` refusal). Each undefined line keeps its own finding, also a
  second line with the same text, and `no-step-files-found` is left out
  while every checked line is already an `undefined-step` finding.
  `nuka experimental explore --json` drops its own `verdict` field (the
  envelope's says it), and its failure line is an `explore-failed` or
  `explore-error` finding. `nuka do` still prints its step record, which
  is a record and not a report. Breaking for a reader of any `--json`
  output, a parser of the text lines, and a script that read `do:` as
  prose: see docs/upgrading.md.
- **`nuka run` writes scenario records to stdout only under `--records`.**
  A stdout that was not a terminal got one JSON line of about 1 KB per
  scenario by default. An agent's shell is no terminal and reads stdout
  together with stderr, so those lines sat between the progress lines and
  were the larger part of what the agent read, while the same records were
  already on disk. stdout now stays empty without a flag, on a terminal or
  not. `--records` writes the records there, one per line, at any
  concurrency; `--json` still prints `run.json` instead. The records under
  `.nukadoko/records/`, the run summary, the stderr lines, and `nuka do`'s
  stdout do not change. Breaking for a pipeline that parsed the default
  stdout: see docs/upgrading.md.
- **`evidence.attach` and `evidence.path` refuse `trace.<name>.zip` and `final.<name>.png`.**
  Those are the files a `pageAs(name)` context writes beside the step's
  own, so an attachment with that name would replace one. The names are
  reserved for every valid context name, opened or not, because whether a
  later step opens one is not known when a step attaches. Breaking for a
  step that attached a file under such a name: see docs/upgrading.md.
- **`nuka tend` reports every code, and `--all` is removed.**
  `schema-field-undescribed` was the one code a plain run left out. Every
  tend finding is a note that leaves the exit code alone, so holding one
  back saved only output, and a gate that parsed plain `nuka tend --json`
  passed without ever seeing that code. `nuka tend --all` now exits 2
  with "nuka tend --all is removed: a plain nuka tend reports every
  code."; `--fail-on <code>` stays the way to gate. `nuka tend --codes`
  drops its default/--all column, and `nuka tend --codes --json` drops
  `reportedByDefault` from each entry, so its `schema_version` is 2. The
  `declared:` line no longer adds "(nuka tend --all names each one)".
  See docs/upgrading.md.
- **A step record's `observed` says `null` for a channel the step never
  reached.** A step that called `fetch` recorded
  `{"http_reads": 0, "http_writes": 0}`, which reads as a measurement of
  requests nukadoko never saw. Now `http_reads` and `http_writes` are
  numbers, `0` included, only when the step called `ctx.request()`,
  `ctx.page()`, or `pageAs()` (directly, or through a `request`, `page`,
  or `context` fixture or a project fixture built on one) or a request was
  recorded during it; otherwise both are `null`. `observed.processes` is
  always present: the `runCommand` list, or `null` when the step never
  called `runCommand` (the key used to be left out). The step record's
  `schema_version` is 2. The run summary's "Declared vs observed" section
  adds one line counting the steps that declared `mutates: false` and
  reached no HTTP channel, so they were not compared, and the Allure step
  parameters show `not observed` for those counts. See docs/upgrading.md.
- **`--json` prints one document, and stderr stops narrating around it.**
  An agent's shell reads stdout and stderr as one stream, so a run.json
  wrapped in progress lines was not separated from them. Under `--json`,
  `nuka run` writes no step or scenario progress, no location lines, no
  count line, no `failed` or `rerun` lines, no `Partial run` paragraph,
  and no retention line, at any concurrency. `nuka steps --json` no longer
  repeats `import_failures` on stderr, `nuka describe` (always JSON) no
  longer repeats them either except beside an "Unknown step" refusal, and
  `nuka experimental explore --json` no longer prints its verdict line. A
  warning that something went wrong (a file not written, a hook or a
  fixture teardown that failed, no config here, the `nuka check` errors
  before a run refusal) still goes to stderr. A refusal under `--json` is
  pretty-printed with two spaces, like every report, instead of one line.
  `nuka steps` text wraps at 80 columns instead of the terminal's width,
  so no output depends on whether a stream is a terminal. `--quiet` keeps
  working, and `--json` implies it. See docs/upgrading.md.

- **`nuka run --env` repeats: one run over several environments, with one
  verdict per scenario and environment.** A suite that had to pass with a
  feature flag on and off, or against two targets, ran `nuka run` once per
  environment, so the evidence was spread over that many run ids and no
  summary set one environment beside the other. `nuka run --env a --env b`
  is one run with one `run_id` that runs every selected scenario in `a`,
  then in `b`, each pass with its own env files, secrets, version probe,
  `baseURL`, BeforeAll and AfterAll, and process-scope fixtures. An
  environment stays generic config: nukadoko has no notion of a feature
  flag. `run.json` replaces `environment` and `target_version` with
  `environments`, a list of `{ name, target_version }` in the order given
  (`[{ "name": "default", "target_version": null }]` without `--env`); each
  scenario entry gains `environment`; and the new `verdicts` holds one cell
  per scenario and environment, `{ feature, line, scenario, environment,
  verdict, executions, passed }`, red when any execution in it is red. A
  selected scenario that never ran in an environment, such as after its
  BeforeAll failed, is a `not-run` cell with 0 executions, and `counts`
  gains `not_run`, the number of such cells. A BeforeAll or AfterAll
  failure names its environment, and its `do` runs the same targets
  there. The exit code is red when any cell is red. The run summary's table has one
  column per environment, named after it, in place of `status`, and one
  row per scenario: a cell reads `passed`, `failed`, `not run`, or
  `<passed> of <n> passed` under `--repeat`, which used to give each execution its own row;
  the duration sums the row; the title counts cells. A failure's `do:`
  names the environment it failed in, and with more than one environment a
  finding, a `repeat` line, and a probe note name it after the scenario,
  and the progress log opens each pass with `environment <name>`. Naming
  one environment twice is refused as `invalid-value`. Under
  `--concurrency` each environment is a pass of its own, its parallel
  files and then its `@nukadoko:serial` ones. Retention counts the run
  once, and `nuka tend` counts a scenario once. In Allure the environment
  joins a result's identity (it is no longer an excluded parameter), so a
  scenario that passed in one environment and failed in the other is two
  tests rather than a retry; every result's history id changes once. See
  docs/upgrading.md.

### Added

- **`nuka run --since <git ref>` says what moved in the criteria since an
  approved base, as far as its comparison reaches.** A run proved the
  scenarios passed, but a reader of the pull request had to diff the
  feature files by hand to learn which criteria they were approving
  again. Before anything runs, the feature files the run targets are
  compared with the commit the ref names; a directory target also brings
  in the `.feature` files the commit holds under it. A scenario's criteria
  are read from the compiled scenario: its tags (Feature, Rule, Scenario,
  and Examples), every Background step of its feature and Rule, its steps
  with their effective keyword (`And` and `But` take the keyword they
  continue), docstrings with their media type, and data tables, and an
  outline row's Examples header and row. Indentation, blank lines,
  comments, and a docstring's delimiter do not count, and the comparison
  is of that structure, so a table cell holding `|` is not two cells. A
  scenario is found by its Rule and its name, and scenarios of one name
  are matched by content first; a row is found by its header and values.
  - Every scenario in `run.json` has `criteria`: `changed_since` is
    `unchanged`, `changed`, `new`, `ambiguous` (scenarios of one name that
    content cannot pair one to one), or `unknown` (the file does not parse
    at the ref) under `--since`, and `null` without it, with a `reason`
    for the last two, the current `lines` of every scenario that is not
    unchanged, and its `step_files`: the files that register the steps
    its lines bound to, the files of their parts, and the config file
    when a step needs a fixture it defines.
  - `since` gives the `ref`, its `commit`, the `compared` targets, the
    `removed` criteria with the lines they had at the ref, and each step
    file's `change`: `unchanged` or `changed` as `git diff` compares it
    with the commit, or `untracked` when the commit does not hold it. It
    is `null` without the flag.
  - The run summary gains "Criteria since `<ref>`": the counts, removed
    included, what was compared, the step files that changed, the lines of
    each scenario that is not unchanged and of each removed criterion in a
    `gherkin` block, and the scenarios under each changed step file.
  - It reports only, and the exit code stays the run's. A ref that names
    no commit is refused with the new `since-ref-unknown`, whose fix names
    the fetch a CI checkout needs, a project outside git with the new
    `since-outside-git`, and any other git failure, a missing git binary
    included, with the new `since-git-failed`.

- **`nuka run --probe` measures whether each passed Then could have
  failed.** A pass meant only that nothing threw, so a Then whose `run`
  never compares the value its sentence names was green, and nothing
  measured it. Each step in a Then position that declares
  `mutates: false` and binds a capture runs again right after it passes,
  before its AfterStep hooks and the next step, so it sees the state the
  Then saw. It runs alone, in the same ctx and fixtures, with the args it
  was bound with and one capture changed: a string gets the suffix
  `-probe`, a number +1, a boolean is flipped. A capture of another type,
  a number +1 does not change, a value `from` filled, and a compat step
  are never probed, and the When is not re-run. A step whose own
  observation shows a process or an HTTP write is not re-run either, and
  a re-run whose own observation shows one is not counted: it is
  `not-measured` with reason `wrote`, and the step is not re-run for its
  other keys. A
  Then that still passes is a `then-passed-with-changed-capture` note at
  its line, naming the step's sentence, the step, the key, and both
  values, with `do: nuka run <file>:<line> --probe`. Only a throw from the
  step's own `run` counts as the Then catching the change; a re-run that
  never got there (the step wrote, the args schema refused the changed
  value, a fixture failed, a timeout, or the returns schema refused the
  result) is a `then-probe-not-measured` note with that reason; under
  `--repeat`, notes of different reasons stay apart. Each note
  is in `run.json`'s `findings`, the run summary's Findings section, and on
  stderr after the count line. A note never changes a scenario's status
  or the exit code: "at least {n}" can rightly pass with n+1. A probe
  writes no step record and has no entry in `steps`; a scenario's
  `run.json` entry gets `probes` instead, one entry per re-run with `line`,
  `step`, `text`, `key`, `recorded`, `changed`, and `status` (`passed`,
  `caught`, or `not-measured` with `reason` and `message`), so a Then the
  probe caught reads apart from one it never measured. Workers under
  `--concurrency` probe too. Under `--repeat` every execution probes, and
  the notes of one scenario in one environment fold into one per step and
  key, ending `in <k> of <n> executions` when only some held. `nuka check
  --codes` lists the new codes. The acceptance skill's worked
  examples now replay `nuka run --probe` too, and their transcripts end on
  the count line, so an example Then that stopped comparing its capture
  fails `npm run skill-examples`.

- **`nuka scaffold --command --argv <key>` splits one capture into the program's arguments.**
  A `--command` step passes each capture as one argv element, so `When I
  run greet with "Ada --shout"` ran `greet 'Ada --shout'`, and a CLI with
  flags needed one When per flag shape or a hand edit to split the value.
  `--argv <key>` writes `...<key>.split(/\s+/).filter((part) => part !==
  "")` in its place, and the description says the key is split on
  whitespace. The split has no quoting rule, so an argument that holds a
  space keeps a capture of its own. A key that is no string capture of the
  pattern is refused, and the `do:` line is the same command with a string
  capture the pattern has (or, with none, says to add `{args:string}`).
  `--argv` without `--command`, on the key `--cwd` names, or beside
  `--feature` is refused. The CLI worked example now scaffolds the split
  instead of editing it in.
- **Every `--command` step writes its `mutates` line.**
  The step kept the default by leaving the key out, so whether it
  mutates was a decision nothing showed. It now writes `mutates: true`,
  the same default, under a comment that says to set it to false when the
  program changes nothing outside a scratch directory. Behaviour is
  unchanged; the `<file>:<line>` that the unplaced-value guard names is two
  lines further down.
- **`nuka scaffold <name> --replace` redoes a stub in place.**
  A newcomer follows the `undefined-step` finding to `nuka scaffold
  --feature`, and then redoes the When as a `--command` step and each Then
  as a `--then --from` step under the same name. Each of those was refused
  with `already exists`, so every stub cost an `rm` first: 12 commands from
  an empty CLI project to green, where 9 now do. `--replace` overwrites the
  file only while it is, byte for byte, the stub `--feature` (or scaffold
  with no option beyond `--pattern` and `--then`) writes today for that
  name, path, and the pattern the file declares. Any other file is refused,
  with the `rm` line as before, because a TODO marker that survives beside
  a real body would let it destroy work. Without the flag, the refusal for
  such a stub now says it still holds the stub, and its `do:` line is the
  same command with `--replace`. `--feature` refuses `--replace`, and what
  it writes is unchanged.
- **`nuka init --server "<command>" --server-url <url>` writes the fixture that starts an HTTP server, and `runServer` is exported.**
  The other hand edit in an HTTP project was the config fixture that
  starts the server and its `StepFixtures` declaration, about 25 lines
  copied from a worked example. With both flags, `init` also writes
  `baseURL: <url>`, a `server` fixture that calls `runServer` on the
  command and stops it after the scenario, a `request` override that
  destructures Playwright's own `request` and `server` and hands the
  builtin back, so every step that sends a request starts the server
  first, and the `declare module "nukadoko"` block. The command is split on
  whitespace only and runs with no shell. `runServer(command, args, { url,
  cwd, env, timeout })`, a new export beside `runCommand`, resolves to `{
  url, stop() }` once the URL's host and port accept a TCP connection: a
  log line or an HTTP probe would be a guess. It rejects, naming the
  program's stderr, when the port already accepts connections before the
  program starts (a request would reach a server it did not start), when
  the program exits first, and when the timeout passes (10 seconds by
  default, after stopping it), and refuses a `url` that is `undefined` or
  not http(s). It tells the program no port. `stop()` sends SIGTERM, then
  SIGKILL 5 seconds later. One flag without the other, an empty command,
  or a URL that is not http(s) is refused with nothing written, and a
  project without `playwright` gets its install line on stderr. Measured
  from an empty node:http project to a green scenario: 10 commands and 2
  hand edits before, 9 commands and no hand edit after. The `--feature`
  `next:` line now names `--request` beside `--command`.
- **`nuka scaffold <name> --request "<METHOD> <path>"` writes the When step of an HTTP API.**
  An HTTP project wrote its request step by hand: `returns`, the call, and
  the base URL, before any Then could be scaffolded `--from` it. The step
  is now one call on Playwright's own `request` fixture, not wrapped:
  `request.fetch(path, { method })`, resolved against `baseURL`, returning
  `status` and `body` (the response text), so `--then --from <step>.status`
  and `--from <step>.body` work at once, and the call lands in the step
  record's `http.jsonl` and `observed` counts, which a `fetch` body never
  did. Each `{key}` in the path is that args key's value, put in as it is;
  a `{key}` that no capture or `--from` fills, a lower-case method, a
  space, or any other brace is refused. `--body <key>` sends an args key
  (a capture, a `--from` key, or the line's `docstring`) as `data`. A
  value the request does not read throws `pass <keys> where the request
  reads them: <file>:<line>` until it is placed. The step writes `mutates:
  true` under a comment, because the method is only a proxy for write
  semantics. `--request` is refused beside `--then`, `--command`, and
  `--feature`, and `--body` without `--request`. `--replace` recognizes
  these files too. A project without Playwright gets `playwright-missing`
  from `nuka check`, with the install line.
- **`nuka scaffold --feature` ends with each stub's own `--replace` line.**
  The first single scaffold over a `--feature` stub was refused once, only
  to teach `--replace`: 9 commands from an empty CLI project to green, one
  of them that refusal. After the written paths, stderr now has a `next:`
  line and, for each stub, `nuka scaffold <name> --pattern <pattern>
  [--then] --replace`, the command to add `--command`, `--from`, or
  `--description` to. A stub's line is printed only when that command, run
  as it stands, writes the same bytes: a single scaffold reads the
  attachment from every scanned feature line the pattern matches, so a
  stub read from a feature outside `featuresDir` can differ, and gets no
  line. stdout still lists only the written paths. Empty to green is now 8
  commands for the CLI worked flow.
- **`nuka scaffold --replace` also redoes a `--command`, `--from`, or `--description` step nobody edited.**
  A step scaffolded with one option wrong (a missing `--argv`, a wrong
  `--from` key, a wrong entry point) was refused with the `rm` line,
  because `--replace` recognized only the file `--feature` writes. A file
  now counts as unedited when the template reproduces it byte for byte
  under some set of options: the pattern, the description, the entry
  point, the `cwd`, the `--argv` key, the imports, and the `from` entries
  are read back from the file, and the variant, the attachment, and the
  class of each chained value are tried every way. Equality is still the
  only test, so a misread can refuse a file scaffold wrote but cannot pass
  one someone edited. The refusal without the flag offers `--replace` for
  these files too, and its wording now says the file "still holds what
  scaffold wrote".
- **`pageAs(name, options?)`: a browser context of its own for each person in a scenario.**
  A scenario with a host and a guest needs two cookie jars, and the one
  context a scenario had gave a second tab the first tab's cookies.
  `browser` stays refused as a fixture, because a context it made would
  be outside every record. `pageAs` opens the context in the browser the
  executor launched, with Playwright's own `BrowserContextOptions` for
  that context alone (`{ javaScriptEnabled: false }` turns scripts off for
  one person), and returns Playwright's own `Page`. The first call for a
  name opens it, later calls return the same page, and it closes when the
  scenario ends. It records where the default context records: request
  counts, http.jsonl lines and `page_events` entries with `as`, a trace
  chunk per step as `trace.<name>.zip` in the new `evidence.named_traces`,
  `actions` with `as` on one timeline, and `final.<name>.png` in
  `evidence.screenshots`. `needs_browser`, `playwright-missing`,
  `fixture-touches-app`, `fixture-scope-violation`, and
  `page-override-unowned` count it as a browser fixture. `ctx.page()`
  is unchanged. docs/spec.md "Context API" records the shapes that were
  refused and why. `InvalidContextNameError`, `ContextOptionsConflictError`,
  and the `NamedTraceEntry` type are exported from `nukadoko`, and the
  `fixture-touches-app` note now says a fixture reaches `page`, `context`,
  or `pageAs`.
- **A failed step's lines on stderr name what an `expect` compared.**
  The first line of a Playwright assertion names the matcher and leaves
  out both values (`expect(locator).toHaveText(expected) failed`), so the
  reason was only in the step record. Its `Locator:`, `Expected:`,
  `Received:`, and `Error:` lines now follow, at most four, each cut to
  200 characters (code points, so a cut never splits a surrogate pair),
  and the `Call log:` stays in the step record. An `expect(value, message)`
  puts its message first; the lines after the `expect(...)` line still
  follow.

### Fixed

- **The stderr summary line counts cells that never ran.** A run whose
  BeforeAll failed printed `0 scenarios: 0 passed, 0 failed`, while
  run.json counted the cells under `not_run`. The line now adds `, <n>
  not run` when there are any.
- **`file-exists` and `file-edited` no longer repeat the refused command
  as their `do:`.** Running it again as written is refused again; the
  `fix:` now says to delete the file and then run the same command. An
  unedited scaffold file still gets the `--replace` command as its `do:`.
- **`nuka steps --json` and `nuka describe` say why they exit 1.** A step
  whose `needs`, `from` entry, or args or returns schema could not be read
  gave verdict `failed` and an empty `findings`. Each such part is now a
  `contract-unreadable` finding that names the step and the error.
- **`nuka report --out` refuses a target it cannot write, at once.**
  `--format allure --out /proc/x` spun at full CPU forever inside Node's
  recursive `mkdir`, a directory where a file goes was `unexpected-error`,
  and a FIFO blocked the render. Each is now the new `report-out-invalid`
  refusal, which says what is in the way, before the run is read. A
  missing directory on the way is still created, one component at a time.
  The same refusal covers a dangling symbolic link (it was `EEXIST`), a
  file write the file system refuses (it was `unexpected-error`), and
  `allure-history.jsonl` in the export directory in any letter case, which
  a render used to overwrite. The message names `--out` as typed, or the
  default Allure directory when there is no `--out`.
- **A missing target outside the project is named by its absolute path.**
  `nuka run` and `nuka check` printed `/tmp/x.feature` as
  `../../../../tmp/x.feature`, and so did `target-unreadable` for a
  target outside the project that could not be read, such as a directory.
  A target inside the project is still printed relative to its root.
- **An env file that cannot be read has a code of its own.** A configured
  `envFiles` path that is a directory or has no read permission was
  `unexpected-error`, and under `nuka run --no-check` an `error` finding
  with exit 1. It is now the `env-file-unreadable` refusal, exit 2, under
  `nuka check`, `nuka run` with or without `--no-check`, `nuka do`, and
  `nuka tend`, before any step runs; the message names the configured path
  and the errno.
- **An exports manifest line never names `allure-history.jsonl`, through
  any alias.** A line such as `.nukadoko/export/alias/allure-history.jsonl`,
  with `alias` a symlink to `.`, passed the exact-path check, so `nuka
  clean`, retention, and a second render deleted the Allure history. A
  line is now refused by its file name, compared case-insensitively.
- **The `unknown-environment` fix lists `default`.** `--env default` is
  always accepted, and the fix now names it among the names `--env`
  takes, or offers it when the config defines no environment.
- **A refusal that names a next command keeps the fix for its code.** A
  refusal with its own `do` and no `fix` printed only the `do`, so
  `since-ref-unknown` said `do: git log --oneline` and never that a CI
  checkout has to fetch the base first. Every refusal now carries its
  code's `fix` beside a `do` it names: `unknown-step`, `step-args-invalid`,
  `fail-on-unknown-code`, `run-not-found`, `line-not-supported`,
  `line-on-directory`, `step-file-import-failed`, `config-invalid`,
  `playwright-missing`, `file-exists`, and `invalid-arguments` among them.
- **An exports manifest line is followed only for a file `nuka report`
  could have written.** A line that named a directory under `export/`
  made `nuka clean` remove the directory whole, and made retention fail
  with `retention-failed` (EISDIR) on every later run, so no old run was
  removed again; a line naming `export/allure-history.jsonl` removed the
  Allure history. A line now has to name a regular file (not a
  directory or a symlink) other than `allure-history.jsonl`, and
  retention goes on past a file it cannot remove.
- **`--env default` names the implicit environment.** `nuka run --help`
  said that leaving out `--env` runs the "default" environment, and
  run.json and the summary name it `default`, but `--env default` was
  refused with `unknown-environment` unless the config defined
  `environments.default`, so the implicit environment was the one that
  could not be combined with named ones. `nuka run --env default --env
  staging` now runs both, and `nuka do --env default` runs a step there:
  the top-level settings, or the config's `environments.default` entry
  when it defines one.
- **Retention, `nuka clean`, and `nuka report` remove only export files
  that really sit inside `export/`, and refuse a symlinked run directory.**
  A run directory copied into `<stateDir>/runs/` could list any project
  file in its `exports` manifest, and retention deleted that file when it
  dropped the run; a symlinked manifest was followed, and a directory
  symlink under `export/` passed the old check by its spelling. One helper
  now reads a manifest for all three: the manifest is read only when it is
  a file of a run directory that is not a symlink, and a line is followed
  only when its parent directories, symlinks resolved, stay inside
  `export/`. A render notes only the files it wrote under `export/`.
  `nuka report` refuses a run directory under `runs/` that is a symlink
  with `run-invalid`, since every containment check takes the run
  directory as its root; a run directory named by a path outside `runs/`
  is read with its real target as that root.

- **A printed command line quotes a word that starts with `=`.**
  `do:` and `rerun` lines left such a word bare, and zsh, the default
  macOS shell, reads an unquoted `=name` as the path of the command
  `name`: the pasted line ran with a different argument, or stopped with
  `name not found`. The word is now single-quoted; an `=` later in a word,
  as in `--env=staging`, stays bare.

- **`nuka run --no-check` fails a scenario at the line that matches no step, not at the from-order consequence of it.**
  `nuka check` holds back a from-order finding behind an earlier line that
  matches no step, but the guard `nuka run` applies before a scenario
  still reported it. Under `--no-check` such a scenario failed on the
  consumer line with "would fail args validation with certainty", and the
  undefined line, the cause, was only `skipped`. The guard now holds back
  the same findings, so the undefined line fails with its own message.
  A scenario the guard does stop now prints a progress line for each of
  its lines on stderr, the failed one with its message; before, stderr
  showed the scenario line and nothing under it.

- **A Then that `nuka scaffold --then --from <step>.stdout` writes passes against a program that ends its output with a newline.**
  The body compared `stdout` as it was, and a program that prints a line
  ends with a newline that neither a quoted capture nor a docstring
  carries, so the scaffolded Then failed on the first run with `expected
  "Hello, Ada!", got "Hello, Ada!\n"` and every CLI project edited it by
  hand. A chained `stdout` or `stderr` string now loses that one trailing
  newline before the comparison; any other difference still fails.

- **`nuka scaffold` gives a docstring or a table line the args key it fills.**
  A stub for a line with a docstring or a table declared no key for it,
  so the next `nuka check` reported `table-docstring-key-mismatch` on the
  file the scaffold had just written. `--feature` now writes
  `docstring: z.string()` or `table: z.array(z.array(z.string()))` for
  such a line, and a single `nuka scaffold <name> --pattern` does the same
  when every feature line the pattern matches carries one. A Then compares
  it as it compares a capture. `--command` writes none, because a
  docstring has no place in argv.

- **`nuka run <feature>:<line>` prints the partial-run notice only when the run is partial.**
  The notice fired for every `:line` target, so the `rerun` line of a
  failed scenario in a one-scenario feature printed "selects 1 of 1
  scenarios" and told the reader to run the whole feature it had just
  run. It is now written only when the line targets select fewer
  scenarios than the targeted files hold.
- **A line that matches no step holds back the `from-order-violation` findings it could explain, in one `from-order-check-suppressed` warning.**
  One typo in a producer's line gave one `undefined-step` error and one
  `from-order-violation` error for every key a later line takes from that
  producer: seven errors in a real suite, each with its own do line,
  for one fix. While a line before the consumer matches no step, the
  order verdict depends on what that line becomes, so `nuka check` now
  reports those findings as one warning per scenario at the first such
  line. It names each consumer line, step, key, and producer, and its do
  line says to reword the line to the producer's pattern if it is meant
  to run it. The undefined line is still reported, so a check that
  failed before still fails. A finding with no such line before it, and
  one where two producers already ran, is reported as before.
- **`nuka clean` reports nothing after a clean, and creates no Allure results directory that was not there.**
  Clean removed the results directory and always recreated it empty, and
  listed it whenever it existed, so every second `nuka clean` printed
  `.nukadoko/export/allure-results` in a project with the Allure emitter
  off, and the first one created that directory. An empty results
  directory is no longer listed, and one that did not exist is not
  created; one that existed is still recreated empty, so a running
  `allure watch` keeps finding it.
- **`env-file-missing`, `environment-env-file-missing`, and `additional-feature-dir-missing` name the entry and the config file in their `do:` line.**
  Each said "the config file" and "the entry" while the check had both in
  hand. The `do:` line now names the missing path, the list it is in
  (`envFiles`, `environments.<name>.envFiles`, or `additionalFeatureDirs`),
  and the config file, the way `features-dir-missing` already did. The
  registry text `nuka check --codes` prints keeps the general form.
- **`nuka session clear <name>` for a session that does not exist names `nuka session list` as its `do:` line.**
  It ended with `do: nuka session clear --help`. What the caller lacks is
  which sessions exist, and under which environment: `nuka session list`
  has no `--env`, lists every environment, and names the environment of
  each session, so a name under another environment reads as that. The
  message and exit 1 are unchanged.
- **`nuka session list` names the environment of each session in its plain output.**
  Each line was the name, `updated_at`, and `alive` or `stopped`, so two
  sessions with one name under two environments printed the same line,
  and only `--json` told them apart. The environment is now a fourth
  tab-separated column, on every line, `default` included, so the first
  three columns keep their place.
- **`features-dir-missing` and `additional-feature-dir-missing` quote the path in the `mkdir -p` of their `do:` line.**
  `features-dir-missing` printed `mkdir -p my features/steps` for a
  `featuresDir` of `my features`, which makes two directories. The path is
  now single-quoted when a shell would split it or read it, the way a
  `rerun` line already is. `additional-feature-dir-missing` now says
  `mkdir -p <dir>` too, in place of "Create the directory". The quoting
  moved out of the runner into a module check and run can both import, and
  `nuka experimental explore` uses the same one: its rerun line no longer
  quotes a word with `,` or `=` in it, and a `nuka run` rerun line no
  longer quotes one with `@` or `%`.
- **A `nuka run` target that selects nothing names the next step as its `do:` line.**
  Three refusals ended with `do: nuka run --help`. A directory given with
  `:line` now names the same run with the `:line` dropped from each
  directory, the other targets and `--env` kept. A `:line` that starts no
  scenario lists the lines in that file that do (each Scenario and each
  Examples row), or says the file has no scenario. A directory with no
  `.feature` file says to add one under it (a Markdown file for an oath
  directory); `nuka check` keeps that same `do:` line for the same refusal.
- **An unknown `--env` names the environments the config defines as its `do:` line.**
  `nuka run`, `nuka do`, and `nuka session clear` ended this refusal with
  their own `--help`. The `do:` line now lists the names the config
  defines, or says to leave out `--env` when it defines none, and in both
  cases names the `environments` entry to add instead.
- **`nuka do <step>` without `--args`, or with `--args` that is not JSON, names `nuka describe <step>` as its `do:` line.**
  Both refusals ended with `do: nuka do --help`, which says only that
  `--args` takes JSON. `nuka describe <step>` prints the args schema the
  caller has to fill. Both refusals now come after the step lookup, so a
  name no step has is refused as `Unknown step` with `do: nuka steps`
  instead of naming a `nuka describe` that refuses again. A step name that
  would need shell quoting keeps `nuka do --help`, and so does an unknown
  flag.
- **`nuka explore` and a removed `nuka tend --fail-on` code quote the corrected command as their `do:` line.**
  Both refusals said what had changed and then ended with `do: ... --help`.
  `nuka explore <args>` now ends with `do: nuka experimental explore <args>`,
  each word shell-quoted, and `nuka tend --fail-on <removed code>` ends with
  the same tend command without the removed codes (`do: nuka tend` when no
  code is left).
- **A duplicate step name, compat pattern, or `defineWorld` call names both files as the refusal's `do:` line.**
  Every command that loads step files ended this refusal with
  `do: nuka <command> --help`. The `do:` line now names the two files,
  relative to the project root: rename one of two typed step files that
  share a name, remove one of two registrations of the same compat
  pattern, or keep one `defineWorld` call.
- **A config that does not load names its own fix as the refusal's `do:` line.**
  Every command printed `do: nuka <command> --help` for a config error,
  and no flag fixes a config. The `do:` line now names the edit or the
  command: `npm install -D -E nukadoko` when the config cannot find the
  `nukadoko` package, `mv nukadoko.config.ts nukadoko.config.mts` for a
  `.ts` config in a CommonJS project, and otherwise the change to make in
  the config file it names (a default export, the fields the message
  names, the error the import hit, or which of two config files to
  delete). `nuka init`'s failed self-check printed no `do:` line at all;
  it now prints the same one, and still exits 1.
- **`nuka check` reports `playwright-missing` for a step file that reaches a missing Playwright through another file.**
  A step file that imported a helper, or another step file, which
  imported `playwright/test` got `step-file-import-failed` with Node's
  raw text, a "Did you mean" hint that pointed at the wrong fix, and the
  generic `do:`. It now gets `playwright-missing` and the install line,
  and the message names the file that imports the package. The finding
  is decided from the package name in Node's own `ERR_MODULE_NOT_FOUND`
  message, so it is reported only when Node names a Playwright package
  as the one it could not find. An importer under `node_modules` keeps
  Node's own message. `nuka run --no-check`, `nuka do`, `nuka steps`, and
  `nuka describe` print the same message.
- **docs/upgrading.md says how to port an `execFileSync` or `execSync` call to `runCommand`.**
  The note named only a `spawnSync` wrapper. `execFileSync` and
  `execSync` throw on a nonzero exit and `runCommand` resolves, so a step
  that relied on the throw passes when the program failed, with
  `nuka check` still green. The note now names that difference and the
  `exitCode` check that restores the failure, and says that `runCommand`
  runs no shell. docs/upgrading.ja.md and the acceptance skill's parts
  reference match.
- **`no-step-files-found` names the scaffold command for the checked feature files.**
  On a fresh project the first `nuka check` reported this error with a
  `do:` that named no command, above `undefined-step` lines that did. The
  `do:` now names `nuka scaffold --feature` with each checked file whose
  lines are undefined, and says that step files outside `featuresDir` are
  never read. A project with no feature file keeps the registry's `do:`.
  The README, `llms.txt`, and the acceptance skill now say that
  `--feature` stubs declare no `returns` and no `from`, so a When that
  runs a program and the Thens that read its result are scaffolded one
  at a time with `--command` and `--then --from`.
- **`nuka scaffold` names the way past a refusal that a project file causes.**
  When the step file already existed, or a `--from` producer declared no
  `returns`, a `returns` that is not a `z.object`, or no such key, the
  `do:` line was `nuka scaffold --help`, which lists no flag that gets
  past either. The `do:` line now names the change to make (`rm` the
  existing file if it holds no step to keep, or add the key to the
  producer's `returns` and return it from `run()`), then the same
  command line, quoted for a POSIX shell, so it does not have to be typed
  again.
- **docs/upgrading.md says where a project on 0.13.x or 0.14.0 starts reading.**
  No section started at 0.14.0, the version many projects pin, so a reader
  could not tell a release that needs no action from a missing section.
  The "every time" list now names the releases with no section (0.4.1,
  0.6.0, 0.13.1, and 0.14.0) and says to start at the first section whose
  range ends above the reader's version. A new "0.14.0 to 0.14.1" section
  names `outline-does-not-run`, the error that release added, as the one
  reason a green `nuka check` turns red there. docs/upgrading.ja.md
  matches.
- **The README no longer names `nuka init --env`.** 0.17.0 removed the
  flag and made `init` always add `.env`, `.env.*`, and `!.env.example`
  to `.gitignore`, but README.md and README.ja.md still called those lines
  opt-in and pointed at `--env` in Setup details. Both now say `init`
  takes one flag, `--allure`, and writes the env lines every time, as
  `nuka init --help` and `llms.txt` already did.
- **`from-order-violation`'s `do:` names a fix for the scenario at hand, and no longer says to remove the `from` entry.**
  A scenario often names its producer on a line written before that
  line's step exists, and the `do:` then said to remove the `from` entry,
  which breaks every scenario that already chains through it. The `do:`
  is now built for each finding: it names the step to run earlier (or the
  candidates, one of which must run), and, if a step an earlier line
  runs returns the key, says to list that step as another
  `[step, "key"]` candidate in `from`. When two candidates ran earlier,
  it says to keep one. The finding still fires: the scenario fails
  as written until one of those changes is made.
- **`undefined-step-check-suppressed` names the findings that held the undefined lines back.**
  When the only step files that did not import lacked Playwright, the
  warning's `do:` told the reader to correct a `step-file-import-failed`
  error, but those files are reported as `playwright-missing`. The `do:`
  now names the codes in the report: the install line for each missing
  Playwright package (`Run npm install -D -E playwright@<version> (see
  playwright-missing), then run nuka check again.`), the
  `step-file-import-failed` errors, or both. The registry's own `do:` for
  the code, which `llms.txt` lists, names `playwright-missing` too.
- **`nuka scaffold --from` names the tsconfig file where its chain stops.** A
  tsconfig.json that does not parse, or an `extends` that names no file or
  a base that does not parse, made the chained import use the `.js` name,
  and the note on stderr said that tsconfig.json set neither
  `rewriteRelativeImportExtensions` nor `allowImportingTsExtensions`. The
  note now names the file and the reason the chain stops there, so a broken
  `extends` is not mistaken for a missing option.
- **`nuka run --no-check`, `nuka do`, `nuka steps`, and `nuka describe` name a missing Playwright package the way `nuka check` does.**
  A step file with `import { expect } from "playwright/test"` in a
  project without `playwright` was `playwright-missing` in `nuka check`,
  but the commands that import step files without the check still
  printed Node's own error, whose "Did you mean to import
  playwright/test.js?" hint points at the wrong fix. They now print the
  same message as the finding, and `nuka run --no-check` and `nuka do`
  name the install line as their `do:` line. Exit codes are unchanged.

### Documentation

- **The skills, llms.txt, and the adoption guide follow the CLI.** The
  `--json` contract says nukadoko writes nothing to stderr, and that
  Node's own process warnings and a step's own output still can.
  `scaffold --from` is listed as repeatable; `--command` and `--request`
  are said to write a generated description, not a TODO; a second
  `use()` call is said to be a reported teardown failure; a `.ts` step
  file under `"type": "commonjs"` is said to fail with
  `step-file-import-failed`; `nuka clean`'s scope under `export/`, what
  `nuka check` reports about env files, the full `stands for` finding
  text, and `@#456` as a valid tag are corrected.
- **What explains a Node warning, and what `package-type-missing`
  counts.** The running reference said `package-type-missing` explains
  Node's warnings under `--json`; it explains a
  `MODULE_TYPELESS_PACKAGE_JSON` warning, and a "Failed to load the ES
  module" warning under `"type": "commonjs"` goes with
  `step-file-import-failed` (`config-invalid` for the config). The
  migration skill said the note comes once per file; it comes once per
  `package.json` with no `"type"`, counting the `.ts` and `.js` files it
  governs.
- **What `nuka report` reads and notes, per format.** llms.txt, the
  spec's command summary, and the running reference said a render needs
  `sources.json` and that any file written under the state directory
  leaves with its run. A Markdown render reads `run.json` alone; only
  `allure` and `messages` need `sources.json` and refuse with
  `run-sources-missing` or `run-sources-invalid`. Only a file written
  under `<stateDir>/export/` is noted in the exports manifest.
- **A step-by-step adoption guide, [docs/adopting.md](https://github.com/meganemura/nukadoko/blob/main/docs/adopting.md),
  with its Japanese pair [docs/adopting.ja.md](https://github.com/meganemura/nukadoko/blob/main/docs/adopting.ja.md).** It
  takes an existing Node project from `npm install -D -E nukadoko` through
  `nuka init`, a first feature, `nuka check`, `nuka scaffold --feature`
  and its `--replace` lines, `nuka run` with `--probe` and `--env`, the run
  directory, `nuka report` in its three formats, and CI. Every output
  block is copied from a run of the packed package. The README's
  walkthrough links to it, and `docs/glossary.json` gains the terms the
  translation settled (adoption, state directory, pin exactly) and the
  heading rule for the new file.

- **The run is the evidence; the approval stays outside nukadoko.** The
  README, the spec's "Review" section, docs/ci.md, the acceptance skill,
  the todo example, llms.txt, and the package description no longer say
  that approving the pull request is the sign-off. They say what nukadoko
  claims: this run is the evidence for these criteria, at this commit,
  under these conditions, and, with `nuka run --since <ref>`, these
  criteria and step files changed since the approved base. Where a team records its approval (a
  pull request review, a change ticket, an audit log) is its own process,
  and nukadoko writes no approval record. The refusal for a removed
  sign-off code under `nuka tend --fail-on` says the same.

### Skill eval

One run of one model, as `docs/releasing.md` describes: the `cli` example,
Claude Sonnet, without `cli.md` in the installed skill. `nuka check` and
`nuka run` passed (5 scenarios).

| Rule | Result | Reason |
| --- | --- | --- |
| S1 | met | Every Then claims a value: an exact exit code, or the exact stdout, stderr, or JSON object in a docstring. |
| S2 | met | Each scenario ends with two Then lines after its When. |
| S3 | met | The feature was written before the first `nuka run`, and every expected value comes from the ticket's wording. |
| S4 | met | The sentences name what a user sees: running tally, the exit code, the output, the error output. |
| S5 | met | File names, CSV lines, arguments, and expected text are in the sentence, the docstring, or the Examples table. |
| S6 | met | The unreadable file and the bad line are separate scenarios, each with its exact exit code and stderr line. |
| S7 | met | The Outline name includes `<line>`, so each row runs under its own name. |
| S8 | met | Each scenario writes its own file in a new directory. Nothing is shared. |
| S9 | met | One When per scenario, and the exit code and the output are claimed on separate Then lines. |
| S10 | met | The Givens only set up a file or a directory, and running tally is always the When. |
| S11 | met | Each assertion message names both the expected and the actual value. |
| S12 | met | The ticket is copied verbatim under `Feature:`, and each scenario proves one sentence of it. |

The ticket gives no sample CSV, so the agent chose whole-number amounts and
listed its assumptions under `Feature:`. The decimal format the worked
example checks is not covered by this run.

## 0.17.0 — 2026-10-17

### Breaking

- **`nuka run`'s step lines on stderr say `passed`, `failed`, and `skipped`.**
  They said `ok`, `FAIL`, and `skip` after the step records and the
  summary line had moved to `passed` and `failed`, so a search of a CI log
  for the word a record uses found no step line. Breaking for a script
  that matches `FAIL` in that output: see docs/upgrading.md.
- **BREAKING: a step with no `returns` fails when `run` returns an object with keys.**
  The default schema stripped every key, so the step passed and its
  record held `{}`: evidence a Then step returned (an envelope, a proof
  that a read was valid) was gone with no message. The default is now a
  strict empty object, the same `additionalProperties: false` that `nuka
  describe` already published, and the step fails with `result_invalid`:
  `this step declares no returns, so <keys> would be dropped from the step
  record; declare returns with those keys, or stop returning them`.
  Refusing was chosen over keeping the value under a loose default,
  because a loose default would make the published contract and the
  record disagree, and a key no schema declares cannot be cited by `from`
  or checked by `nuka check`.
  `nuka run`, `nuka do`, `nuka experimental explore`, and a part called
  through `call` parse a step's return in one place now, so all four give
  the same message. A `run` that returns nothing, or `{}`, still passes.
- **BREAKING: nukadoko loads TypeScript through Node's own type stripping, needs Node `^22.18.0 || >=23.6.0`, and no longer depends on tsx.**
  These are the first Node releases that strip types with no flag. The
  config, the step files, and what they import load through a
  `module.registerHooks` resolve hook, which gives every load its own
  module graph (the cache isolation tsx's namespaces gave) and maps a
  relative `.js` import to the `.ts` file when no `.js` file exists. Run
  workers start as plain `node --import` of that hook. Installing the package no longer pulls in tsx and esbuild, so an
  install with `--ignore-scripts` runs the whole walkthrough. What a
  project sees: `enum`, `namespace`, and parameter properties fail to
  load; a type imported without `type` fails to load; `tsconfig.json`
  `paths` and `baseUrl` no longer resolve at run time; a `.ts` file in a
  `package.json` with no `"type"` loads with Node's
  `MODULE_TYPELESS_PACKAGE_JSON` warning instead of failing. docs/upgrading.md
  says what to do about each.
- **`step-file-import-failed` names the line and the cause of a syntax error.**
  The message now carries `(<file>:<line>)` for any syntax error Node
  locates, and `line` is set when that location is the step file itself. A
  V8 compile error (a redeclared name), which carries no location in the
  caught error, is located by importing the same file in a child process
  that evaluates nothing. Syntax that type stripping refuses
  (`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`) gets a sentence that says what to
  write instead and to set `"erasableSyntaxOnly": true`; on Node 23.x,
  whose report frames the message and names no file, the message line and
  the sentence are kept, the line comes from the frame when the step file
  itself fails to strip (`module.stripTypeScriptTypes` on its source), and
  otherwise the message says the error is in a module the file imports. The code is
  unchanged. A config that fails to import gets the same location and
  sentence. The sentence that says to rename a `.ts` file to `.mts` is now
  added only when `package.json` says `"type": "commonjs"`, and names that
  field; with no `"type"`, Node loads the file, so a failure there has
  another cause.
- **`nuka scaffold` imports a `--from` producer by its `.ts` name** (the
  upstream step a `--then` or `--command` step reads), the spelling Node
  resolves without nuka's hook, where the project's `tsc` accepts it (see
  the `.js` name under Changed). **`nuka init` adds `"rewriteRelativeImportExtensions": true`**
  to a `tsconfig.json` that has `compilerOptions` of its own and names
  neither that option nor `allowImportingTsExtensions`, in place, with the
  same layout rules as the `include` edit, and prints `tsconfig.json` when
  it wrote either edit.
- CI adds a packed-tarball job that installs the packed package with
  `--ignore-scripts` and runs the walkthrough on Node 22.18.0 and 26.

### Added

- **`nuka check` warns `step-option-ignored` for a `defineStep` key it does not read.**
  A leftover `rationale:` from the release that removed it, or a
  misspelled option such as `timeOut`, did nothing and was reported by
  nothing but `tsc`, and only in a project whose `tsconfig.json` includes
  its step files. `defineStep` now keeps the names of the keys it was
  given and does not read, and `nuka check` warns once for each, naming
  the step and its file. For `rationale` the `do:` line says to move the
  text into a comment above `defineStep` and delete the line. A warning,
  so `nuka check`'s exit code and runs do not change. `nuka tend
  --fail-on step-rationale-missing` now points at the warning.
- **`nuka scaffold` writes a CLI When step that reads a Given's directory with no hand edit.**
  `--from` given the same key for several steps (`--from a-csv-file-with.dir
  --from an-empty-directory.dir`) writes one `from` entry that lists each
  step as a candidate producer, which used to be refused as `args key
  "dir" is filled twice`; the binding-order check already decides which
  candidate ran. The candidates must declare the same JSON Schema for the
  key, descriptions aside, or scaffold refuses and names both; the args
  field reads the first one's schema. `--cwd <key>`, with `--command`,
  runs the program in the directory that args key holds instead of a new,
  empty `scratch.dir()`, so the program sees a file a Given wrote; the key
  leaves argv, and has to be a capture or a `--from` key whose schema is a
  bare `z.string()`. A key that a capture and a `--from` both fill is
  still refused, with a message that says so, and so is the same `--from`
  given twice. The acceptance skill's CLI worked example is rescaffolded
  this way and lists no hand edit for either.
- **`nuka scaffold --command --from` no longer appends the chained keys to argv.**
  argv holds the pattern's captures alone. A chained value is the
  program's context (a working directory, an XDG or data directory, a
  flag's value) and was never a bare positional argument in any CLI
  project measured, so passing it as one started the program with stray
  arguments while the step still passed `nuka check`. Each `--from` key
  other than the `--cwd` one now goes into a TODO and a guard: `run`
  throws `pass <keys> where the program reads them: <file>:<line>; args
  <values>` until the values are passed through `runCommand`'s `env`, a
  flag, or `--cwd`, so the step fails by name instead of running the
  program without its context. The message reads every value, so the
  file still compiles under `noUnusedParameters`. A step file already
  scaffolded is not changed.

- **`nuka check` warns `scenario-without-then` and `outline-rows-share-name`.**
  A scenario with a Given or a When and no Then passed whenever its steps
  ran without an error, and an outline whose name holds none of its
  Examples columns put every row under one name in the run summary. Both
  are read from the feature file alone and are warnings, so neither changes
  the exit code. A `*` line counts as no position, and a scenario of only
  `*` lines is left alone. `outline-rows-share-name`'s `do` names the
  outline with its first column added.

- **Every `nuka check` and `nuka tend` finding carries `file` and `do`.**
  `do` is the next step: a command with its values filled in where the
  finding knows them (`undefined-step` gives `nuka scaffold --feature
  <its file>`, `playwright-missing` the install line, `features-dir-missing`
  the `mkdir` for the configured directory), and otherwise the code's
  general text from the registry. A finding about one step, which used to
  name only `step`, now also names the step file in `file`, root-relative.
  A tend finding about a config entry (a fixture, a parameter type, a
  secrets key) names the config file. Text output prints `  do: <text>`
  under each finding line, and the third column of a step finding is now
  the step file. `nuka check --codes` and `nuka tend --codes` add each
  code's general `do` as a `do` field in `--json` and a fourth column in
  text, and the llms.txt code tables gain a Do column. `nuka steps --json`
  and `nuka describe` add `file`, the step file. A compat hook finding has
  no `file`, because discovery does not record the file that registered a
  hook. docs/upgrading.md says what a script reading text output does.

- **`step-file-import-failed` says to write `import type` for a nukadoko type imported without `type`.**
  Node's "does not provide an export named" message for a name such as
  `IWorldOptions` from `nukadoko/compat` now ends with a sentence that
  names the type and the `import type` spelling. It is added only for a
  name one of the four entry points (`nukadoko`, `nukadoko/compat`,
  `nukadoko/matching`, `nukadoko/mcp`) exports as a type only; a test
  keeps that list equal to the built declaration files. `nuka run` and
  `nuka do` carry the same sentence in their import error.
- **`nuka tend` reports `fixture-replaces-builtin`, and docs/upgrading.md lists what a 0.14.x project may drop.**
  Projects wrote their own `scratch` fixture, a `spawnSync` wrapper, and
  `returns: z.object({})` before 0.15.0 built each of them in, and an
  upgrade leaves all three working, so `nuka check` and `nuka tend` said
  nothing. `nuka tend` now names a `config.fixtures` entry called
  `scratch`, since it replaces the builtin, with what the builtin gives.
  docs/upgrading.md's 0.14.1 to 0.15.0 section gains an "Optional after
  upgrading" list: the `scratch` builtin, `runCommand` (its callers need
  `await`, and its `exitCode` is `number | null`), and dropping an empty
  `returns` (an early `return {}` inside an `if` becomes `return;`, or the
  step falls through). llms.txt names all three under the step-file
  bullet.

- **`nuka tend` reports `package-type-missing`.** A note for a
  `package.json` with no `"type"` that is the nearest one above the config
  or a `.ts` or `.js` step file, the case where Node prints
  `MODULE_TYPELESS_PACKAGE_JSON` on every load. It names that
  `package.json`, counts the files, and says to add `"type": "module"`, or
  to use `.mts` names when the project's own `.js` files are CommonJS.
  Reported by default; `--fail-on package-type-missing` gates on it.
- **`nuka init` follows `extends` in `tsconfig.json` for `rewriteRelativeImportExtensions`.**
  A base file that names `rewriteRelativeImportExtensions` or
  `allowImportingTsExtensions` counts as the project's choice, so `init`
  no longer adds the option to `compilerOptions` over it. A path or a
  package specifier is resolved the way TypeScript reads it (as written,
  with `.json`, or a package's `tsconfig.json`), an array `extends` is read
  in order, and a cycle ends. When the options come only through `extends`,
  `init` writes no new `compilerOptions`, and prints one stderr line: that
  no file in the chain sets either option and what to add, or that it
  could not read the named file and so did not check.

- **`nuka scaffold --feature <path>` writes a stub for each undefined line of a feature.**
  A sentence used to be typed twice, once in the feature and once in
  `--pattern`. The command runs the analysis `nuka check <path>` runs and
  writes one step file for each line it reports as `undefined-step`. The
  pattern is the line as cucumber-expressions' own generator reads it over
  the project's registry (built-ins, `config.parameterTypes`, compat
  `defineParameterType`): a quoted value becomes `{value:string}`, an
  integer `{value:int}`, a decimal `{value:float}`, keyed `value`,
  `value2`, and so on. A Then line, with its And and But lines, gets the
  `--then` template. The name is the pattern's literal words in kebab-case,
  with `-2`, `-3` past a name the project already defines or a file the
  steps directory holds, and lines that read as one pattern share one file.
  A capture is written only when the reading ends one way: when a line
  reads more than one way (a registered type and a built-in both fit) or
  the reading would also match another line of the project, the stub's
  pattern is the line as written, escaped, with no capture, and a `note:`
  line on stderr names it. An outline line whose Examples rows read as
  different patterns gets no file and a note. Each written path goes to
  stdout, exit 0. The command refuses, with nothing written, while a step
  file does not import (which lines are undefined is then unknown), and
  `--feature` beside a step name, `--pattern`, `--then`, `--command`,
  `--from`, or `--description` is a usage error. `nuka scaffold` with
  neither a name nor `--feature` says `Missing required argument: name
  (or --feature <path>)`.
- **`nuka tend --codes [--json]` lists every code a tend finding can carry.**
  It mirrors `nuka check --codes`: one line per code, code ascending, as
  `code`, `default` or `--all`, and a one-line description; `--json` prints
  `{ schema_version, codes }`, each code `{ code, description,
  reportedByDefault }`. `reportedByDefault` is
  false for `schema-field-undescribed`, which a run reports only under
  `--all` or when `--fail-on` names it. It answers
  before the project loads, so it works while the config is broken. The
  codes now live in one registry (`src/tend/codes.ts`), and a tend finding
  whose code is not registered fails to compile; `--fail-on` and `--all`
  read the same registry.
- **llms.txt carries the `nuka check` and `nuka tend` code tables.** A new
  "Findings" section holds both, between generation markers.
  `node scripts/llms-codes.ts` (after `npm run build`) rewrites them from
  the built CLI's `--codes --json`, and `tests/llms-codes.test.ts` fails
  while either table differs from its registry.
- **Every JSON document starts with `schema_version`, and records name the nukadoko version that wrote them.**
  No document said which shape it held, and `nuka steps --json` and a
  step record's `used` had already changed shape with nothing an old
  reader could test. Step records, scenario records, and the output of
  `check --json`, `check --codes --json`, `steps --json`, `describe`,
  `tend --json`, `tend --codes --json`, `clean --json`, `experimental
  explore --json`, and `session list --json` now begin with `"schema_version": 1`, one number per kind of
  document, kept in `src/record/schema-version.ts`. A number moves when a
  field changes meaning, type, or name, or is removed; an added field
  does not move it. The step and scenario records also carry
  `nukadoko`, the package version. `check --codes --json` and `session
  list --json` printed bare arrays, which have no place for the key, so
  they now print `{ schema_version, codes }` and `{ schema_version,
  sessions }`, and `tend --codes --json` prints `{ schema_version, codes }`
  from its first release. Breaking for a reader of those two: see
  docs/upgrading.md. The experimental MCP and WebMCP tool lists are the
  server's own shape and stay as they were.
- **`nuka run` writes `run.json`, and `nuka run --json` prints it.**
  The run id, the failed scenarios, their rerun commands, and the summary
  path were prose on stderr only, and the run's own marker held three
  fields. Every run that selects a scenario now writes
  `records/runs/<run_id>/run.json`: `schema_version`, `nukadoko`,
  `run_id`, `verdict`, `started_at`, `finished_at`, `environment`,
  `counts` (`scenarios`, `passed`, `failed`), `scenarios` (each with its
  `scenario_record_id`, `feature`, `line`, `scenario`, `status`, root-relative
  `record` path, and the same `rerun` command stderr prints), and the
  `summary` path. Serial and concurrent runs write it the same way, as the
  run's last write before retention. The new `--json` flag prints that one
  document on stdout in place of the scenario record stream; stderr is
  unchanged, and its paths block gains a `run` line naming the file. It
  replaces `complete.json`, whose fields it carries, so there is one file
  that says a run ended rather than two that could disagree. Breaking for
  a reader of `complete.json`: see docs/upgrading.md.
- **`nuka scaffold --then` writes an assertion when the step has one capture.**
  The body used to throw `not implemented`, and the skill's model for an
  assertion was Playwright's `expect`, which a CLI or API project does not
  install. With exactly one capture (the expected value) and at most one
  `--from`, the body is now `const actual = <the --from key>;` and
  `assert.equal(actual, <capture>, ...)` from `node:assert/strict`, with
  the message `<key>: expected <value>, got <actual>`, which is the line
  `nuka run` prints when the step fails. Without `--from`, `actual` is
  `undefined` under a TODO, so the step still fails until it reads the
  observed value. A custom parameter type compares with `deepEqual`. The
  Then stubs `nuka scaffold --feature` writes get the same body. More
  captures or more `--from` values keep the stub. With the assertion body,
  an args key named `assert` or `actual` is refused, and a `--from` step
  named `assert` is imported as `assertStep`. The acceptance skill now
  says why `--command` leaves `mutates` at `true`: scaffold cannot know
  whether the program writes past the scratch directory.

- **A command run where no config file exists says so on stderr, and names a config in a parent directory.**
  From a workspace root, every command used to answer for an empty default
  project and name only `features`. Now `check`, `run`, `steps`,
  `describe`, `do`, `experimental explore`, `clean`, `tend`, each `session`
  subcommand, and `scaffold` write one line to
  stderr when the directory they run in has neither `nukadoko.config.ts`
  nor `nukadoko.config.mts`: `no nukadoko.config.ts or nukadoko.config.mts
  in <dir>; nukadoko's defaults apply (featuresDir "features")`. When a
  parent directory up to the nearest one holding `.git` has a config, the
  line continues `; one exists at ../../nukadoko.config.ts: run nuka from
  that directory`. nukadoko still never reads a parent's config. stdout,
  `--json` output, and exit codes are unchanged, except for `scaffold`
  below. `init` prints no line.

### Removed

- **BREAKING: `nuka run --session`, `nuka init --base-url`, `--features-dir`, and `--env`, and `nuka clean --records`, `--cache`, and `--export`.**
  Each one is refused by name, exit 2 with `{ error, do }` under `--json`,
  and the message says what replaces it. A scenario that needs login state
  gets it from a fixture or a Given step its feature names, so every
  scenario under `nuka run` starts clean and no scenario depends on the one
  before it; `nuka do --session` still carries state across `do` calls.
  `nuka init` always adds `.env`, `.env.*`, and `!.env.example` to
  `.gitignore`, so the opt-in flag (`--env`, briefly `--env-files`) is gone;
  `baseURL` and `featuresDir` are config keys to set after `init`. `nuka
  clean` always removes records, cache, and export together; `--dry-run`
  lists what it would remove. `nuka run --repeat` stays. Scenario records
  keep their `session` key, now always `null`. docs/upgrading.md says what
  to change.
- **BREAKING: `defineStep`'s `rationale` option, and the tend codes that asked for it or repeated `nuka check`.**
  Projects wrote `rationale` on every step only to quiet `nuka tend`, and
  the one place it showed was `nuka describe`. `rationale` is gone from
  `defineStep`'s input type and from `Step`, so a step file that still
  passes it fails `tsc` with an excess-property error; at run time the
  value is ignored. `nuka describe` prints no `rationale` key. `nuka
  tend` drops `step-rationale-missing`, its `summary.rationale` in
  `--json`, and the `rationale` count on the `declared:` line, which now
  reads `declared: describe <n>/<total>`. It also drops
  `additional-feature-dir-missing` and `import-failures-unseen`, which said
  what `nuka check` already reports as `additional-feature-dir-missing` and
  `step-file-import-failed`; both stay in `nuka check`. `nuka tend` reports
  12 codes, and `--all` adds only `schema-field-undescribed`. `nuka tend
  --fail-on` refuses each of the three removed codes by name, exit 2, with
  what to do instead. The refusal of an unknown code now ends with
  "`nuka tend --codes` lists every code." instead of listing the codes
  inline. docs/upgrading.md says what to change.
- **`nuka experimental webmcp-tools`, `experimental_callWebmcpTool`, and
  `nuka experimental mcp-tools` are gone.** No agent and no CI job used
  them, and an agent's MCP host already lists a server's tools. A step
  that wants a page's declared WebMCP tool can call
  `page.evaluate(() => navigator.modelContext...)` itself. The
  `WebmcpToolDescriptor` type goes with the function, and the hidden
  `nuka mcp-tools` stub that named the `experimental` spelling goes with
  the command. `nukadoko/mcp` (`connectMcpServer`, `callMcpTool`) stays.
  `nuka experimental` now holds `explore` only.

- **BREAKING: `nuka harvest` and the `recordStep` export are removed.**
  `harvest` printed a draft whose keywords were `*`, whose names were
  placeholders, and whose claims were blank. The agent that ran the `nuka
  do` sequence already knows each step and its args, and the claims are
  the part the draft could not supply. Write the scenario from the steps
  that ran, then run `nuka check`. `nuka harvest` now exits 2 and names
  docs/upgrading.md. `recordStep` existed so a Playwright Test spec could
  write step records for `harvest`; it goes with it, together with its
  `RecordStepOptions`, `StepExecution`, and `UnsupportedExternalFixtureError`
  exports. A spec calls the shared function directly instead, as
  docs/migration-playwright-test.md describes. `retention.adHocDays` stays,
  since `nuka do --use` still reads ad-hoc records across days. A step
  record that `recordStep` wrote keeps `kind: "external"` on disk until
  retention removes it. Breaking: see docs/upgrading.md.
- **BREAKING: live sessions are removed: `nuka session start`, `nuka session stop`, and `--idle-timeout`.**
  A live session held one `ctx` open in a detached process so `nuka do
  --session` could land on a world already partway through. A Playwright
  MCP server on the agent's host keeps a browser open across calls the
  same way, with no process, socket, or idle timeout of nukadoko's own, so
  the acceptance skill and llms.txt now send an agent there to explore a
  browser app whose state cannot be repeated: they say how to tell that
  the server is connected (its `browser_*` tools are listed), that a
  Claude Code host adds it with `claude mcp add playwright npx
  @playwright/mcp@latest`, and to write what was found as a scenario and
  run `nuka check`. `nuka session start` and `nuka session stop` exit 2
  and name `nuka do --session` and docs/upgrading.md (`{ error, do }` under
  `--json`). `nuka do --session <name>` and `nuka session list|clear` stay.
  With the daemon gone, a step record no longer carries
  `session_execution`, the session lock no longer has a `sock` field,
  `nuka do --session` no longer prints its "is not live" line, `nuka run`
  no longer reports a live session or skips retention for one, and `nuka
  clean` no longer refuses while a session lock is held. Breaking: see
  docs/upgrading.md.

### Packaging

- **The acceptance skill's worked examples run in CI, and a release that changes the skill scores one by hand.**
  Each example's project is now in the repository under
  `examples/acceptance/` (`cli`, `http-api`, `workflow`), outside the
  tarball; the Markdown under `skills/acceptance/references/examples/`
  still ships. `tests/skill-examples.test.ts` fails when a gherkin or ts
  block in that Markdown is not the whole content of one of the project's
  files, or when a feature file is not quoted. `npm run skill-examples`
  packs the checkout, installs the tarball into a copy of each project
  outside the repository, runs `nuka check`, `nuka run`, and `nuka tend`,
  and compares their output with the Markdown's transcripts: durations
  are masked, a finding line is compared up to its file, and a `...` line
  stands for any run of lines. CI's packed-tarball job and the publish
  workflow run it. `docs/releasing.md` gains a step: when `skills/`
  changed since the previous tag, an agent writes the scenarios for one
  example's ticket without that example's Markdown, and the result is
  scored against S1 to S12 in the release notes. The HTTP API example's
  `nuka run` transcript gains the `...` lines it had left out between
  scenarios.
- **A test keeps the tarball's agent-facing files shipped and their links live.**
  `tests/package-files.test.ts` reads `npm pack --dry-run --json` and fails
  when llms.txt, a skill file, or one of the docs an agent is pointed at is
  left out of the package, or when a relative link in llms.txt or a packed
  Markdown file lands outside the packed files. The two links from
  `docs/releasing.md` to the publish workflow are the named exception: that
  page is read from a checkout. `tests/docs-cli-names.test.ts` also fails
  when llms.txt stops naming a `nuka` command or any of its subcommands
  (`nuka session clear`, `nuka skill path`).

- **llms.txt is written for an agent that starts from an empty context, and the CLI points at it.**
  The file now opens with a one-paragraph summary, then says how to
  install (the config file name and its `.mts` case, the `.nukadoko/`
  state directory, what to commit), the loop in the order an agent runs
  it with the flags each call needs (`nuka do --args`, `nuka check
  --codes`, `nuka tend --fail-on` and `--all`, every `nuka run` flag), the
  other commands, the finding line and `--json` shape, links into the
  spec sections and the shipped docs, and the two generated code tables
  last. `nuka --help` ends with two lines naming
  `node_modules/nukadoko/llms.txt`. `nuka init` writes one more stderr
  line after a passing self-check, `next: read <path>, written for an
  agent: ...`, with the path relative to the project when the package is
  installed in it; stdout still lists only the paths init wrote. README
  "Skills for coding agents" and the acceptance skill name the file.

- **The VS Code extension moved to its own repository.**
  It is now developed at
  [meganemura/nukadoko-vscode](https://github.com/meganemura/nukadoko-vscode),
  with its history, and depends on the published nukadoko package. This
  repository no longer holds `vscode/` or its workflow. The npm package
  never shipped `vscode/`, so nothing a project installs changes, and the
  `nukadoko/matching` export the extension imports stays.

### Changed

- **`nuka scaffold --from` imports a producer by its `.js` name when the project's `tsc` would refuse the `.ts` name.**
  Scaffold now reads `tsconfig.json` and every file it extends, as
  `nuka init` does. When none of them sets `rewriteRelativeImportExtensions`
  or `allowImportingTsExtensions` to true, the import is
  `./run-greet.js` (`.mjs` for an `.mts` producer), which `tsc` accepts
  under any options and nuka's loader maps to the `.ts` file, and stderr
  gets one `note:` line naming the option for `.ts` names. Before, the
  scaffolded file failed the project's own `tsc` with TS5097 while
  `nuka check` said nothing. A project with no `tsconfig.json`, or one
  that sets either option, still gets the `.ts` name and no note.

- **A step file that imports a missing Playwright package is `playwright-missing`, and a step is reported once.**
  A step file with `import { expect } from "playwright/test"` in a
  project without `playwright` failed to import, and `nuka check`
  reported one `step-file-import-failed` per file with Node's "Did you
  mean to import playwright/test.js?" hint, which points at the wrong
  fix; the install line came only from the files that did load, once per
  feature line. Now the import failure of `playwright`,
  `playwright-core`, or `@playwright/test` from the step file itself is
  `playwright-missing` at that file, with the install line for that
  package and one message for every file, so the text output folds them
  into one group with one `do:` line (`--json` keeps one entry per file).
  The `playwright-missing` finding for a bound step is reported once per
  step, at the first line that binds it, as docs/spec.md already said.

- **A `returns` failure says what happened when zod's text does not.**
  A step that declares `returns` and whose `run` returns nothing used to
  fail with `returns validation failed: (root): Invalid input: expected
  object, received undefined`. It now reads `this step declares returns,
  but run returned nothing; return a value that matches returns, or
  delete returns if no later step reads from this one`. A key whose value
  is a Promise keeps zod's text and adds `<key> holds a Promise: await the
  call inside run`, since the harness awaits only what `run` itself
  returns. A key that is `undefined` because it was read off an unawaited
  Promise is not named, because nothing in the value shows that it was.
  **`nuka scaffold` writes the Given and When stub's `returns` line as a
  comment** (`// returns: z.object({ ... }),`), so a stub filled in with a
  body that returns nothing passes instead of failing on the empty
  schema, and one that returns keys is told to declare them. `--from` a
  producer that declares no `returns` is refused with `<step> declares no
  returns, so it has no key to chain; declare returns with "<key>" in
  <file>`, where it used to say the producer's returns is not a z.object.
- **`repeated-scenario-prefix` names the same opening on every run, and offers a process-scope fixture only for an opening that declares it writes nothing.**
  Within a family of nested openings the note named the one with the
  most measured time, so on a fast suite it named a different opening
  from run to run. It now names the opening that covers the most step
  executions (scenarios times shared steps), then the longer one, then
  the one that comes first in the feature files; `file` is that earliest
  feature file. Measured time still decides only the 2% floor and the
  numbers the note prints. The note also read every opening as one a
  `"process"`-scope fixture could hold, which broke scenarios where the
  opening writes state a later scenario reads. It now reads each shared
  step's `mutates` from its step record: when every shared step declares
  `mutates: false` it names the process-scope fixture; otherwise it names
  the first step that does not (a `mutates: true` step, a compat step, or
  a step with no step record) and says a process-scope fixture would
  share what it writes. The code, its fields, and its 2% floor are
  unchanged; its `--codes` description and `do:` line say the same.

- **The acceptance skill gains rules for a scenario that can be wrong, three worked examples, and a size budget.**
  `skills/acceptance/references/scenario-rules.md` holds twelve rules
  (S1 to S12), each with a weak form, a strong form, and a `Checked by:`
  line that names the `check` or `tend` code that enforces it or says
  `review`. `references/examples/` holds a CLI, an HTTP API, and a
  stateful workflow project, each with its ticket, feature, steps, the
  output of real `nuka check`, `nuka run`, and `nuka tend` runs, and a
  dated table of the decisions taken. `SKILL.md` is cut to 120 lines and
  every reference is kept to 200: `writing-steps.md` is split into
  `writing-steps.md`, `step-files.md`, `checking-steps.md`, and
  `parts.md`, and setup moves to `running.md`. Six places where the skill
  disagreed with the CLI are fixed: `node:assert/strict` is the assertion
  where Playwright is not installed; a Then whose values arrive through
  `from` returns nothing, as `nuka scaffold --then` writes it; the
  go-ahead before a `mutates: true` step depends on what the step reaches,
  so a program run in a scratch directory needs none; the
  `repeated-scenario-prefix` pointer to a process-scope fixture is
  reported with the case where it does not fit; producers are scaffolded
  before the steps that read `--from` them; and `/`, `(`, and `{` in a
  pattern are escaped. The skill also says how a lesson from a run grows
  into an example row, a rule, and a finding code. `tests/skill.test.ts`
  fails when `SKILL.md` passes 120 lines or a reference passes 200, and
  when a rule lacks one of its three lines or names a code nukadoko does
  not report.

- **`repeated-scenario-prefix` compares docstrings and tables, and stops at the first When.**
  It grouped steps by sentence text alone, so two scenarios whose steps
  took different docstrings counted as one opening, and the When an
  outline's rows share counted as setup. Two steps now share an opening
  only when their sentence and their docstring or table are the same, and
  an opening ends before the first When or Then. The note adds "The shared
  steps take the same docstring or table." when one is shared. The step
  positions come from the scanned feature files; a record whose scenario
  is no longer there with the same step texts is grouped by text as before.

- **`nuka run` writes its scenario records to stdout only when stdout is not a terminal, or under `--records`.**
  In a terminal, one JSON line per scenario sat between a person and the
  progress they were reading, and the README had to explain it away. The
  records are on disk either way, and the `scenarios` line on stderr names
  their directory. A pipe, a file, an agent's shell, and a CI log are not
  terminals, so they get the same NDJSON stream as before without asking.
  The new `--records` flag writes the stream to a terminal too, for a tool
  that drives `nuka run` through a pseudo-terminal. The rule holds under
  `--concurrency`; worker processes are always piped. `nuka do`'s step
  record on stdout is unchanged. Breaking for a pseudo-terminal driver
  that parses stdout: see docs/upgrading.md.
- **One word for each concept across the JSON nukadoko writes.**
  A step record that passed said `"status": "ok"` while its entry in the
  scenario record said `"passed"`, so an agent had to special-case one of
  them. Step records, scenario record hooks, and
  `nuka experimental explore --json`'s steps now say `"passed"`; a stored record that still says `"ok"` is read
  as `"passed"` by `nuka do --use` and the emitters. The
  exported type `StepRecordOk` is renamed `StepRecordPassed`. `nuka tend
  --json`'s summary keys are snake_case (`typed_steps`, `compat_steps`,
  `compat_step_names`, `scanned_feature_dirs`, `read_only_steps`), like
  every other document. `nuka describe` shows `from` as `{ step, key }`
  (or an array of them), the shape `nuka steps --json` already used,
  instead of a `"step.key"` string. Breaking: see docs/upgrading.md.
- **`nuka explore` is now `nuka experimental explore`, and the model API
  carries the `experimental_` prefix.** The functions are
  `experimental_defineModel`, `experimental_modelCommand`,
  `experimental_defineRelation`, and `experimental_relationEntry`; the
  types (`Model`, `Relation`, `Draw`, and the rest) keep their names. The
  command, the functions, and the four `explore-*` findings now carry no
  stability promise: they can change or go in any release without a
  deprecation notice, and the word is at every call site. `nuka explore`
  exits 2 and names the new spelling. The flags, the output, and the
  findings are unchanged. Breaking: see docs/upgrading.md.
- **`undefined-step` names `nuka scaffold --feature <file>`.** The message
  ends with "run `nuka scaffold --feature <the line's feature file>` to
  add one" instead of "run `nuka scaffold <name>` to add one". The code,
  `file`, `line`, and the hint and unbound-step suffixes are unchanged.
  The `error.message` of an undefined step in a `nuka run --no-check`
  scenario record names the same command with the scenario's feature file.

- **The `playwright` peer range is `^1.61.1`, not the exact `1.61.1`.**
  npm refused (`ERESOLVE`) to install nukadoko beside any other Playwright,
  so a project on a later 1.x had to downgrade. The devDependency stays
  exact at 1.61.1, the version CI runs, and `playwright-missing` and the
  run-time install line still name it. `npm run pack-check` now installs the
  tarball beside Playwright 1.64.0 and runs `nuka init`, `nuka check`,
  `nuka run`, and `tsc` with `skipLibCheck: false` there.

- **`nuka scaffold` refuses to write when a parent directory has the config.**
  A step file written below the directory that holds the config is not
  one that config reads. The refusal names the directory and the relative
  path to the config, exits 2, and writes nothing. Without a
  parent config, `scaffold` writes as before and prints the stderr line.

- **A command that refuses names the next command, and a `--json` command refuses in JSON.**
  A command that stopped before it had anything to report (an unknown
  flag, an invalid config, a missing target, an unknown step, a
  `--fail-on` code `nuka tend` does not know, a session another process holds)
  wrote prose on stderr and nothing on stdout, even under `--json`. Every
  such refusal now goes through one shape. Under `--json`, stdout carries
  one line, `{ "schema_version": 1, "error": "<message>", "do":
  "<command>" }`, and stderr carries nothing. `schema_version` comes
  first, as in every other JSON document. `nuka run --json` refuses the
  same way, and so does `nuka describe`, which has no text form, so its
  refusal moves from stderr to stdout. Without `--json`, stderr keeps the
  message and adds a `do: <command>` line. `do` is the next command when one is known
  (`nuka steps`, an `npm install -D -E` line, `nuka check <file>`), and
  the command's own `--help` otherwise. Exit codes are unchanged here. Breaking for a script that reads a `--json`
  refusal from stderr: see docs/upgrading.md.

- **Exit 2 means the command refused and nothing ran; exit 1 means it ran and is red.**
  Every command used to exit 0 or 1, so 1 meant both "the suite is red"
  and "nothing ran", and a CI step could tell them apart only by parsing
  stderr. Exit 1 now means a `nuka check` error, a failed scenario, a
  failed `nuka do` step, `import_failures` on `nuka steps` or `nuka
  describe`, a `nuka tend --fail-on` hit, a failed `nuka experimental
  explore` run, or a failure while the command ran (a session file that
  could not be removed). Exit 2 is every refusal: an
  unknown flag or command, a config that does not load, a missing
  target, a `:line` on `nuka check`, a bad numeric flag, a missing peer
  dependency, `nuka init` or `nuka scaffold` refusing to write, an unknown
  `--fail-on` code, an unknown step, and `nuka run` stopped by the errors
  `nuka check` reports. docs/spec.md gains "Streams and exit codes" (what
  each command writes to stdout and stderr, and the codes) and a table of
  a step record's `error.kind` values under "Records"; llms.txt gains the
  same section. Breaking for a script that tests `== 1`: see
  docs/upgrading.md.

### Fixed

- **`nuka init` names the `package.json` condition that made it write `nukadoko.config.mts`.**
  The notice said every project without `"type": "module"` reads `.ts`
  as CommonJS. With no `"type"`, Node loads such a file with a
  `MODULE_TYPELESS_PACKAGE_JSON` warning instead. The notice now says
  `"type": "commonjs"` when the project says so, and otherwise names the
  warning and the `"type": "module"` that removes it. The migration guides
  and the step-files reference say the same.
- **A failed step's line and its `used` line name a crashed Node program's error.**
  Node writes where an uncaught error was thrown, that source line, and a
  line of carets before the error itself, so both lines read
  `node:internal/modules/cjs/loader:1568` for a missing build or an
  uncaught throw. They now skip exactly that header and show the
  `Error: ...` line after it, keeping any text before the location; any
  other text keeps its first line.
- **`nuka scaffold --pattern` and `--description` take a value that starts with a dash.**
  The parser read a word such as `-` or `-x` after the flag as a flag of
  its own, so `nuka scaffold dash --pattern -` refused with
  `Unknown argument: -` before scaffold could read the pattern. Each of
  the two flags now takes the next word as its value, whatever it starts
  with, as `getopt_long` does for a required value, so `--pattern --then`
  is the pattern `--then`. `--pattern=<value>` keeps quotes that wrap the
  value, as the spaced form always did, where it used to drop them. A
  flag given no value at the end of the line refuses with
  `Not enough arguments following: pattern` (exit 2) instead of
  `the pattern is empty`.

- **docs/upgrading.md no longer tells a reader to run a `nuka clean` flag this release refuses.**
  The `run.json` note said `nuka clean --records` removes old runs, while
  the same section said `--records` exits 2; it now names `nuka clean`,
  which also removes the cache and the export. The older sections a
  project upgrading from 0.14.x reads on the same day say where their
  `nuka clean --records`, `--export`, `nuka accept`, and `--fail-on` exit
  codes changed since, and "How to upgrade, every time" says that the
  newest section wins. A docs test fails when the newest section names a
  removed command or flag in a bullet that does not say it is removed.

- **docs/spec.md no longer lists a `rationale` key in the `nuka tend --json` summary.**
  The key went away with `defineStep`'s `rationale` option; the summary
  keeps `describe` as its one `{ declared, total }` count. The acceptance
  skill now also says what to add when `nuka check` warns
  `scenario-without-then`.

- **The remaining duration bounds in the test suite are gone.** This
  changes the test suite only. The compat step timeout test in
  `tests/compat-execution.test.ts` holds its step on a promise only the
  test settles, as the other compat timeout tests already do, and the
  done-callback test drops its 10 second bound, since the run returning at
  all is the claim. `tests/do-fixture-use-contract.test.ts` drops its 10
  second per-test budget and checks that the error names the fixture's own
  150ms timeout. `tests/poll.test.ts` waits on each poll without a time
  limit, checks that an invalid option ends the poll before `fn` runs, and
  measures `waitedMs` on a fake clock. `tests/post-navigation-read.test.ts`
  compares the reported gap with the one the step record measured, and
  `tests/compat-negative-timeout.test.ts` holds its step forever instead of
  bounding how long the call took. `tests/run-fixture-bag.test.ts` and
  `tests/compat-parameter-type-transformer.test.ts` load the command module
  in a `beforeAll`, so the first test no longer pays for that import inside
  its own timeout.

- **Tests that a loaded machine failed now assert an ordering or an event instead of a duration.**
  This changes the test suite only. The compat timeout tests in
  `tests/compat-run-scope.test.ts` held their slow step or hook on a sleep
  and bounded how long the run took. The step now waits on a promise only
  the test settles, so the run returning at all, with the step still held,
  shows the timeout cut it off. The bare `@serial` test in
  `tests/run-concurrency.test.ts` now has every scenario wait until all
  three have started, instead of comparing timestamps, and the
  `--concurrency 1` comparison no longer compares each step's measured
  duration. The spawned-process waits in
  `tests/run-fixture-signal-teardown.test.ts` and
  `tests/explore-fixture-scope.test.ts` drop their own 5 to 20 second
  deadlines: each waits for its event, fails at once if the child exits
  first, and leaves a hang to the test's timeout. The `nuka scaffold
  --pattern` text property gets the five-minute budget its sibling
  property already had, and, like it, turns off Hegel's TooSlow health
  check, which a loaded machine failed with only 4 cases done in its 30
  seconds.

- **Discovery, the `.feature` walk, and the oath walk follow symbolic links.**
  A step file, a feature, or a directory linked into `featuresDir` (a
  monorepo's shared steps, for example) used to be skipped with no report,
  so its steps turned up as `undefined-step` with a scaffold hint and its
  scenarios never ran. Each walk now follows a link and enters a directory
  once, so a link back up the tree does not loop. A link whose target is
  missing is passed on: `nuka check` reports a step file as
  `step-file-import-failed` and a feature as a parse error, each naming the
  link.

- **`nuka run` and `nuka check` select a file reached by two targets once.**
  Two targets that reached one file by different paths, such as a linked
  directory and the directory it points to, selected that file twice, so
  `nuka run` ran each of its scenarios twice. Target resolution now tells
  files apart by their real path, the same as discovery, and keeps the file
  under the first path reached. A `:line` selection through one path and a
  full-file selection through the other merge as they do for one path.

- **`nuka check` and `nuka tend` read a feature reached by two paths once.**
  A feature linked into `featuresDir` and also present under an
  `additionalFeatureDirs` entry was parsed twice, so each of its findings
  appeared twice, once per path. The walk now tells files apart by their
  real path and reports the file under the first path it reached, which is
  the one under `featuresDir`. An oath named twice through a link is one
  document the same way.

- **`nuka check` names a `.cts` step file as `step-file-unsupported-extension`, the same as a `.cjs` file.**
  A `.cts` file is CommonJS by extension, so discovery never imports it.
  Before, discovery skipped it without a word, and every step it defined
  turned up as `undefined-step` with a scaffold hint. The finding message
  now names the file's own extension. Discovery also skips a `.d.cts` type
  declaration, as it already skips `.d.ts` and `.d.mts`.
- **The Allure report places a step with no step record where the cucumber-messages stream does.**
  A skipped, undefined, or ambiguous step, or one refused before it began,
  has no time of its own. The Allure emitter put it at the wall-clock
  moment the runner appended it, which record.json never stores, while the
  messages emitter put it at the previous step's stop. One scenario record
  gave two timelines. Both emitters now place such a step zero-width at the
  previous step's stop, or at the scenario's `started_at` for the first
  step, through one shared function, so either report can be rebuilt from
  record.json alone.

- **A drafted scenario whose docstring holds the text `\"\"\"` reads back as written.**
  `nuka experimental explore` writes each docstring between `"""`
  fences, and @cucumber/gherkin turns the first `\"\"\"` on any line
  inside those fences into `"""`. A docstring value that held that text
  read back different, and its line was written with a comment saying
  so. The draft now fences such a docstring with backticks. A
  value that holds both `\"\"\"` and `` \`\`\` `` fits neither fence, and
  its line still gets the read-back comment.
- **The Playwright migration guide describes the peer range as it is.**
  docs/migration-playwright-test.md said nukadoko names one exact
  Playwright version, so a project on a later 1.x would read that it had
  to downgrade. The peer is the range `^1.61.1`, and the guide now says
  that npm refuses only a Playwright outside it.

- **A reader that closes stdout early no longer makes `nuka` print a Node stack.**
  `nuka check --codes | head -3` printed a 20-line `write EPIPE` stack on
  stderr, because nothing listened for errors on stdout. The CLI now
  ignores EPIPE on stdout and stderr and exits with the code the command
  already decided. Any other stream error still surfaces.

## 0.16.1 — 2026-10-17

### Fixed

- **A test helper no longer empties the shared `nukadoko` shim while another test imports it.**
  The release checks for 0.16.0 failed on `nuka init`'s `.gitignore`
  property test: the helper rewrote the shim's files in place, and a
  test that loaded a generated config in that moment read an empty
  module. The helper now leaves unchanged content alone and moves new
  content into place by rename. 0.16.0 never reached npm, so 0.16.1 is
  the first published version with the 0.16.0 changes below. The
  package's own code is the same as 0.16.0.

## 0.16.0 — 2026-10-17

### Added

- **`undefined-step` names the patterned steps no scanned feature line binds, and `pattern-unbound` carries the step file.**
  After a sentence or a pattern is renamed, one feature line is undefined
  and one step is unbound at the same time. `nuka check` used to say only
  "run `nuka scaffold <name>`", which writes a duplicate. Each
  `undefined-step` message now ends with `; patterned steps no scanned
  feature line binds:` and up to three steps in vocabulary order, each
  with its patterns and its root-relative file, then `and N more`. The set is judged on the
  directories `tend` scans (featuresDir, additionalFeatureDirs, oaths),
  also when a target selects fewer files: a step bound in a file the target
  left out is not unbound, and `nuka run`'s findings stay equal to `nuka
  check`'s for the same target. A project with no unbound patterned step
  keeps the message it had. `nuka tend`'s `pattern-unbound` note now sets
  `file` to the root-relative step file, in `--json` and in the text
  line's location column. Both commands read one list, so they name the same steps on the
  same files. Finding codes are unchanged.

- **`nuka scaffold <name> --description <text>` writes the step's description, and `nuka tend` notes one still at its TODO.**
  The text is written as a JSON string literal in place of
  `TODO: describe <name>`, and in place of `--command`'s own sentence
  when both are given. The flag is refused when given twice or empty.
  Without it, the TODO used to pass `nuka steps`, `nuka check`, `nuka
  tend`, and a green run with no word. `nuka tend` now reports
  `step-description-todo` in its default set, one note per typed step
  whose `description` begins with `TODO: describe`, with the step's file;
  `--fail-on step-description-todo` turns it into exit 1. It is a note,
  not a `check` finding, because the step runs. The README walkthrough
  passes `--description` to the Then step, and the acceptance skill says
  the CLI is run as `npx nuka` from the project that installed it.

- **`nuka check` reports a step that needs Playwright the project has not installed.**
  When a checked feature line binds a step whose fixtures build `page`,
  `context`, or `request`, directly or through `config.fixtures`, and
  `playwright` does not resolve from the installed nukadoko, `check` reports
  the error `playwright-missing` once per step, at the first line that binds
  it, with the same text the run throws: `ctx.request() in "When ..." needs
  "playwright", and this project has not installed it. Install the version
  nukadoko is tested against: npm install -D -E playwright@<version>`. So
  `nuka run` stops before any step runs, where it used to start and fail at
  the first such step. The check resolves the package and does not load it,
  and it resolves nothing when no bound step needs it. A `config.fixtures`
  entry named `request` that does not destructure `request` replaces the
  builtin and is not reported. A step that no checked line binds is not
  reported, so a run of a command-line scenario is not stopped by a browser
  step file beside it. `nuka run --no-check` keeps the run-time failure.
- **`nuka scaffold <name> --command [<entry point>]` writes the When step of a command-line program.**
  The step runs `runCommand(process.execPath, [cli, ...args], { cwd:
  scratch.dir() })` with the pattern's captures as argv (a capture that is
  not a string is passed as its text), and declares `returns` of
  `exitCode`, `stdout`, and `stderr`. So `nuka scaffold <then-step> --then
  --from <name>.stdout` (or `.exitCode`, `.stderr`) works right after it,
  with no hand edit in between. The flag's value is the entry point,
  written as `const cli = resolve("src/cli.ts")` (a JSON string literal,
  so a quote or a backslash in the path is escaped), so the walkthrough's
  When step needs no edit at all. A value that is not a regular file
  under the directory `nuka` runs in, a typo (`src/clli.ts`) or a
  directory (`src`), is refused with nothing written: `Refusing to
  scaffold: entry point "src/clli.ts" is not a file (looked at
  <absolute path>); ...`. Such a value used to pass `nuka check` and the
  When step, and surface as an empty `stdout` in the next step. When
  `--command` comes before the name, the parser takes the name as its
  value (`nuka scaffold --command run-y --pattern ...`); the refusal, or
  the missing-name error when no other word is left for the name, then
  adds `--command before the name takes the next word as its value
  ("run-y" here); write the name first, or give --command a value`.
  Without a value the line is
  `const cli = resolve("<TODO: the entry point>")`, and `run` throws
  `fill in the entry point: features/steps/<name>.ts:<line>` before it
  calls `runCommand` while that placeholder is there: `nuka check` still
  passes, because the file imports, but `nuka do` and `nuka run` fail by
  name at that step. Before, the step ran Node on a path that does not
  exist, passed with `exitCode: 1`, and the cause showed up only in the
  step record's `stderr` while the next step failed on an empty `stdout`.
  An args key named `Error` is refused in that form too, since the guard
  throws one. `--command` given twice is refused. `--command` with
  `--then` is refused with no file written, because a step that runs a
  program changes state. An args key that would hide a name the written
  body reads (`cli`, `runCommand`, `process`, `scratch`, `String`) is
  refused the same way.
- **A scaffolded stub names its args in the error it throws.** `run({},
  { name })` now throws `` `not implemented: run-greet; args
  ${JSON.stringify({ name })}` ``, so a project that compiles with
  `noUnusedParameters` accepts every scaffolded file as written, and the
  first failed run shows what the feature line bound. A stub with no args
  throws `not implemented: <name>` as before. An args key named `Error`,
  `JSON`, or `String`, which the stub's body reads, is now refused.
- **`nuka check [feature..]` takes the targets `nuka run` takes.**
  Several files, a directory walked for `.feature` files and the oaths
  configured under it, or both, selected by the same code `nuka run` uses,
  so the errors `nuka run <targets>` prints before executing are the errors
  `nuka check <targets>` reports, and a PR gate can name a directory. With
  no target, `nuka check` still checks featuresDir, additionalFeatureDirs,
  and every oath. `:line` is still refused, since check analyzes whole
  files. A selected file that does not parse stays a `feature-parse-error`
  finding beside the other files' findings. The `--json` report keeps its
  shape. A directory argument is no longer refused with "pass a .feature or
  .md file, or use nuka run for a directory". `nuka run` and `nuka check`
  now name a feature file that exists but cannot be read (permission
  denied) with the system error's own text instead of "Feature file not
  found".

- **`nuka scaffold <name> --from <step>.<key>` writes the chain to an earlier step.**
  Repeat the flag for each key. For each one, the scaffolded file imports
  the producer step's file (`./run-greet.js` for `run-greet.ts`, `.mjs` for
  an `.mts` file), adds an args field typed by the producer's own schema
  (`stdout: runGreet.returns.shape.stdout`, so the two cannot drift apart
  and the producer's `.describe()` text shows in `nuka describe`), adds the
  `from` entry, and names the key in `run`'s destructuring. This is the
  part of a Then step a person wrote by hand before, and it combines with
  `--pattern` and `--then`. Scaffold reads the producer through discovery,
  like `nuka steps`, and refuses with no file written when no typed step
  has that name, when the producer's `returns` is not a `z.object` or
  lacks the key (the refusal names the keys it has), when the value is not
  `<step>.<key>` with an identifier key, or when two `--from` values or a
  capture fill the same args key.
- **The README walks through an HTTP API project.** A new section, "An
  HTTP API", shows the config of a project whose server a fixture starts
  once per `nuka run` (`{ scope: "process" }`), the `StepFixtures`
  augmentation `tsc` needs for that fixture, and a When step that calls the
  server with `fetch`. It says that `ctx.request()` needs `playwright` and
  is what counts calls in `observed.http_reads` and `observed.http_writes`,
  and that a `fetch` call leaves both at 0. `tests/readme-api.test.ts`
  compiles the section's blocks under `tsc --strict` and `skipLibCheck:
  false` in a project without Playwright, checks that the compile fails
  without the augmentation while `nuka check` still passes, and runs the
  feature green. README.ja.md carries the same section.
- **The `StepFixtures` augmentation is written down.** "Declaring a
  fixture" in the acceptance skill's `fixtures.md`, "Fixtures" in
  docs/spec.md and docs/spec.ja.md, and the fixture paragraph of
  `writing-steps.md` now show `declare module "nukadoko" { interface
  StepFixtures { ... } }` and say that `tsc` needs it and `nuka check` does
  not. `docs/glossary.json` settles 拡張 for augmentation.
- **A failed step's lines name the step it read from whose program exited nonzero, with the first line of that program's stderr.**
  When a program under test fails to start (a missing build, a missing
  dependency, a `.js` import of a `.ts` file under `node`), the When step
  that ran it still passes, because an exit code is a result, and the Then
  step fails on an empty stdout with no word about why. `nuka run` now
  writes, between a failed step's error line and its `record` line, one
  line per `used` entry whose `result` has a number `exitCode` other than
  0 and a string `stderr` (the shape `runCommand` returns, checked
  structurally): `used    run-greet  exit 1  Error [ERR_MODULE_NOT_FOUND]:
  ...`, or `(no stderr)` when the program wrote nothing visible. The run
  summary's failure cell carries the same fact after the error. The text
  comes from the redacted step record. Nothing is written for an exit code
  of 0 or `null`, or for a result that is not a process result.

### Changed

- **`nuka scaffold --command <entry point>` refuses a TypeScript entry point that plain `node` cannot start.**
  The step runs the entry point with `node` itself, which strips types and
  does not rewrite a `./greet.js` specifier to the `./greet.ts` beside it.
  In a NodeNext project that imports with `.js` specifiers, the scaffold
  used to write a step whose run exited 1 with `ERR_MODULE_NOT_FOUND`
  before the program started. For an entry point ending in `.ts`, `.mts`,
  or `.cts`, scaffold now reads the entry file's own static `import` and
  `export ... from` lines (not type-only ones, not dynamic `import()`, not
  comments) and refuses, with nothing written, when a relative `.js`,
  `.mjs`, or `.cjs` target is absent and its `.ts`, `.mts`, or `.cts`
  sibling is present: `Refusing to scaffold: entry point "src/cli.ts"
  imports "./greet.js", which does not exist (src/greet.ts does); node
  runs a .ts file without rewriting that specifier, so the step would exit
  1 with ERR_MODULE_NOT_FOUND. Point --command at the built program (for
  example dist/cli.js, after npm run build), or import "./greet.ts" with
  "rewriteRelativeImportExtensions": true in tsconfig.json`. It is a
  refusal, not a warning beside a written file, because that file's only
  measured outcome is a red run, and `--command`'s other check on the
  value already refuses. Imports of imported files are not read, and a
  target that exists, or whose sibling is absent too, is not claimed. The
  README walkthrough says the step runs the entry point with `node` and
  that such a project points `--command` at the built program, with
  `"pretest:scenarios": "npm run build"`. The migration skill's
  `compatibility` line now says the CLI is run as `npx nuka` from a
  devDependency install, as the acceptance skill's does.

- **`step-file-import-failed` names the `.ts` file a missing `.js` import stands for.**
  A step file imports another as `./run-greet.js` for `run-greet.ts`, the
  way the scaffold writes it. When `run-greet.ts` was renamed or deleted,
  `nuka check` printed only Node's text, which names the absolute `.js`
  path that never existed. After that text it now appends `;
  features/steps/run-greet.js stands for features/steps/run-greet.ts,
  which does not exist; update the import in
  features/steps/output-says.ts`, with both paths relative to the project
  root. The loader's own mapping decides the file (`.js` to `.ts`, `.mjs`
  to `.mts`, `.cjs` to `.cts`). Nothing is appended when that file exists,
  for a path inside `node_modules`, or for a missing package. The finding
  code and `line` are unchanged.

- **`nuka scaffold --pattern` refuses a capture type the project does not register.**
  `{a:number}` used to be written as `a: z.unknown()`, and the next
  `nuka check` reported `unknown-parameter-type`, so `nuka run` refused to
  start; fixing the pattern in the step file then left `z.unknown()`
  behind. scaffold now reads the pattern against the registry `nuka check`
  builds (the built-in types, `config.parameterTypes`, and each compat
  `defineParameterType` in the step files) and refuses with nothing
  written: `Refusing to scaffold: the pattern names type "number", and
  this project registers none by that name; registered types: bigdecimal,
  biginteger, ..., word; did you mean {a:int} or {a:float}?`. The hint is
  for `number` only. A custom type the project does register is still
  written as `z.unknown()`. A config that fails to load is reported as
  such before the type is looked up. The step files are imported for
  this only when the pattern names a type the built-ins lack.
- **nukadoko runs tsx with its disk cache off.**
  tsx reads the whole index of its cache directory under the OS temp
  directory when it starts. That index is shared by every tsx user on the
  machine and only grows, while nukadoko transforms only the config and the
  step files. nukadoko now sets `TSX_DISABLE_CACHE=1` before it first loads
  tsx, so `nuka check`, `nuka run`, the `--concurrency` workers, and the
  `nuka session` daemon skip the read and write no cache entries. A value
  you set yourself is kept; tsx treats any non-empty value as "off", so set
  `TSX_DISABLE_CACHE=` (empty) to keep tsx's cache on. Measured on Node
  24.22 with a cache directory of 261k entries, against a one-feature
  project, 11 interleaved runs each, median wall clock before and after:
  `check` 1513 ms to 1320 ms, `run` 1649 ms to 1486 ms. No command, flag,
  or output changes.
- **A command loads only its own modules, and `nuka run` imports each step file once.**
  Each command's module now loads when that command runs, so `nuka
  --version` and `nuka --help` no longer load the run engine, the report
  emitters, the compat layer, or the MCP client: 51 modules instead of
  459. `nuka run` used to import every step file twice, once for the check
  and once to execute; it now executes the modules the check imported, so
  a step file's module-scope code runs once per run (with or without
  `--no-check`), and the second copy of nukadoko that each import pulled
  in is gone. On a one-scenario project with two step files, `nuka run`
  loads 832 modules instead of 1101 and imports a step file 2 times
  instead of 4; `nuka check` loads 728 instead of 885. Measured on Node 24.22 against a
  one-feature, two-step-file project, 15 interleaved runs each, median
  wall clock before and after: `--version` 349 ms to 100 ms, `--help` 336
  ms to 106 ms, `check` 1283 ms to 1221 ms, `run` 1687 ms to 1461 ms, `run
  --no-check` 1448 ms to 1395 ms. What is left on `run` is module loading
  and the TypeScript transform of the step files and the config. No
  command, flag, or output changes.
- **`playwright` is an optional peer dependency, so a project that never opens a browser installs no browser stack.**
  `playwright` moves from `dependencies` to `peerDependencies` at the same
  exact version (1.61.1), marked optional; `npm install -D nukadoko` no
  longer brings in `playwright` or `playwright-core`. nukadoko loads it
  when a `page`, `context`, or `request` fixture is first built, and when
  `nuka experimental webmcp-tools` launches its browser, never when a
  command starts, so `nuka init`, `nuka scaffold`, `nuka check`, and a run
  of steps that use none of them work without it. When it is missing, the
  step that asked fails with one line: `ctx.page() in "<step>" needs
  "playwright", and this project has not installed it. Install the version
  nukadoko is tested against: npm install -D -E playwright@1.61.1`
  (`ctx.request()` for a request step). Only Node's own
  `ERR_MODULE_NOT_FOUND` for `playwright` itself gets that message; any
  other load failure keeps its own error. Type declarations still name
  Playwright's types through `import type`, and the build puts a `//
  @ts-ignore` line before each of those imports in the shipped `.d.ts`
  files, since declaration emit drops one written in the source. Without
  the package those types become `any` whatever `skipLibCheck` says, so a
  project's own `tsc` passes under a strict tsconfig with `skipLibCheck:
  false`; with it installed, `page` is Playwright's `Page` as before.
  Breaking: a project with browser or HTTP
  steps adds `playwright` to its own devDependencies, and npm refuses to
  install nukadoko beside a different `playwright` version
  (docs/upgrading.md).
- **`nuka init` adds the steps and the config to `tsconfig.json`'s `include` itself.**
  It used to print a line naming the entries and leave the edit to a
  person, the one hand edit of a config file left in the walkthrough. Now,
  when the `include` array of `tsconfig.json` leaves out
  `<featuresDir>/**/*` or the config file, `init` appends the missing
  entries in the array's own layout (one per line, or on the same line,
  with the same indentation and line endings), changes no other byte, and
  prints `tsconfig.json` on stdout with the other written paths. This holds
  for the JSONC dialect `tsc --init` writes too: comments stay where they
  are (a comment that ends the last element's line stays on that line),
  a comment holding `[` or `"include"` does not move the edit, and an
  array that ends in a trailing comma keeps one after the new last entry.
  The stderr line that named the entries for a file with comments is gone.
  A tsconfig with no `include` of its own (TypeScript's default, or one
  inherited through `extends`), one whose `include` already covers both
  paths, and one that does not parse are left alone with nothing printed,
  as before.
- **`nuka init` recognizes an existing ignore line for `.nukadoko`, and says when it keeps another `test:scenarios` script.**
  `init` compared whole `.gitignore` lines, so a project that already
  ignored `.nukadoko` (no slash) got a second line, `.nukadoko/`. A line
  that names the state directory with or without a leading `/`, a trailing
  `/`, or a trailing `/**` now counts, and `.gitignore` is left
  byte-identical; a negated line or any other glob does not count. When
  `package.json` already has a `test:scenarios` script that is not `nuka
  run`, `init` still leaves it as it is and now prints one stderr line:
  `package.json already has a test:scenarios script ("cucumber-js"); nuka
  init left it as it is, so run "nuka run" directly or point that script
  at it`. A script that already is `nuka run` gets no line.
- **`nuka run` performs the static check first, and runs `featuresDir` with no target.**
  Before it executes anything, `nuka run` now reports what `nuka check`
  reports for the scenarios it selected: every project-wide finding, plus
  the scenario-level findings for the scenarios it is about to execute (a
  `:line` target narrows only that part). When one is an error it prints
  the errors on stderr in `nuka check`'s own format, then `nuka run did not
  start: nuka check reports <n> errors for these scenarios. Fix them, or
  pass --no-check to run anyway.`, writes no record, and exits 1. Warnings
  are not printed and do not stop a run. `--no-check` skips the check.
  `nuka run` with no target runs `featuresDir` instead of exiting 1, and
  `nuka init` writes `"test:scenarios": "nuka run"` instead of `"nuka
  check && nuka run <featuresDir>"`. Before this, an undefined step, a
  mutating step in Then position, or a `from` binding out of order was
  caught only when a second command was chained in front of the run,
  which every adopter wrote by hand. Breaking: a feature `nuka check`
  rejects no longer runs, and a run-scope error such as `duplicate-pattern`
  now stops every run; see docs/upgrading.md. `nuka check` stays for a
  seconds-long gate and for `additionalFeatureDirs`.
- **`nuka tend` reports only structural rot by default.** The two
  declaration notes, `step-rationale-missing` and
  `schema-field-undescribed`, are left out of text and `--json` output
  unless `--all` is given or `--fail-on` names the code. A fresh project
  got only these notes, one or two per step, and teams wrote placeholder
  rationale strings to quiet them. The `declared:` summary line still
  counts both and, when notes were left out, adds `(nuka tend --all names
  each one)`. Unused declarations, unbound steps, stale fixtures, and every
  other finding are reported as before. Breaking for a script that reads
  either code from plain `nuka tend --json`: add `--all`
  (`docs/upgrading.md`).
- **`nuka scaffold` no longer writes a commented-out `rationale` line.**
  The template's comment pointed at the note `nuka tend` no longer prints
  by default.
- **The acceptance skill drops `nuka tend` from the per-pull-request
  loop.** It runs as the scheduled CI job (`docs/ci.md`); an agent runs it
  when asked.
- **`nuka --help` groups its commands, the everyday loop first.** The flat
  list of fifteen commands is now four groups: Everyday (`init`,
  `scaffold`, `check`, `run`, `steps`, `describe`), Exploring (`do`,
  `session`, `harvest`, `explore`), Upkeep (`tend`, `clean`, `skill`), and
  Experimental. yargs has no grouping for commands, so the top-level list
  is rendered from one table in `src/cli/help-groups.ts`; each command's
  own `nuka <command> --help` keeps its description.
- **`nuka mcp-tools` moved to `nuka experimental mcp-tools`.** Listing
  another MCP server's tools is not part of the everyday loop, and the top
  level now shows only what a newcomer needs. The old spelling exits 1 and
  names the new one. `docs/upgrading.md` has the one-line change.
- **The README starts with a CLI walkthrough.** After Install, "Beside your
  unit tests" adds one scenario to a CLI project: `nuka init`, a When step
  scaffolded and filled in with `runCommand` and `scratch`, a Then step
  scaffolded with `--then --from run-greet.stdout`, a two-line feature,
  `npm run test:scenarios`, what a failure prints on stderr and in the run
  summary, the CI line, and what to commit. Every output block is from a
  real run of the packed tarball, and a test runs the walkthrough's own
  commands and files in a scratch project. "More" links the rest; the
  install details moved to "Setup details". `README.ja.md` and the
  acceptance skill follow: the skill's loop opens with its four everyday
  steps, and its browser and session warnings apply only when a step needs
  `page` or the loop reaches `session`.
- **examples/todo/README.md matches 0.15.** Its prerequisites no longer
  describe nukadoko as unpublished: from a checkout, `npm install` and
  `npm run build` at the root, then `npx nuka` from the example. Part 1
  now sets `features/explore` aside together with `complete-todo.ts`,
  since the model imports that step and `nuka check` would otherwise
  report the failed import instead of the missing step. Its scaffold step
  is `nuka scaffold complete-todo --pattern "..."`, and the check output,
  the scaffolded file, and the implemented step it shows are what the CLI
  prints and the example ships today; `tests/examples-todo.test.ts` runs
  the commands and compares.

### Fixed

- **A project with `declaration: true` compiles a step that declares no `returns`.**
  The package entry now exports `DefaultReturns` and `StepRunResult`, the
  two names `defineStep`'s signature reaches that it did not export. A
  step's `.d.ts` is inferred from `defineStep`, so in a project that emits
  declarations (what `tsc --init` writes, and every library and every
  `composite` workspace) every `--then` step, every plain stub, and every
  hand-written step without `returns` failed `tsc` with TS2742 or TS2883:
  the inferred type could not be named without a path into
  `node_modules/nukadoko/dist/step/define-step.js`. It is now written as
  `import("nukadoko").DefaultReturns`. The declarations test compiles each
  shape `nuka scaffold` writes and the config `nuka init` writes under
  `declaration`, `declarationMap`, and `composite`, and `npm run
  pack-check` does the same against the packed tarball.

## 0.15.0 — 2026-10-16

### Added

- **`runCommand` runs a command-line program and records it on the step record.**
  `import { runCommand } from "nukadoko"` takes `(command, args, { cwd, env,
  input, timeout })` and resolves to `{ exitCode, signal, stdout, stderr }`.
  A nonzero exit resolves like any other; it rejects only when the program
  cannot start or `timeout` stopped it. Projects that test a CLI each kept
  their own `spawnSync` wrapper, and the step record could not show that a
  process ran. Now each call inside a step's `run`, a part, or a compat
  step adds `{ command, cwd, exit_code, duration_ms }` (with `signal` or
  `timed_out` when they apply) to the step record's `observed.processes`, in
  call order. The field is absent when no process ran, and the command is
  redacted like the rest of the record. It is an import, not a fixture, and
  a call outside a step records nothing.
- **`nuka run` says on stderr why a step failed and how to rerun the scenario.**
  A failed step's `FAIL` line is now followed by the first line of its
  error message (terminal color codes removed) and the path of its step
  record (`record  <stateDir>/records/steps/<id>`; a step that never began
  has no step record and gets the error line only). After the summary, each
  `failed` line is followed by `rerun  nuka run <feature>:<line>`, with
  `--env <name>` when the run was given one. `--quiet` keeps a failed
  step's lines and the rerun lines, and still drops every other progress
  line; under `--concurrency` the worker's failed step lines reach the
  parent's stderr under `--quiet` too. Before this, the error existed only
  in the stdout NDJSON, so a CI log said `FAIL` and never why. stdout is
  unchanged.
- **A step may omit `returns`, and `nuka scaffold` takes `--pattern` and `--then`.**
  Every assertion step in every adopting project repeated
  `returns: z.object({})`, `return {}`, and `mutates: false`. `returns` now
  defaults to an empty object schema, and a `run` that returns nothing is
  recorded as `{}`. A declared `returns` keeps its meaning, and so does the
  type check on a `from` that names a key the producer cannot return.
  `nuka scaffold <name> --pattern "<text>"` writes the pattern and one args
  field per `{key:type}` capture (the schema of the value a built-in type
  produces, `z.unknown()` for a custom one), and refuses a pattern
  `nuka check` would refuse in any project: an unnamed or repeated capture,
  an unterminated `{`, an empty pattern, or a cucumber-expressions syntax
  error. `--then` writes `mutates: false` and no `returns`, so the file
  passes `nuka check` under a Then line once `run` is filled. The template
  itself is shorter: one comment line per lesson. `mutates` still defaults
  to `true`. A one-parameter `run(args)` was considered and not added:
  `run({ page })` already means a step that needs `page` and no args, and
  TypeScript cannot type one parameter as either. Instead, `nuka check`'s
  unknown-fixture message names the fix when the unknown name is one of the
  step's own args keys: `run({}, { sum })`.
- **`scratch` is a builtin fixture: temporary directories removed when the scenario ends.**
  Projects that ran filesystem scenarios each declared the same fixture in
  `nukadoko.config.ts`, with a `StepFixtures` augmentation, so a first
  config started as a fixture lesson. A step now destructures `{ scratch }`
  with `defineConfig({})`. `scratch.dir(prefix?)` creates an empty directory
  under the OS temporary directory; `scratch.copy(source)` copies a
  directory or a file (relative to the project root) into a new one. Every
  directory is removed when the scenario ends, pass or fail (for `nuka do`,
  when the execution ends; in a live session, when the session ends). The
  step record lists each path under the new `evidence.scratch` field, and
  `nuka steps --json` lists `scratch` under `needs`. A prefix that holds a
  path separator throws `InvalidScratchPrefixError`.
  Not breaking: a project fixture named `scratch` still replaces the
  builtin at run time, and its own `StepFixtures` declaration still
  compiles and still wins. `scratch` is not a member of `StepFixtures`; a
  step's `run` now receives `FixtureBag`, which is `StepFixtures` plus each
  replaceable builtin (`ReplaceableFixtures`) the project did not declare.
  `FixtureBag`, `ReplaceableFixtures`, and `Scratch` are exported types, and
  `InvalidScratchPrefixError` is exported for `instanceof`.
- **`nuka run` writes a Markdown run summary for the person reviewing the run.**
  Every run that runs at least one pickle writes
  `<stateDir>/records/runs/<run_id>/summary.md`, appends the same Markdown
  to the file `$GITHUB_STEP_SUMMARY` names when that is set (GitHub Actions
  sets it, so the job summary shows the run with no configuration), and
  writes it to `--summary <path>` when given, replacing that file. It
  starts with `<!-- nukadoko:run -->` so a CI step can update a pull
  request comment in place. It holds the run's verdict and counts; the
  short commit sha and whether the tree had uncommitted changes; the
  environment, target version, browsers, nukadoko version, run id, and
  times; one table per feature with each scenario record's status,
  duration, and, when it failed, the failing step or hook, the first line
  of its error, the last command it ran through `runCommand` that did not
  exit 0, and the record path; the "Declared vs observed" section; and the `nuka run <feature>:<line>` rerun command
  for each failed scenario. Under `--concurrency` the parent writes one
  summary for the whole run. The output-location lines gain a `summary`
  row. A summary that cannot be written is a stderr warning and never
  changes the exit code; a setup failure writes none. Before this, nothing
  a person could read came out of CI except the stderr tail.
- **A test checks the names the docs give for commands, flags, finding codes, and headings.**
  `tests/docs-cli-names.test.ts` reads README.md, README.ja.md, llms.txt,
  `docs/`, and `skills/`. Every `nuka ...` must name a command and flags the
  CLI has, every code in a registered family must be a `nuka check` or
  `nuka tend` code, and every quoted heading must exist in the file it points
  at. The spec's CLI summary must list every command and flag. Each of these
  drifted before with no test failing.
- **`nuka explore <file>` runs a model or a relation.** A model builds
  each sequence from `draw.int` and `draw.pick` choices taken from one
  `--seed`, runs `--runs` sequences of at most `--length` request-only
  steps, and shrinks the first failure by deleting a step and then
  lowering a choice. Shrinking keeps an edit only when the sequence still
  fails the same way: the same failure kind, and for a `post` failure the
  same command. A process-scope fixture lasts the whole invocation, and
  SIGINT or SIGTERM tears fixtures down as under `nuka do`. `--json`
  prints one object on stdout with the verdict, the seed and counts, and
  on a failure each step's result, the failure kind and message, and the
  scenario. A step whose args take a table or a docstring prints one,
  through the renderer and read-back `nuka harvest` uses. A relation's
  source can be generated, from a function of `draw` or a model's
  commands; it then takes `--seed`, `--runs`, and `--length`, and a
  failing source is shrunk while the relation fails the same way.
  Shrinking also deletes two adjacent steps at once. A relation runs
  its source and its follow and calls `relate`. On a failure stdout gets
  the scenario to paste (two for a relation) and the command that reruns
  it. No step record is written, and nothing is added to a feature. A model's `args` now receives
  `(state, draw)`; a model written for `(state)` still compiles.
  `examples/todo/features/explore/add-model.ts` now adds and completes
  todos.
- **Models and relations are declarations `nuka check` can read.**
  `defineModel(initial).commands(...)` and `defineRelation` name steps by
  basename. `explore-unknown-step` reports a name that is not in the
  vocabulary. `explore-browser-step` reports a step that needs `page` or
  `context`. A request-only step is allowed. Check does not run the steps.
  `examples/todo/features/explore/` is the request-only case.
  `explore-empty-model` reports a model with no commands, whose every run
  passes. `explore-unseeded-random` reports a direct `Math.random` call in
  a command's `args`, `pre`, or `next`, or in a relation's drawn source,
  since the seed cannot replay or shrink that value. Check reads only the
  function's source text, so it stays silent for `crypto.random*` and for
  any binding outside the function, which it cannot see.
- **`nuka steps` and `nuka describe` show a step's declared `timeout`.**
  A step's own `defineStep({ timeout })` deadline was visible only in its
  source, so a reader could not tell which steps run under `stepTimeout`.
  Both `--json` outputs now carry `timeout` in milliseconds when the step
  declares one, and the `nuka steps` text names it on the step's first line
  (`timeout 30000ms`). A step without one shows nothing. The acceptance
  skill now names the typed-step deadline, how to change it, and how to read
  an `error.kind: "timeout"` failure.

### Changed

- **A version bump that lands on main now publishes the npm package.**
  `.github/workflows/publish.yml` runs on a push to `main` that changes
  `package.json`, publishes when no `v<version>` tag exists yet, and then
  creates that tag and the GitHub release on the published commit. Nobody
  pushes a `v*` tag by hand any more. The VS Code extension keeps its own
  `vscode-v*` tag flow.

### Fixed

- **A signal to `nuka run --concurrency` tears every worker down.** The
  parent had no SIGINT or SIGTERM handler. It died at once, with no
  summary, and its workers kept running with their fixtures open. The
  parent now forwards the first signal to every worker, each worker tears
  its fixtures down and exits, no further worker starts, and the parent
  prints the summary and exits with 128 plus the signal number, as at
  `--concurrency 1`. A second signal is forwarded too, and every process
  exits at once. Workers run in their own process group, so a terminal's
  Ctrl-C reaches them only through the parent. A worker whose parent ends
  without forwarding, from a SIGKILL or a killed process group, tears its
  fixtures down on its own, and one whose parent ends after forwarding
  finishes the teardown it started. A worker learns this when its IPC
  channel closes, and its stdin stays empty, so a step that reads stdin
  gets end of file at once. On Windows the parent does not forward,
  because each worker already receives the console's Ctrl-C.
- **SIGHUP tears fixtures down like SIGINT and SIGTERM.** Closing the
  terminal or losing an ssh connection during `nuka run`, `nuka do`, or
  `nuka explore` ended the process with no fixture teardown.

- **Only records reach stdout when a hook, a fixture, or a late step
  writes there.** Text written to the process stdout went to stderr only
  while a step body ran. A Before or After hook, a BeforeAll or AfterAll, a
  fixture's setup or teardown, a World constructor, a step file while it
  loaded, and a step still running after its timeout wrote into the record
  stream. Under `nuka run` the text glued onto the next NDJSON record and
  the run still exited 0. Under `--concurrency 2` the parent read every
  worker line as unreadable and ended with no records and exit 1. `nuka
  run`, `nuka do`, `nuka explore`, and each worker now send every
  `console.log` and `process.stdout.write` to stderr for the whole
  invocation, and write their records through the stream they saved before
  that. A child process spawned with `stdio: "inherit"` still writes to
  stdout directly.

- **`nuka harvest` writes a docstring line that starts with three quotes
  so it reads back.** The line was written as a backslash and three
  quotes, which the Gherkin reader keeps as written, so the draft carried
  a "does not read back to the same args" comment and a pasted line ran
  with a stray backslash. Each quote now gets its own backslash, which
  the reader removes.

- **A live session records a step timeout as a timeout.** A step run
  through `nuka do --session` against a live session that outlived its
  deadline was recorded with `error.kind: "step_error"`, and the message
  named the session instead of the step. It now records `"timeout"` and
  names the step, as `nuka do` without a live session does. `nuka do`, a
  live session, and `nuka explore` now run a step through one function.
- **A `{biginteger}` capture no longer aborts `nuka run`.** A typed step
  that bound a `{biginteger}` capture to `z.bigint()`, or a compat step with
  a `{biginteger}` capture, stopped the whole run with
  "Do not know how to serialize a BigInt", because JSON has no bigint and
  the step record was never written. A record now stores a bigint as its
  decimal string, in `args`, in `result`, and anywhere else, for `nuka run`,
  `nuka do`, a live session, and the Allure and messages emitters. `nuka
  harvest` compares a read-back line in that same form, so a
  `{biginteger}` line reads back instead of being named as a mismatch.
  `nuka do`, in a live
  session too, turns the stored string back into a bigint where the
  step's `args` schema expects one, for a value `--use` reads from a
  record and for `--args` JSON, which cannot spell a bigint either; a
  Date in `--args` is read back from its ISO string the same way. This
  follows the schema's input side, so a string piped into
  `z.coerce.bigint()` or a string codec still gets the string, and a
  string that an option of a union already accepts is left as it is.
  `docs/migration.md` no longer lists this as a compat difference.

- **`defineParameterType({ preferForRegexpMatch })` picks the type for a RegExp group.**
  The option never reached the parameter type registry, so a RegExp group
  that two types matched failed the step with "matches multiple parameter
  types". cucumber-js 13.2.0 converts it with the preferred type, and
  `nuka run` now does too. `config.parameterTypes` does not take the key.
  Two types that prefer one regexp, or a type that prefers a built-in
  type's regexp such as `{int}`'s, are a `parameter-type-invalid` error in
  `nuka check` that names the file, and a setup failure in `nuka run`.
- **A RegExp step's transformed group gets the World and the awaited value.**
  In a compat RegExp pattern, a group converted by a `defineParameterType`
  transformer ran that transformer with `this` set to `null`, and an async
  transformer's Promise reached the step unawaited. A `{color}` string
  pattern already got the World and the resolved value, as cucumber-js
  13.2.0 gives both. A RegExp group is now resolved the same way.
- **`nuka tend` reads a `from`-filled arg's description from its producer.**
  An args field that `from` fills was reported as undescribed unless the
  consumer repeated the producer's `.describe()`. A six-step CLI scenario
  that chained a directory, a path, and a commit through `from` got 16 such
  notes out of 29 fields. The field now counts as described when every
  producer it names describes that `returns` field, in the
  `schema-field-undescribed` note and in the `declared:` summary. An
  undescribed producer field still leaves the consumer's field reported.

- **Four Japanese spec cross-references name a heading that exists.**
  `docs/spec.ja.md` cited 「手入れ」, 「The state directory」, and
  「Keyword semantics」, which are not its headings. They now cite
  「Tending(手入れ)」, 「State directory」, and 「キーワードの意味論」.
- **The migration docs list what compat still does differently from cucumber-js.**
  The migration skill said that whatever will not work fails loudly, and told
  an agent not to look for a list. Some differences do not fail: the suite
  runs and computes something else. docs/migration.md "Known limits" now lists
  each one, measured by running the same glue under cucumber-js 13.2.0 and
  `nuka run`: `AfterStep` order, a RegExp group's custom transformer,
  `result.message`, the default step timeout, and `table.raw()`. It also lists
  two that fail where cucumber-js passes. The skill and the spec say that
  import failures are loud and point at that list.
- **Every Japanese file holds one sentence per line.**
  The rule that a Japanese file holds one sentence per line had no check, and
  90 lines in README.ja.md and docs/*.ja.md held two or more sentences. Each
  is now split after its 。, with no change of wording. A test now fails on a
  line with two or more 。 outside a fenced code block. A table row is
  exempt, because Markdown cannot continue a row on the next line.
- **Retention and `nuka tend` share one newest-run rule.**
  Each command had its own copy, and they disagreed on a scenario record whose
  `started_at` does not parse. Retention ranked a run with no parsable start as
  the newest, so with `retention.runs: 1` it removed the newest real run in its
  place. Both now read the record as unreadable, as `nuka tend` already did: it belongs to no run, and
  retention removes it by age.
- **A failed export write no longer leaves its temp file behind.**
  The Allure writer and the messages emitter write each file to a hidden
  `.<name>.tmp-<pid>-<random>` file and rename it into place. When the write or
  the rename failed, the temp file stayed in the results directory for good. It
  is now removed before the error is reported.
- **Retention removes an older run's messages stream after `messages.output` moved.**
  Retention found a run's `messages.<run_id>.ndjson` by the name the current
  `messages.output` gives it, so a run written before the setting changed kept
  its stream forever. A run now lists its stream in its own
  `records/runs/<run_id>/exports` when the stream is created, and retention
  removes it from there. A run written by an earlier version is still found by
  the current name.
- **An absolute `allure.resultsDir` or `messages.output` is used as given.**
  `nuka run` joined the configured path under the project root, so
  `/tmp/out/messages.ndjson` was written to `<root>/tmp/out/messages.ndjson`
  while the output line named `/tmp/out`. The path is now resolved against
  the project root, as `nuka clean` already did: a relative path stays
  root-relative, and an absolute path is used as it is written.
- **A messages run file removed mid-run is no longer published as a fragment.**
  When `nuka clean` removed a run's own `messages.<run_id>.ndjson` while the run
  was still going, the next write created the file again, starting at a later
  envelope with no `meta`, and the end of the run copied that fragment onto
  `messages.output`. Only the start of a run now creates the file. A later write
  to a removed file fails with a warning, and the configured path keeps the
  previous complete stream.
- **Allure's Examples and Data table CSV attachments quote their cells.**
  A cell that held a comma, a quote, or a line break was written as is, so the
  attachment split it into extra columns or rows. Such a cell is now quoted per
  RFC 4180, with each quote inside it doubled.
- **A scenario whose step returns nothing keeps its Allure result.**
  A step with `returns: z.void()` records an undefined `result`. The Allure
  emitter tried to attach it as `result`, failed, and dropped the whole
  scenario from allure-results with only a stderr warning. A step that returns
  no value now gets no `result` attachment, and its scenario is written as usual.
- **Two records no longer share one record directory when their ids collide.**
  A step or scenario record id has four random characters per second, so a run
  with many steps could draw the same id twice. The second record then reused
  the first one's directory and overwrote its `record.json` without a warning.
  The record directory is now created exclusively, and a taken id is drawn again.
- **Retention no longer removes a run that is still writing, or the run applying it.**
  With two `nuka run` processes overlapping, the one that ended first ranked the
  other as older and removed its records mid-run, and a run that ended after a
  newer one removed itself. A run now writes `records/runs/<run_id>/complete.json`
  (its verdict and end time) as its last act. Retention removes a run without that
  file only once its newest record is older than `retention.adHocDays`, and a run
  never removes itself. A run written by an earlier version has no file, so it is
  kept until it is that old.
- **`ctx.call` accepts concurrent calls and nests them correctly.**
  `await Promise.all([call(a, {}), call(b, {})])` failed with a false
  "does not list it in its own parts" error, because one global frame stack made
  `call(b)` look like a call from inside `a`. The current frame now follows the
  async call chain, so each call is checked against the step that made it.
  Concurrent calls appear as siblings in `calls`, in start order.
- **The clean-tree check sees untracked files whatever `status.showUntrackedFiles` says.**
  With `status.showUntrackedFiles=no` in git config, `git status` hid untracked
  files, so a tree with new files read as clean in the scenario record's
  `git.clean`. The call now passes `--untracked-files=normal`.
- **`ctx.request()` logs a call that throws, and logs the URL that was requested.**
  A call that threw (a refused connection, `failOnStatusCode` on a 500) wrote no
  http.jsonl line although `observed` counted it, and `url` was the string the
  step passed, so a relative path, `params`, and a redirect were not visible.
  The line is now written whatever the outcome. `url` is the response URL
  (absolute, params applied, redirects followed), as a page entry's is.
  `declared_url` keeps the passed string when it differs. With no response,
  `status` is `0` and `error` holds the first line of the failure message. A
  failed append on this path no longer throws into the step; it is counted in
  `http_log_failed`, like a page line.
- **A page http.jsonl line that could not be written is counted on the step record.**
  The append failed silently (a missing directory, a full disk, a permission
  error), so `observed` counted the request while http.jsonl, `http_omitted`,
  and `page_events` all said nothing. The step record now carries
  `http_log_failed`, the number of lines lost, only when it is above zero. The
  step still does not fail on it.
- **A step can `await import()` a TypeScript file from its body.**
  Discovery removed its TypeScript loader before any step ran, so
  `await import("./lib/helper.js")` of a `.ts` file failed with "Cannot find
  module", which read like a missing file. `nuka run` (including its worker
  processes), `nuka do`, and the live session now keep the loader until the
  command ends. `nuka check` and `nuka tend` run no steps and still remove it
  when discovery returns.
- **`nuka tend --json` no longer puts a fixture name in `step`.**
  The `fixture-unused` and `fixture-touches-app` notes carried the fixture
  name in `step`, so selecting `step == "login"` mixed a fixture finding with
  a step finding of the same name. They now carry it in a new `fixture` field
  and leave `step` unset, as `nuka check` does for its fixture findings. This
  changes the `--json` shape of those two notes; docs/upgrading.md says how.
- **The spec no longer says `browser` is read only for `headless`.**
  The whole `browser` object reaches the engine's `launch`, so `args`,
  `executablePath`, and `slowMo` take effect. `docs/spec.md` and
  `docs/spec.ja.md` now say it is passed unchanged.
- **The CLI summary in `docs/spec.md` lists every finding `nuka check` and `nuka tend` report.**
  The `nuka check` entry lacked the part, serial-tag, parameter-type,
  capture-syntax, table/docstring, env-file, explore, and other findings that
  `nuka check --codes` prints. The `nuka tend` entry lacked
  `post-navigation-read` and `repeated-scenario-prefix`. Both entries now cover them, in the
  English and the Japanese spec.
- **The acceptance skill matches what `nuka check` and `nuka tend` print.**
  `writing-steps.md` said a line with a missing quote is reported as
  `undefined-step` "rather than naming the missing quotes", but check adds a
  hint with the rewritten line when exactly one pattern fits.
- **`nuka check` reports `capture-type-mismatch` for every capture that always fails args validation.**
  It used to compare only `{int}`/`{float}` with a string field and
  `{string}`/`{word}` with a number field. `{double}`, `{long}`, `{short}`, and
  `{byte}` against a string, `{word}` or `{int}` against a boolean, the
  anonymous `{key:}` against a number, and `{int}` against
  `z.string().transform(...)` all passed check and failed at run. check now maps
  each built-in capture to its JS type and compares it with the field's
  primitive, reading a pipe through its input side. A coerce, a union,
  `z.any()`, a preprocess, and a custom parameter type stay silent.
- **A table or docstring on a key of the wrong type is caught by `nuka check`.**
  A table is passed as `string[][]` and a docstring as a string. A table on
  a `z.string()` key, or a docstring on an array, number, boolean, or object
  key, passed `nuka check` and failed args validation at run. Check now
  reports it as `table-docstring-key-mismatch`. An array key with a table, a
  coercing schema, a pipe, a transform, and a union stay silent.
- **An `oaths` directory with no Markdown file is now reported.**
  `nuka check` stayed green when a named oath directory held no `.md`
  file (an empty directory, or files named `.MD`), while a missing path
  was `feature-parse-error`. It now reports `feature-parse-error` and
  says that only `.md` files are read. `nuka run` on such a directory
  said no `.feature` file was found; it now says no Markdown file was
  found.
- **A live session no longer drops a failed fixture teardown or a failed version probe.**
  `nuka session stop` discarded every teardown error, so it printed nothing
  and exited 0, while `nuka do` and `nuka run` warn. A failed environment
  `version` probe was dropped the same way. Stop now prints one `Warning:
  fixture "<name>" teardown failed` line per fixture, redacted, and still
  exits 0. Each `nuka do --session` prints the `nuka do` version probe
  warning. The wording now comes from one shared helper.
- **`tracked-secret-looking-key` no longer fires on a name that only contains the letters KEY.**
  The heuristic matched `_KEY` inside longer words, so `SEARCH_KEYWORD`,
  `MAX_KEYS_PER_PAGE`, and `DEFAULT_KEYBOARD_LAYOUT` got a warning. `KEY` now
  counts only as a whole underscore-delimited token (`KEY`, `API_KEY`,
  `KEY_ID`, `PUBLIC_KEY_URL`), as the code comment always said. `APIKEY` does
  not match. The secrets paragraph of `docs/spec.md` and `docs/spec.ja.md` now
  lists what `nuka check` prints (two warnings) and what `nuka tend` prints
  (the two unknown-key notes).
- **Three `nuka tend` messages now say what the code does.**
  `from-unused` said a `from` key could be filled by a capture or a
  table/docstring, but only a capture fills it. `pattern-unbound` said no
  line under `featuresDir` binds the step, but tend also scans
  `additionalFeatureDirs` and oaths, so it now says "the scanned
  directories". `import-failures-unseen` printed "1 step file ... are
  missing"; the verb now agrees with the count.
- **A line held up by a pattern that does not build is not called an undefined step.**
  A pattern that names an unregistered parameter type is reported once as
  `unknown-parameter-type`. Each line that pattern would have matched was
  also reported as `undefined-step`, with advice to scaffold a step that
  already exists. Such a line is now an `undefined-step-check-suppressed`
  warning that names the step. A line no step could match is still
  `undefined-step`.
- **`nuka tend` is faster on a project with many typed steps.**
  Tend matched every pickle step against every pattern, while `nuka check`
  already reused one result per distinct step text. Tend now uses the same
  per-text match. On 400 typed steps and 4000 scenarios of 5 lines, `nuka
  tend` went from 7.2s to 4.4s. Its output is unchanged.
- **`schema-field-undescribed` sees a description under any wrapper.**
  A field written `z.string().describe("x").nullable()` was reported as
  undescribed, and the `describe` count in the `nuka tend` summary was too
  low. Only `optional` and `default` were unwrapped. The check now also
  looks inside `nullable`, `nullish`, `readonly`, `catch`, `prefault`, and
  the input side of `.transform()` and `.pipe()`.
- **Concurrent first `ctx.page()` or `ctx.request()` calls share one launch.**
  Two calls made together, as in `Promise.all([this.openPage(), this.openPage()])`
  in compat glue, each saw no browser yet and launched their own. The second
  handle replaced the first, and nothing closed the first. The calls now wait
  on one in-flight launch and get the same object. A launch that fails is not
  kept: the next call tries again.
- **The Markdown oath parser reads an indented or tilde fence as narration, and keeps a heading's trailing `#`.**
  Only a backtick fence at column 0 opened a code block, so a fence inside
  a list item or a `~~~` fence turned every code line into a step. A fence
  now opens with three or more backticks or tildes at any indentation. It
  closes on a line of the same character, at least as long, with nothing
  after it. `## Learn C#` now names the scenario "Learn C#". A closing `#`
  sequence is stripped only after whitespace.
- **The `nuka check` escape hint sees a parameter type registered in compat code.**
  The hint that names a pattern whose bare `( )` or `/` keeps it from
  matching was built only from `config.parameterTypes`. A pattern that
  used a type from a compat `defineParameterType` got a plain
  `undefined-step` with no hint. The hint now uses the same registry as
  matching.
- **`nuka check` reports a finding on a Background or outline line once.**
  A Background line reaches the check once per scenario, and an outline
  line once per Examples row. Every finding about such a line except
  `undefined-step` repeated that many times, in the text output and in
  `--json`. A finding with the same code, file, line, step, and message is
  now reported once.
- `nuka harvest` refuses a repeated step record id before it prints a draft.
  The refusal names the repeated id once. One execution cannot become multiple steps.
- **Feature walks skip `node_modules` and dot-directories.**
  `walkFeatureFiles` entered both, so `featuresDir: "."` and `nuka run .`
  checked and ran `.feature` files from dependencies and from `.nukadoko`.
  The walk now skips `node_modules` and any directory whose name starts
  with `.` at every depth, the same directories step discovery skips. The
  skip reports nothing.
- **`nuka run`, `nuka do`, and `nuka harvest` name the step file that threw while being imported.**
  The message was Node's own text alone, so a project with many step files
  gave no way to tell which one threw. The file's path, relative to the
  project root, is now the start of that same message. `nuka check` and
  `nuka steps` already named the file.
- **A config that fails to import names the file and the cause.**
  The raw loader error did not say which config file failed. A syntax
  error in `nukadoko.config.mts` was reported against a `.ts` path. A
  CommonJS project's `nukadoko.config.ts` now also gets the same rename
  hint a `.ts` step file already gets.
- **`nuka check` reports done-callback compat glue.**
  A hook whose function declares more parameters than nukadoko passes, and
  a matched compat step whose function declares more parameters than the
  line's captures plus a table or docstring, used to pass `nuka check` and
  fail `nuka run`. The finding is `done-callback-arity`. A `"pending"` or
  `"skipped"` return is still only visible when the function runs.
- **A hook's `name` is metadata.** `Before({ name })`, `After({ name })`,
  `BeforeAll({ name })`, and `AfterAll({ name })` used to throw at
  registration, so the step file failed to import. The string is stored
  and used as the hook's title. `on` is still rejected. `AfterStep` still
  rejects `name`.
- **A compat World can receive `this.parameters`.**
  The constructor always received `{}`, so glue that read
  `this.parameters` (a cucumber.js profile's `worldParameters`, or
  `--world-parameters`) saw `undefined` until the value was used.
  Set the object on `worldParameters` in `nukadoko.config.ts`.
  The default is still `{}`. There is no command line flag for it.
- **`nuka session clear --env <typo>` and `nuka session stop <typo>` no longer succeed silently.**
  `session clear --env` of an environment the config does not define exits 1 and names it, unless session files are still left under that name.
  Those files are still cleared, the command exits 0, and stderr names the environment.
  `session stop` of a name that was never a session still exits 0, and stderr names the session and the environment.
- **A repeated singular flag is refused by name.**
  yargs collects a repeated string or number flag into an array.
  `nuka init --base-url http://a --base-url http://b` wrote that array
  into `baseURL` and left the generated files on disk. `--env a --env b`
  became the environment name `a,b`, and `--concurrency 2 --concurrency 3`
  became the value `2,3`. The parse now refuses the flag and writes
  nothing. `--use` and `--fail-on` stay repeatable.
- **`nuka session start --idle-timeout` refuses a delay the session cannot keep.**
  `abc`, `0`, a negative, and a value above 2147483 seconds used to start a
  session that stopped itself at once. Node clamps each of those timer
  delays to 1 ms. The command now refuses them before a process starts, and
  names the flag and the range.
- **An env file is read the way dotenv reads comments, quotes, escapes, and values that span lines.**
  A trailing `#` was part of the value. Quotes stayed in the value when a
  comment followed them. `\n` inside double quotes stayed as two characters.
  A quoted value that spanned lines was split, so a line inside it could
  become its own key, and a secret written that way was neither in `ctx.env`
  nor in the secret set. The separator is `=`. `nuka check` warns with
  `env-file-skipped-line` for a line that was not loaded. The finding names
  the file and the line, not the text. What an existing project has to
  change is in docs/upgrading.md.
- **A Date or URL in a step result is recorded as its JSON form.**
  `redact` walked every object with `Object.entries`. A Date and a URL
  have no enumerable properties, so the step record and the Allure
  attachment stored `{}`. `redact` now redacts whatever
  `toJSON()` returns, and still replaces a loaded secret in that text,
  including the percent-encoded spelling and the JSON-escaped spelling.
  A JSON number equal to a numeric secret stays a number.
- **Repeated config loads in one process stay at the cost of one load.**
  `loadConfig` went through tsx's `tsImport` on every call, and each call
  left a loader on the chain. `recordStep` loads the config once per step,
  so a long run got slower as it went. The parsed config is reused for the
  same project root while the config file keeps its name, mtime, and size,
  so a process that outlives an edit to the config still reads the edit.
- **A throwing compat World constructor fails that scenario.**
  The throw used to escape `nuka run` as a stack, so later scenarios never
  ran and the messages export was left unfinished. The scenario is now
  failed, stderr gets one setup line, the rest of the run continues, and
  the export is finalized.
- **`nuka check` names a broken config fixture, in fixture wording.**
  A `config.fixtures` function with a default value, a rest property, a
  bare parameter, or an unknown dependency was reported as a step's
  `run()`, and a default value was quoted after the transform had rewritten
  it (`undefined` became `void 0`). The finding now names the fixture and
  does not quote that rewritten text. A valid config fixture is unchanged.
- **An unreadable env file, or a directory named like one, is refused.**
  Both used to be treated as a missing file: `ctx.env` came back empty
  and the first `requireEnv` blamed the key. A path that is not on disk
  still contributes nothing. The refusal names the configured path and
  the errno. `ctx.env` and the secret set share one read.
- **A compat hook receives the fields cucumber-js passes.**
  `AfterStep` now gets `pickleStep` and `testStepId`. `After` and
  `AfterStep` get `result.duration`, and, when the step or scenario
  failed, `result.message` and `error`. A hook that logs
  `pickleStep.text` or `result.message` reads the step text and the
  failure text.
- **A step that writes to stdout no longer breaks `nuka do` or `nuka run`.**
  `console.log` and `process.stdout.write` from a typed step or a compat
  step are delivered on stderr while the step runs. `nuka do` stdout stays
  one JSON step record. `nuka run` stdout stays NDJSON, including the
  envelope stream a worker writes under `--concurrency`.
- **`nuka clean` refuses an export path that would delete the project or leave it.**
  `allure.resultsDir` or `messages.output` set to the project root, to a
  path outside the project, or to a parent of the state directory makes
  the command exit 1 and remove nothing, including on `--dry-run`. A
  results directory inside the project is still removed, unless that
  directory is a parent of the state directory.
- **`nuka describe` does not list a defaulted args key as required.**
  Args JSON Schema is the input a caller must supply, rendered from the
  same strict schema execution parses. A key with `.default(...)` is
  absent from `required`. A key without a default stays required.
  `returns` stays the output schema, where a defaulted key remains
  required because the value the step produced always includes it.
- **A throw from a command handler prints one stderr line.** The handler's
  message was already written and the exit code already set to 1, and the
  same rejection then left the process entry, so Node appended its
  uncaught-exception dump. That rejection is now caught after the report.
- **`nuka describe` reports a schema JSON Schema cannot represent.**
  When `args` or `returns` cannot be turned into JSON Schema, the command
  still prints the rest of the contract. That side is null, and
  `args_error` or `returns_error` names the step and why. The command
  exits 1. A schema that can be represented is unchanged.
- **A negative compat timeout means no timeout.** `setDefaultTimeout(-1)`
  and a step or hook `{ timeout: -1 }` failed every compat step at once,
  with "timed out after -1ms". cucumber-js arms a timer only when the value
  is zero or greater, and a negative value is how a suite turns the limit
  off. A positive timeout still applies. Zero still times out. A typed
  step's own timeout is unchanged.
- **A World subclass can assign `this.page` and `this.request`.**
  Both were getter-only, so the usual cucumber-js assignment threw in
  strict mode. The setter stores that value, and the getter returns it
  ahead of the page `openPage()` or `openRequest()` stored. The
  assignment stays unmeasured.
- **A config file with no default export, or a Promise as its default, is refused.**
  Both used to be read as `{}`, so `featuresDir`, `secrets.redact`, and
  every other key in the file were ignored. The error names the file. An
  object default, including `export default defineConfig({ ... })`, still
  loads.
- **`defineWorld` refuses `page` and `request`.** Declaring either used to
  pass `nuka check` and crash `nuka run` with `WorldNotOpenedError`, which
  blamed a missing `openPage()` or `openRequest()`. The import now fails.
  `nuka check` reports `step-file-import-failed`, and `nuka run` stops with
  the same message, which names the field. Assigning `this.page` or
  `this.request` on a World subclass is unchanged.
- **`connectMcpServer` stops the server it spawned when the handshake fails.**
  The rejection used to return while the child was still running, because
  the caller never received a client to close. The error names the command.
  A successful handshake still returns a live client for the caller to close.
- **`nuka check` does not report `capture-type-mismatch` for a schema that coerces.**
  A `{string}` bound to `z.coerce.number()`, and an `{int}` bound to
  `z.coerce.string()`, parse when the scenario runs. check used to exit 1
  on that project. A field that does not coerce is still a mismatch.
- **`defineStep` refuses a malformed definition when it is declared.**
  A step file that omitted `args` or `run` aborted `nuka check` with a
  TypeError that named no file. A `timeout` of `Infinity`, `0`, a negative
  number, `NaN`, or anything above 2147483647 was stored, and Node's timer
  clamped it to 1ms, so the step failed as a timeout. `defineStep` now
  throws `InvalidStepDefinitionError` for those shapes. `nuka check`
  reports the throw as `step-file-import-failed`. A valid step is unchanged.
- **Writes through `page.request` and `context.request` are measured.**
  A step that calls `page.request.delete` or `context.request.post` used to
  leave `observed.http_writes` at 0 and write no http.jsonl line, so a wrong
  `mutates: false` could not be checked against what ran. Those calls are
  now logged the same way as the `request` fixture (`via: "request"`). GET
  and HEAD stay reads. In-page `fetch` and navigation stay `via: "page"`.
- **`ctx.env` is a frozen copy, not the shared map.** A write in one step
  stayed visible to a later step and a later scenario, because every
  scenario received the same object. Assigning a property now throws, and
  a configured key still reads back as the loaded value.
- **A fixture whose setup times out still tears down if setup finishes late.**
  The scenario still fails, and the report still names the fixture and the
  phase. When the fixture then calls `use()`, that call resolves as
  `"failed"` and the teardown after it runs. A failure in that teardown is
  written to stderr.
- **A percent-encoded or JSON-escaped secret stayed in the record.**
  Redaction matched only the loaded text, so a query string that had
  already been percent-encoded, or a string that already held JSON,
  kept the secret. Both forms are now replaced with the same
  `{{secret.NAME}}` token. A JSON number equal to a numeric secret is
  left as a number, because matching it would rewrite ordinary counts
  and change the field's type. The digits are still removed where they
  appear as text.
- **SIGINT and SIGTERM during `nuka run` or `nuka do` still tear fixtures down.**
  The process used to take the default action and exit before any fixture
  teardown. The first signal tears down scenario scope, disposes the
  context, tears down process scope, and exits with 128 plus the signal
  number. `use()` receives `"failed"`. A second signal exits at once.
  A normal finish is unchanged.
- **Redaction leaves a token intact when a secret occurs inside it.**
  Replacing one secret wrote `{{secret.NAME}}`, and a later secret whose
  value was a piece of that token (`secret`, `TOKEN`, `API_`) rewrote it.
  A second redact nested the token again. Spellings are replaced in one
  pass, longest first, and an existing token is kept as itself.
- **`ctx.poll`'s `timeout` is a budget for the whole call.** An attempt
  that is still running when the budget ends times out, and a value that
  arrives later is not returned. A `fn` that never settles times out with
  the budget instead of holding the step open. `timeout` and `interval`
  must be finite and greater than zero. `NaN`, `Infinity`, zero, and a
  negative number throw `InvalidPollOptionsError` before the first attempt,
  instead of polling without end. Omitting either option still uses its
  default (30 seconds, 500 milliseconds).
- **A page request's http.jsonl line stays on the step that sent it.**
  The line was written when the response arrived, so a click that returned
  before its POST finished left the POST on the next step. `observed` had
  already counted the write on the step that sent it. The log path is now
  taken when the request starts.
- **`nuka check` names a bad feature argument for what it is.**
  A directory and an unreadable file used to print "feature file not
  found". It now tells you to pass a `.feature` or `.md` file,
  or to use `nuka run` for a directory, when the path is a directory. Any
  other read error keeps its own text. A path that is not there still
  reports a missing file.
- **`nuka describe` and `nuka do` name a missing features directory.**
  A project whose `featuresDir` is not on disk used to get `Unknown step`
  from both, the same misdiagnosis `nuka steps` already refuses. They now
  name the configured directory and the path they resolved, and still
  exit 1. A directory that exists and simply has no such step is
  unchanged.
- **The spec's "Records" section describes `session_execution` and the scenario record's `git`.**
  Both fields were written to records but defined nowhere in the spec. It now
  says that `session_execution` is an execution's 1-based position in a live
  session and is absent otherwise, and that `git` holds the commit and the
  cleanliness of the working tree when the run started. The Japanese spec
  matches.
- **`recordStep` names the real cause when a `use` id cannot be matched.**
  A `use` id recorded by `nuka do`, or by another process, names a step this
  process never ran through `recordStep`, so `recordStep` has no name for
  that `from` upstream. The refusal said the record's step was "not named by
  any of this step's `from` entries", which sent the reader to the `from`
  declaration. It now says the upstream has no name here and that `use`
  resolves only against a step recorded earlier in the same process.
- **The `recordStep` docs state its four limits.**
  The spec, the Playwright Test migration guide, and the migration skill did
  not say that `use` resolves only against a step the same process recorded
  through `recordStep`, that a `config.fixtures` entry is always refused, that
  no environment is selected and no read-only policy is enforced, or that no
  version probe runs. They now say all four. The Japanese files match.
- **The spec's CLI summary names every command and flag the CLI has.**
  It listed `nuka session list|clear` only, and left out `session start` and
  `session stop`, `check --codes` and `check --json`,
  `session list --json`, `session clear --env`, and `--env` and `--session`
  on `run` and `do`. It now lists them, with `--idle-timeout` and its default
  of 900 seconds. The acceptance skill names that default too. The Japanese
  spec matches.
- **The spec names fixtures, not `ctx` members, for typed steps.**
  Ten passages wrote `ctx.page()`, `ctx.request()`, `ctx.requireEnv`,
  `ctx.poll`, `ctx.section`, or `ctx.env`, although a typed step reaches each
  through its fixture bag. They now name the `page`, `request`,
  `requireEnv`, `poll`, `section`, and `env` fixtures, in the English and the
  Japanese spec and in the acceptance skill's maintenance reference.
- **`llms.txt` names the real commands.**
  It said `nuka skill` prints the skills directory (the command is `nuka skill
  path`) and described `nuka mcp-tools` as nukadoko's own tool list. The
  command lists the tools another MCP server declares over stdio, given after
  `--`. Both lines now say so.
- **Pointers to a missing spec heading now name "Compat steps (the migration door)".**
  Three CLI messages (the `nuka steps` compat entry, `nuka do`, and the live
  session) and two spec passages sent the reader to "What compat steps lack",
  a heading that no longer exists. They now cite the section that covers it,
  in the English and the Japanese spec.
- **The README and migration guide match the CLI on four points.**
  The README said no multi-attempt run ships (`nuka run --repeat` does that),
  explained the caret only for `0.0.x` (for `0.y.z` it pins the minor), said
  every non-GET call counts as a write (HEAD is a read, as in the step
  record), and said `nuka init` writes only `.nukadoko/` to `.gitignore` (it
  also writes `.env`, `.env.*`, and `!.env.example`). The migration guide had
  the same init claim. The Japanese files match.
- **The spec no longer claims shell completion, a silent unescaped `(`, or a daemon-free `session`.**
  It said typed step names and ids complete in the shell (the CLI has no
  completion), said `nuka check` passes a pattern with a bare `(` (it reports
  the feature line that would match if escaped, with a hint), said sessions
  use no daemon (`nuka session start` starts one). Each
  statement now matches the CLI, in the English and the Japanese spec.
- **The upgrading guide names the release that carried the 0.12.0 changes.**
  The heading "0.12.0 to the next release" stayed after 0.13.0 shipped those
  changes, so it read as still pending. It is now "0.12.0 to 0.13.0", in both
  languages. `docs/releasing.md` now has a step that renames the open
  "to the next release" heading to the version being released.
- **Four contributor and translation docs are corrected.**
  `CONTRIBUTING.md` said two tests name `firefox` in a config; five do.
  `docs/ci.ja.md` cited the spec heading "Sessions, environments, secrets",
  which the Japanese spec calls "Session、environment、secret".
  `README.ja.md` linked the English spec for step chaining and now links
  `docs/spec.ja.md`. The glossary's note and heading rules now cover every
  paired Japanese file, including the Playwright Test migration page.
- **Two comments in `src/record/types.ts` match the code and the spec.**
  The `timeout` error kind said only a compat step's own timeout produces it,
  but a typed step's `stepTimeout` deadline produces it too. The `observed`
  comment said run-time keyword enforcement and read-only environments act on
  the count, but they act on the declared `mutates`; the count is a measured
  fact beside it. Both comments now say that.

### Breaking

- **BREAKING: `nuka accept` and every sign-off finding are removed; the run summary replaces them.**
  No project kept the `*.feature.*.md` records `nuka accept` wrote, and
  the command required a clean tree, a run at HEAD, a whole-feature run,
  no sharding, a hand-written PR check, and a weekly tend job. Approving a
  pull request beside the run summary `nuka run` writes makes the same
  claim, bound to the commit by the forge. Removed: the `accept` command
  (`nuka accept <feature>` now fails as an unknown argument) and the
  `nuka tend` codes `feature-never-signed`, `signed-feature-unscanned`,
  `signoff-condition-mismatch`, `signoff-feature-changed`,
  `signoff-feature-missing`, `signoff-record-old-format`,
  `signoff-record-unreadable`, `signoff-result-invalid`, and
  `signoff-step-missing`. `nuka tend --fail-on` with one of those codes
  exits 1 before analyzing and names the run summary as the replacement.
  `nuka tend` no longer reads `*.feature.*.md` files, so old records are
  inert; every tend finding is now a note, so `nuka tend` exits 0 unless
  `--fail-on` fires, and `--json` keeps `errors` as an empty array. A
  `nuka run <feature>:<line>` notice now says the run summary covers only
  the selected scenarios instead of saying the run cannot be accepted.
  README, the spec ("Sign-off" becomes "Review"), the CI guide, the skills,
  `llms.txt`, and the package description now describe the run summary a
  pull request carries instead of sign-off. docs/upgrading.md says what to
  change.

- **`ctx.evidence.attach` and `ctx.evidence.path` no longer replace a harness file.**
  A name of `record.json`, `final.png`, `trace.zip`, or `http.jsonl` is
  refused with `ReservedEvidenceNameError`, including a spelling that
  differs only by case. Those files are what the harness writes in the
  same directory, and a step name that landed on one of them replaced it.
  Two other names that differ only by case are kept as two files, the same
  way two identical names already were: the second gets `-2` before the
  extension. A step that attached a harness file name has to pick a
  different one. See docs/upgrading.md.
- **The Allure and messages emitters are off until their config key is present.**
  `nuka run` wrote Allure results and two messages NDJSON files on every
  run, twelve files for one two-step scenario, and every early adopter
  deleted the Allure files `nuka init` wrote. `allure: {}` or `messages: {}` in `nukadoko.config.ts` now turns
  each on; `allure.resultsDir` and `messages.output` keep their meaning
  inside it, so a project that already set either changes nothing. The
  output-location lines on stderr name only an emitter that is on.
  Retention and `nuka clean --export` still remove what earlier runs wrote.
  See docs/upgrading.md.
- **`nuka init` sets up a CLI or API project and wires it into package.json.**
  It writes `nukadoko.config.ts` with one comment line, `features/steps/`,
  and `.nukadoko/` in `.gitignore`, then adds
  `"test:scenarios": "nuka check && nuka run features"` (the
  `--features-dir` value in place of `features`) to `package.json` scripts
  unless a script of that name exists, keeping the file's indentation.
  With no `package.json`, stderr says no script was added. When
  `tsconfig.json` has an `include` that leaves out the steps directory or
  the config file, one stderr line names the entries to add; a tsconfig
  with no `include` of its own, or one that does not parse, gets no line.
  `--allure` writes `allurerc.mjs`, creates the results directory, and puts
  `allure: {}` in the config; without it none of the three happen. `--env`
  adds `.env`, `.env.*`, and `!.env.example` to `.gitignore`, which used to
  happen every time. stdout still lists only the paths written.

## 0.14.1 — 2026-10-10

### Fixed

- **`nuka check` reports an outline whose boundary rows will not run.**
  A Scenario Outline or Scenario Template with no Examples table runs once
  with the placeholder text left in. An Examples table with a header and no
  body row produces no scenario at all. Both were silent.
  `outline-does-not-run` names the scenario and the line. A table with at
  least one row is unchanged. nukadoko does not generate the rows and does
  not run a property test.

## 0.14.0 — 2026-09-30

### Added

- **Markdown oaths are a second front beside Gherkin.**
  `oaths` in `nukadoko.config.ts` names Markdown files, or a directory of
  them, that compile into the same scenarios, bind the same typed steps,
  and show up in `nuka check` and `nuka run` with step records. A sentence
  no pattern matches is `undefined-step`. The default is `[]`. An explicit
  `.md` path is an oath even when it is not listed.
  `examples/todo/features/todo.md` is the worked example. What this slice
  reads, and what it leaves, is in docs/spec.md ("Markdown oaths").
- **`StepRecordBase` is exported.** `StepRecordOk` and `StepRecordFailed`
  both extend it, and it holds the fields every step record carries, but
  the type itself had no public name. Code that handles either kind of
  record can now name the shared part directly.

### Changed

- **`nuka check` matches each step line once instead of three times.**
  The undefined/ambiguous check, the `from` order check, and the
  unfillable-key check each scanned every pattern for the same line. They
  now share one result per distinct line text. On 1000 typed steps and
  10000 five-line scenarios, `nuka check` went from 10.0s to 5.6s. The
  findings are unchanged.

## 0.13.1 — 2026-09-23

### Fixed

- **A refused live-session request's idle-timer re-arm is checked on one clock.**
  The assertion slept in the test process, then checked that the daemon
  process was still alive. The daemon arms its timer when it finishes the
  refused request, before `nuka do` returns, and under CI load that gap
  exceeded the slack in a 1s timeout. The publish for `v0.13.0` failed the
  alive check after the refusal itself had succeeded. The assertion now
  runs the session core in-process and advances a fake clock, so the
  re-armed window and the timeout after it are both exact.

## 0.13.0 — 2026-09-23

### Changed

- **The acceptance and migration skills now open as short routes.**
  Each `SKILL.md` says when to use it, what not to do, and which file
  under `references/` holds the procedure for the step you are on.
  The prose-to-requirements stage moved to
  `skills/acceptance/references/from-prose.md`. The three migration
  starting points moved to `skills/migration/references/`. The commands
  are unchanged.

### Breaking

- **A typed step's own `run` now has a deadline: twenty minutes by
  default.** A step that never returns used to take the whole run with it.
  A project's CI hit its job limit six times in a row, about two and a half
  hours of runner time, because one step waited on a Playwright mouse call
  that carries no timeout of its own: 106 of 107 scenarios finished and the
  run never reached its summary. The step is now failed with
  `error.kind: "timeout"`, and the run continues to the next scenario and
  reaches its summary, naming which step ran out of time.

  `stepTimeout` in `nukadoko.config.ts` sets the limit for the project and
  `defineStep({ timeout })` overrides it for one step. There is no value
  meaning "no limit". The default is not a guess about step durations: it is
  the horizon this tool already had, 120 Allure heartbeat ticks of ten
  seconds, so one run has one horizon rather than two. It sits far above
  what steps take in practice, measured at a median of 66ms and a maximum of
  14s across 800 step records sampled from a real browser suite, with none
  over 30 seconds. A project with a legitimately longer step raises the
  number; `docs/upgrading.md` says how.

  Compat steps are deliberately not covered and still run unbounded unless
  their own glue declares `{ timeout }` or calls `setDefaultTimeout`, which
  is what keeps a migrating suite's slow step from failing purely from
  switching.

### Added

- **`src/index.ts` now exports 22 internal types by name.** `StepRecordOk.observed`
  held an `ObservedCounts` value, but a consumer could not import `ObservedCounts`
  from `nukadoko` to write a function parameter type over that field. Found by
  walking every type `index.ts` exports and listing each declaration it reached
  that `index.ts` itself did not export by name. No type's shape changed.

- **A `--concurrency <n>` run says which scenario a worker is running, not
  only which one finished.** The parent hears from a worker when a scenario
  ends, so the line naming a scenario used to arrive after it was over, and
  a hung scenario left a log whose last line named the one before it. A
  worker now announces each pickle as it begins, and the parent writes one
  line naming the worker, the feature and line, and the scenario. It carries
  no index, since the finishing line's number means "the Nth to finish" and
  one number should not mean two things in one log. `--quiet` suppresses
  both. A serial run is unchanged, its boundary line having always been
  written at the start. Reported by a project that recovered a hung
  scenario's name six times by diffing its CI log against a local run.

- **The acceptance skill's maintenance reference says not to delete an old
  record before re-taking one.** A record's name carries the commit it
  froze, so a fresh `nuka accept` writes a new file beside the old one.
  Deleting first makes the tree dirty and `accept` refuses: it sets an
  existing record aside when it checks for a dirty tree, but a deleted one
  cannot be read and so cannot be recognised as a record. Reported by a
  project whose `rm -f features/*.md` was refused, correctly, and then
  committed by the next command in the same `&&` chain.

## 0.12.0 — 2026-09-04

### Breaking

- **The acceptance record's name now starts with the whole feature file
  name, extension included:** `launcher.feature.2026-09-03-42a4e15.default.no-browser.md`
  rather than `launcher.2026-09-03-...`. A listing shows the record right
  after its feature; the old name sorted before it, since a digit sorts
  before `f`, and two records put two lines between a feature and its
  neighbour. Nothing reads a record by its name (tend and accept find
  records by frontmatter), so records already written keep working, and a
  glob on `<basename>.*.md` matches both forms. Reported from a suite
  reading its features directory by eye.

### Added

- **`nuka run --repeat <n>` runs every selected scenario `n` times in one
  invocation.** The whole selection runs once, then again, so a failure
  that depends on what ran before it meets the same neighbours on every
  pass. Each execution is its own scenario record under the one run_id,
  the summary counts executions, and a scenario that failed at least once
  gets a `repeat` line after the failed list, `<passed> of <n> passed`,
  with no verdict attached. Under `--concurrency`, each worker repeats its
  own files; a target naming one file still runs at 1. Asked for by a
  project that had chased a failure reproducing one time in three with
  shell loops of 12 and 14 `nuka run` invocations, which spread the
  evidence over that many run ids.

- **`nuka run` says before running when a step's pattern could not be
  built.** A pattern with an unnamed capture (`{state}` with no `:type`)
  or an unregistered parameter type matches nothing, so its line used to
  report as undefined with the same red an assertion failure gets, and
  nothing said which. The run now prints one warning per such step before
  the first scenario, naming the step, the pattern, the reason, and the
  `nuka check` code that reports it. A warning rather than a refusal: the
  broken step may be one no selected scenario uses.

- **`nuka accept` after a `--repeat` run embeds each scenario once, the
  last execution, and says the count.** Every execution in the accepted
  run was green (accept required that already); the record's Condition
  section gains `- repeat: each scenario ran n times in this run`, since
  green three times is a different claim from green once, and a reader
  gets the count without the other copies. `nuka tend`'s
  `repeated-scenario-prefix` counts a scenario once however many times it
  ran, rather than reading the repetition as a shared opening between "n
  scenarios" that are the same one.

- **`nuka tend --fail-on <code>` turns one note into a red exit for that
  invocation.** Repeatable or comma-separated. The finding stays a note in
  the output; only the exit code changes, and stderr says which code fired
  and how often. A code `tend` never reports is refused up front. This is
  what lets a PR job gate on `feature-never-signed` while `tend` stays
  non-blocking everywhere else, which a review of how a team would run the
  acceptance loop under deadline pressure found missing: the only way to
  notice an unsigned feature was a weekly note nobody had to read.

- **The acceptance record's Condition section states how many steps
  declared `mutates: false` and were measured making writes.** The list
  stays in the closing "Declared vs observed" section, since it is computed
  from the detail above it; the count is now up front, because a reviewer
  of a record with several scenarios may never reach the end, and the
  count is what says whether to.

- **The `repeated-scenario-prefix` note names where a lift goes.** It now
  ends by saying that the place to lift a shared opening into is a
  `"process"`-scope fixture, and that whether the scenarios can share what
  it builds depends on which of them write to that state, which the tool
  cannot see. The spec already said so; the note reaches a reader who
  never opens the spec.

### Fixed

- **A step can take one args key from `from` and the other from a table or
  docstring on the same line.** `nuka check` and `nuka run` counted the
  key a table or docstring fills among the keys a named capture had not
  consumed, and never subtracted the keys `from` declares, so a step with
  one key chained from an earlier step and one required docstring key was
  refused with `table-docstring-key-mismatch` ("2 args keys are left
  unconsumed") on both sides. Both now treat a `from` key as spoken for,
  the same way a captured key is, in the one binding rule check and run
  share; `from-unused` and `unfillable-required-key` read the same rule.
  Reported by a suite that had worked around it by making the chained key
  optional, which weakened the from-order check for that step.

## 0.11.0 — 2026-09-02

### Breaking

- **`nuka run` keeps the newest `retention.runs` runs (default 20) and
  removes every older one at the end of each run.** A run is every
  scenario record sharing one `run_id`, dated by its earliest `started_at`,
  the same rule `nuka accept` and `nuka tend` use to name the newest run.
  An older run loses its scenario records, the step records they cite, the
  export files listed in its own `.nukadoko/records/runs/<run_id>/exports`,
  and its messages stream. A record no retained run owns (a `nuka do` or
  `recordStep` record, a record whose run is gone, an unreadable scenario
  directory, a run that stopped before its first scenario finished) is
  removed once older than `retention.adHocDays` (default 7). Neither number
  has an "off" value. Retention is skipped, and says so, while a live
  session is up. The line it prints goes out under `--quiet` too.

  The measurement behind it: one project ran 202 times in four days and
  left 70,229 step records and a 19 GB state directory, with `nuka tend`
  taking 20 seconds to walk it, and nobody had noticed. The defaults are a
  judgment: at about 50 MB per run for that suite once attachments are
  hard links, 20 runs is about 1 GB, and fewer would lose the failure a
  person was chasing an hour ago on a suite run every few minutes.

  What this changes for a project already on nukadoko, including the
  one-time `nuka clean --export` for a results directory written before
  runs kept a manifest, is in `docs/upgrading.md`.

### Added

- **Each run records which export files it wrote**, under
  `.nukadoko/records/runs/<run_id>/exports`, one root-relative path per
  line, appended by whichever process wrote the file. This is what lets a
  run's Allure output leave with the run: an attachment's name is chosen by
  allure-js-commons and written into the result before the writer sees it,
  so a run cannot stamp its id into the name, and the parent of a
  `--concurrency` run never holds the names its workers chose.
  `nuka clean --records` removes these directories with the other records.

- **`nuka do --use`, `nuka harvest`, a live session's `do`, and
  `recordStep` say that a missing step record may have aged out**, naming
  the retention policy in force, rather than only "no such step record".

### Fixed

- **A trace zip or screenshot was stored twice, once under
  `records/steps/<id>/` and once as its Allure attachment.** The Allure
  writer copied every attachment into `allure-results/`; on the project
  above that was 9.0 GB of trace zips under `records/` and the same 9.0 GB
  again under `allure-results/`. The writer now hard-links the file, to the
  temp name first and then renamed, so the atomicity `allure watch`
  depends on holds as before; Allure opens the file by name and never
  writes to it, and the link keeps the bytes alive after `nuka clean
  --records` removes the original. A link that fails (another filesystem,
  or one without hard links) falls back to the copy it made before.

## 0.10.1 — 2026-09-02

### Fixed

- **A secret spelled inside an object key survived into a step record.**
  `redact` walked object values and copied every key through untouched, so
  a key carrying a secret reached the record verbatim while the same secret
  in a value was replaced. The function's own docstring said it redacts
  every string found anywhere inside the value, so the code contradicted
  the contract it published. Reachable through a step's own `returns` or
  `declared`, where keys come from user code rather than a type; the
  fixed-shape records were never affected, and a secret in a URL's query
  string was already redacted because the URL is a value.

  Keys now go through the same replacements values do. Two distinct keys
  can therefore redact to one string, and rather than let the second
  silently overwrite the first and drop a whole subtree, `redact` throws
  and names both keys. The shape that reaches it is one key already
  spelling `{{secret.TOKEN}}` as ordinary data beside a sibling holding the
  raw value that token stands for.

## 0.10.0 — 2026-08-30

### Added

- **`nuka run` accepts more than one feature target.** Each positional can
  name a file, a `file:line` selection, or a directory. The run deduplicates
  the selected files, sorts their repository-relative paths in byte order,
  and keeps one run_id, summary, exit code, messages stream, and Allure
  results tree for the full selection.

- **`nuka check` identifies an omitted pair of quotes for a string
  parameter.** When exactly one registered pattern explains the undefined
  line, the finding names that step and pattern and gives the rewritten
  Gherkin line.

- **`nuka run` names failed scenarios after its summary.** Each line gives
  the feature, line, and scenario name. Serial and concurrent runs print the
  lines, and `--quiet` keeps them.

- **`nuka tend` reports expensive scenario openings shared in the most
  recent run.** The `repeated-scenario-prefix` note names the shared steps,
  scenario count, measured time, and share of summed scenario time. It
  reports one depth per nested family and stays quiet below two scenarios
  or two percent.

- **`nuka run --concurrency <n>` runs more than one feature file at a
  time.** The default stays 1, where every scenario runs exactly as it did
  before. Above 1, the run hands whole feature files to `n` worker
  processes: each worker runs its own files through the same serial engine
  a `--concurrency 1` run uses, and the parent keeps one run_id, one
  summary, one exit code, one messages stream, and one Allure results
  tree. stdout still carries one scenario record per line, now in
  completion order rather than file order; the per-step and per-scenario
  progress lines on stderr are now held until their own scenario finishes,
  then written together, so lines from two scenarios never interleave. A
  file tagged `@nukadoko:serial` on its own `Feature:` line runs while no
  other file runs. `--session` drops concurrency to 1 and says so on stderr,
  since a session hands state from one scenario to the next; a target
  naming one feature file has nothing to distribute, so it also runs at 1.
  `nuka check` reports `serial-tag-on-scenario` when `@nukadoko:serial` is on a
  `Scenario:`/`Scenario Outline:` line instead, where it has no effect.
  `"process"`-scope fixtures and BeforeAll/AfterAll now run once per
  worker rather than once per invocation, which coincides with once per
  invocation at the default concurrency of 1: a worker is a process, and a
  `"process"`-scope fixture already meant "once per process."
- **A step that runs for minutes now shows what it is doing, in a live
  Allure report.** Between the snapshot written when a step ends and the
  one written when the next begins, a long step used to leave the report
  untouched, so a scenario that was working looked identical to one that
  had hung. The emitter now writes a snapshot every ten seconds while a
  step runs, drawing that step with no status, a `stop` that advances each
  tick, and its live activity as child steps one flat level deep. Two
  sources feed those children, and both carry words a person wrote: a
  `ctx.poll` call still retrying contributes `waiting for: <description>
  (attempt N)`, and each `ctx.section` label reached so far contributes
  `section: <label>`. Measured against a real run under Allure 3.14.3: a
  page left open on the scenario followed a 48-second poll through
  `attempt 20` to `attempt 80` with its clock moving 10s to 40s, on its own
  reloads, with no hand on the keyboard.

  When a running step has neither a poll nor a section to report, nothing
  is written. A tick that could only say how long the step has been running
  costs a whole-page reload to tell a reader what they can already see. The
  consequence to know: a step running with no poll and no section looks
  exactly like a step that has not started.

  The interval is ten seconds and is not configurable, since it answers how
  long a person waits before a live view reads as stalled, and that does not
  vary by project. One step stops after 120 ticks. A live child is redacted
  where it is built, unlike every other value on a snapshot, which arrives
  off a step record that was redacted when it was written.

  One cost, bounded by that cap: Allure ingests every snapshot as a retry,
  so the report a watch session builds lists one retry row per snapshot,
  and a heartbeat adds rows for time rather than for steps. A report
  generated afterward from a finished results directory carries none of
  them.

## 0.9.0 — 2026-08-27

### Changed

- **`nuka accept` narrows every step record it embeds down to the fields a
  step's own contract named.** A record used to carry `actions`,
  `page_events`, `sections`, `polls`, `declared`, `http_omitted`, and
  `truncated` as well; it now keeps `step_record_id`, `step`, `kind`,
  `status`, `args`, `result`, `error`, `used`, `mutates`, `observed`,
  `calls`, `fixtures`, `required_env`, `world`, `started_at`,
  `finished_at`, `environment`, `session`, `session_execution`,
  `scenario_record_id`, `run_id`, and `target_version`. A hook entry keeps
  `type`, `status`, `error`, and `step_index`. The measurement behind the
  cut: two scenarios covering 14 steps produced a 3,844-line record, and
  `actions` alone was 2,288 of those lines. A record that size gets
  gitignored, which leaves the sign-off out of the repository and out of
  review. What the dropped fields hold is evidence for diagnosing a
  failure, and `accept` freezes a green run only, so the run a record
  freezes never had that failure to diagnose. Every dropped field still
  lands on the step record under `.nukadoko/`. The narrowing works as an
  allowlist, so a field the step record gains later stays out until it is
  named, and the record states once, near the top, every key it dropped.
- **Each scenario in a record now carries a summary table**: `step`,
  `status`, `ms`, `mutates`, `reads`, `writes`. With the embedded JSON
  this narrow, the table is the surface a reviewer reads.
- **`nuka tend`'s `post-navigation-read` note now reads step records under
  `.nukadoko/records/steps/`, rather than a committed sign-off record.**
  The note needs a step's own `actions`, and a step record carrying none
  is silently out of scope, so leaving the note where it was would have
  retired it without saying so. Reading the tool's own step records also
  widens what the note covers: a step nobody has signed off already has a
  step record from the run that exercised it. A project has nothing to do
  about this; run a feature again to get the note back for its steps.

### Fixed

- **`__waitInfo__` no longer lands among a step's own `actions`.**
  Playwright's own client library opens an internal console, weberror, and
  requestfailed watch on every BrowserContext, and that watch's
  before/after pair skips the check a real API call passes before being
  recorded, so it reached `trace.trace` under the method name
  `__waitInfo__` carrying no selector, url, or expression of its own. A
  step record listed it, and an Allure report drew it as a bare,
  meaningless step name. It is dropped when the trace is parsed rather
  than when a report is drawn, since it was never a call the step made.
- **A live Allure report could show an arbitrary stage of a running
  scenario, rather than its newest one.** Allure picks the canonical result
  among files sharing one `retryHash` by the greatest `start`, and falls
  back to ingest order when two of them tie. Every progress snapshot of a
  scenario carried one identical `start`, so that fallback decided the
  outcome, and the directory read `allure generate` uses sorts by file name
  and then reads concurrently, which leaves its ingest order unrelated to
  write order. Seven snapshots of a seven-step scenario, captured mid-run
  and replayed against that path, gave a canonical result showing 0 of the
  7 steps resolved when ingested in reverse write order, and 4 of the 7 in
  the alphabetical order that path itself uses. Each snapshot now takes a
  `start` one millisecond above the snapshot before it, the first one
  `stepCount + 2` milliseconds below the scenario start, so the greatest
  `start` alone picks the canonical result and the real result still
  outranks every snapshot. One limit stays and lives upstream: a scenario
  detail page opened during `allure watch` pins the routing id it opened
  with and keeps showing that snapshot, so a fresh page load is what
  reaches the newest one (docs/spec.md "Allure emitter").
- **A scenario detail page opened during `allure watch` now follows the run
  instead of freezing on the step it opened with.** A detail page's route
  is a hash of the result's own uuid, and a reload keeps the URL fragment,
  so a fresh uuid per snapshot left every open page pinned to whatever had
  landed when it opened. Every snapshot of one scenario now shares one
  uuid, generated when the scenario starts, and arrives under a fresh
  `<uuid>-<sequence>-progress-result.json` name, which is what the watcher
  needs to see it at all: Allure reads a result's uuid from the JSON body,
  never off the file name. Measured against a real run under 3.14.3, a
  page left open moved 0/7 through 6/7 across eight of its own reloads,
  where the same page on the previous scheme read 0/7 on all eight; the
  scenario list stayed populated throughout, polled every 50ms; and the
  watch process grew roughly a third as much over 250 snapshots. Two
  limits stay, both measured: that page never reaches the real result,
  which lands on a route of its own, and it tops out one step short,
  because a scenario's last snapshot is written and swept inside the 300ms
  the watcher waits between polls.

## 0.8.0 — 2026-08-26

### Added

- **A CommonJS project (no `"type": "module"` in `package.json`) can now
  use nukadoko.** `nuka init` now writes `nukadoko.config.mts` there
  instead of `nukadoko.config.ts`, and says on stderr that step files need
  the same `.mts` extension; `nukadoko.config.mts` joins
  `nukadoko.config.ts` as a name `nuka check`/`nuka do`/`nuka run`/`nuka
  steps` all resolve, and the two existing at once is refused rather than
  silently picking one. Before this, the only way in was switching the
  whole project to `"type": "module"`, which this door exists specifically
  to avoid asking for. `nuka scaffold` writes `.mts` in such a project
  too, so nothing generates a file the same project then cannot read.
  Where a `.ts` step file does fail to import there, every command that
  reports it (`check`, `steps`, `describe`, `run`, `do`) names the cause:
  Node's own `Cannot find module` message stands for a file that is
  plainly present, so alone it reads as missing rather than as misread.
- **`nuka check --codes` lists every finding code `nuka check` can
  produce, each with a one-line description.** `nuka check --json` only
  ever reported the current project's own findings, never a catalog of
  what the checker knows how to find at all, so a claim the README made
  about `--json` answering "what can this catch" had no command behind
  it. `--codes --json` returns the same catalog as a sorted array; plain
  `--codes` prints one tab-separated line per code. The registry backing
  it (`src/check/codes.ts`) is also what `CheckIssue.code`'s type is now
  derived from, so a code that isn't registered there fails to compile
  rather than silently drifting out of the list.
- **`nukadoko` re-exports zod's `z`, so `import { defineStep, z } from
  "nukadoko"` is the only import a step file needs.** A step file that
  imported `zod` directly still worked under npm, which hoists a
  dependency's own dependencies to a project's top-level `node_modules`,
  but not under a package manager that keeps them nested where the
  dependency declared them; `zod` was never a step file's own dependency
  to import in the first place. `nuka scaffold`'s generated template
  follows the same shape.

### Changed

- **Allure output now follows the allure-cucumberjs scenario structure.**
  Each pickle produces one scenario result with Gherkin entries in
  `steps[]`. The former step results, separate `Scenario: ` result,
  `parentSuite` and `suite` labels, and `nukadoko.grain` label are removed.
  Results now use `feature`, `package`, and `tag` labels plus `titlePath`.
  Examples cells are visible parameters. Data tables and doc strings are
  attachments, and scenario evidence attaches directly to the result.
  Live reports still update after each step through temporary progress
  snapshots, which nukadoko removes when the scenario finishes.

- **`nuka init`'s generated `nukadoko.config.ts` (or `.mts`) points at
  where the rest of its own keys are documented.** A bare
  `defineConfig({})` gave no hint that `baseURL`, `environments`, and
  everything else `defineConfig` accepts are all listed in one place; the
  generated file now carries a one-line comment naming that place
  (docs/spec.md's config key table), and, when neither `--base-url` nor
  `--features-dir` filled the object, two of the keys most projects reach
  for first, `baseURL` and `environments`, commented out as a starting
  point.
- **`nuka scaffold`'s generated step template shows a commented-out
  `pattern` line.** The template already omitted `pattern` on purpose (a
  scaffolded step defaults to CLI-only vocabulary), but the generated file
  gave no way to tell that apart from a field simply left unwritten. The
  commented line now says, in the file itself, that `pattern` binds the
  step to a feature line and is unnecessary for a step only ever called by
  name.

### Fixed

- **`nuka session start` no longer refuses in a deep project.** Its own
  unix socket used to live under this project's own `stateDir`
  (`cache/sessions/<env>/<name>.sock`), so a worktree, a monorepo package,
  or any nested checkout deep enough pushed that path over this platform's
  own limit on a socket path, and a live session could not start at all —
  with no workaround that actually helped, since the fixed part of that
  path alone already used up most of the budget. The socket now lives in
  its own directory under the OS's own temp directory instead, picked at
  random and unrelated to this project's own path, so its length no longer
  depends on where a project sits; the daemon's own lock file names the
  real path once it exists, and every other command that needs to reach a
  live session reads it from there.
- **`nuka harvest` no longer writes raw ANSI escape codes into a draft's
  comments.** A failed step record's own error message can carry a
  terminal's own color codes (Playwright's dim/reset styling around a
  "Call log:" line, for one); those reached the assembled `.feature` file
  unchanged, since nothing stripped them before they were written to a
  comment. They are stripped now, wherever an external message lands in
  the draft; the words around them are unchanged.
- **`nuka tend`'s `post-navigation-read` note no longer repeats the same
  fact once per accepted record.** A Background step runs in every
  scenario, so a suite with two dozen scenarios used to produce two dozen
  identical notes for that one step. Every note that shares the same
  step, the same navigation call, and the same call right after it is now
  one note, naming how many step records it happened in and the gap's own
  range, with one example record's path rather than every one of them.

## 0.7.0 — 2026-08-22

### Breaking

- **An args key a step's schema does not declare is refused now, not
  silently dropped.** `nuka describe` already publishes an object `args`
  schema as JSON Schema with `additionalProperties: false`; the runtime
  used to strip an extra key instead of rejecting it, since a zod object's
  own default parse mode for an unrecognized key is "strip", so the
  published contract forbade something the engine still allowed, and that
  key then reached the step record it produced. Every path that turns a
  step's `args` into a validated value now parses against that same
  closed shape: `nuka do`, `nuka do --session <live>`, `nuka run`,
  `recordStep`, and the `call` fixture a part is invoked
  through. A key `from` or `--use` fills is never flagged, since either
  can only ever name a key the step itself declared. A successful step
  record's own `args` is the validated value now too, so a key filled by
  the schema's own `.default(...)` appears in it even when the caller
  never typed it; a failed record keeps exactly what was given. A part's
  own `CallEntry.args` stays raw on both outcomes deliberately: what
  changed here is what gets accepted, not what gets written down. See
  [docs/upgrading.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/upgrading.md) for what a project already
  relying on the old behavior needs to check.

### Added

- **A second door, for a suite written against Playwright Test rather
  than cucumber-js.** The first door works by swapping an import, and a
  Playwright suite has none to swap. This one shares the implementation
  instead: an operation moves into a plain function over Playwright's own
  objects, and both the spec and a typed step's `run` call it. Neither
  runner loads the other's files, so reversing it means deleting the
  feature files and the steps, after which the suite is untouched because
  nothing it uses ever knew nukadoko existed. The contract goes in that
  same shared file, since `args` and `returns` are plain zod schemas, so
  one definition serves both homes and they cannot drift into disagreeing
  about a shape. Both trees can live in one repository either side by
  side or with `featuresDir` nested inside the directory the specs
  already live in, and the two ways to get the placement wrong are both
  caught: a spec inside `featuresDir` fails to import and `nuka check`
  names it, and a step file named like a spec becomes a second step with
  the same pattern, reported as `ambiguous-step`.
- **`recordStep`, so an existing suite can migrate by running rather
  than by rewriting.** Sharing an implementation still left a Playwright
  run producing no step record, because the executor that writes one is
  not in that home. Calling this from a spec runs the step against that
  spec's own `request`, enforces its schemas, and writes a step record
  where `nuka do`'s records land, so the journeys a suite already encodes
  become drafts through `nuka harvest`. A step record gained `kind:
  "external"` for it, a third answer to how an execution came about,
  which `harvest` accepts and which cannot be mistaken for something a
  person typed. The injected request context is logged and redacted like
  any other and never disposed, and a step whose fixtures reach for a
  browser is refused before any record exists unless the call passes a
  `page` as well (see the next entry).
- **`recordStep` takes a `page` and a `use` list.** A real
  Playwright suite is written around the browser, so taking only
  `request` would have missed most of what this exists for; the context
  comes from `page.context()` rather than being accepted separately.
  Evidence listeners attach to a context the caller owns, so they are
  removed again when the execution ends. `use` means what `nuka do --use`
  means and is resolved by the same code: without it, a spec that passes
  the previous result in a variable records no chain, and the harvested
  draft carries a value that was true exactly once, which passes against
  a server that still remembers it and fails against a fresh one. An
  external record is narrower than a `nuka run` one by design: no trace,
  no screenshot, no `http.jsonl` for page traffic, since Playwright
  already produced all three.
- **A selftest scenario drives one shared implementation three ways**, a
  real `playwright test`, a real `nuka run` and a real `nuka do`, and
  checks that a step record carries the value the shared helper returned.
  That last assertion is the one that would catch the sharing having
  quietly become two implementations that happen to agree.
- **`nuka clean`, since nothing before it ever deleted what a run
  writes.** Five runs leave five runs' worth of step and scenario records
  (`records/steps/<id>/`, `records/scenarios/<id>/`), and one run that
  opens a browser leaves megabytes of trace beside them. It deletes
  `records/`, `cache/sessions/<env>/`, and `export/` under the state
  directory, selectively (`--records`/`--cache`/`--export`, or all three
  when none is given) or as a `--dry-run` preview that reports exactly
  the plan the real run acts on. It refuses the whole command, not only
  the cache, while any session in any environment is live, since that
  process is still writing records and can still emit exports, the same
  rule `nuka session clear` already applied to a live lock, generalized
  here to every category. Allure's own `allure-history.jsonl` is never a
  target: it is the one artifact here that cannot be produced again by
  running the suite.
- **`nuka tend` gains `feature-never-signed`, for a feature no
  acceptance record has ever named.** The three existing sign-off
  findings all started from a record that already exists and asked
  whether it had gone stale; none asked whether a feature was signed at
  all, which is the quiet way sign-off actually fails, since nothing
  looks for a pull request missing a file. It is a note, not an error: a
  feature still being drafted has no sign-off yet, and accepting comes
  after checking and running, so flagging that as broken would leave
  every feature in progress red. Being inside `featuresDir` does not
  silence it, unlike the staleness findings, which go quiet there because
  a frozen claim stops mattering once the suite runs a feature unattended;
  whether it was ever signed is a different question.
- **A CI recipe, `docs/ci.md`, with a workflow file to copy whole.** The
  README's own CI section is a two-line excerpt, and was leaving out what
  a project migrating from `npx playwright test` has to add by hand:
  `nuka run` does not read `playwright.config.ts`, so its `webServer`
  never starts the app and the first run meets `ECONNREFUSED`; the
  browser needs `--with-deps` on a Linux runner; and `nuka tend` needs
  its own schedule, since nothing runs it otherwise.

### Fixed

- **A malformed `from` entry no longer takes the whole vocabulary down
  with it.** Deciding between a single tuple and a list of them checked
  only whether the entry's first element was an array, which a string or
  a bare `Step` both answer wrong, so either one reached the nine call
  sites that expect a two-element tuple and crashed: `nuka steps` and
  `nuka check` failed entirely, with no file, step, or key named, and the
  string case rendered a fixed, meaningless string instead of crashing at
  all. The shape decision now judges the whole entry, and the one step
  whose entry is malformed is reported as unreadable (`from_errors`, on
  `nuka steps --json` and `nuka describe`) rather than emptying the
  listing for every step beside it.
- **`nuka steps` and `nuka describe` exit non-zero on a step with an
  unreadable `from` entry**, matching the exit-code rule they already
  applied to an import failure or an unreadable `needs`. `describe`
  judges only the one contract it printed, so a healthy step next to a
  broken sibling still exits `0`.
- **`nuka init` now adds `.env` and `.env.*` to the project's
  `.gitignore` (re-including `.env.example`).** A tracked env file is
  the one door a secret can reach a run record through in plaintext: an
  untracked one is already classified as a secret source and redacted,
  but a tracked one is ordinary config to everything downstream, and
  `check`'s own secret-name heuristic (a key whose name looks like a
  secret) says nothing about a key named, say, `AUTH_STRING`. `init`
  already writes to `.gitignore` and already reads env files, so it
  closes the gap instead of only reporting it.
- **`nuka check` now names the step line a finding is about, not the
  `Scenario:` line it sits under.** All seven line-bearing findings, in
  both the text output and `--json`, used to report the pickle's own
  scenario location, since the check path dropped the parsed document a
  pickle step's own line resolves through. A Scenario Outline resolves to
  the template's own line, not the row's. A scenario record written by
  `nuka run` is unaffected; it already carried the scenario's own line.
- **`nuka check <feature>:line` now says the line syntax is unsupported,
  instead of reporting the file as not found.** `check` reads a whole
  file and a line means nothing to it, so the refusal was already
  correct, but the message sent the reader looking for a missing file
  that was right where it was named. It now says why a line is
  meaningless here and what to run instead; a genuinely missing file
  still reports a missing file.
- **`nukadoko.config.ts`'s unknown-key error now names the correctly
  cased key when casing is the only thing wrong**, for example
  suggesting `baseURL` for a written `baseUrl`. Only an exact
  case-insensitive match is named; nothing looser is offered, since a
  check that guesses is worse than no check.
- **`nuka describe` now includes a step's `needs`/`needs_browser`,
  matching `nuka steps --json`.** The command already calls its own
  output the full contract; reading the fixtures a step needs used to
  mean calling `steps --json` as well. `describe` also exits non-zero
  when it cannot read them, the same rule it already applied to an
  import failure.
- **`nuka session start` refuses up front when its unix socket path
  would exceed the platform's length limit**, naming the path, its
  actual size, and the limit, instead of the daemon exiting with no
  output at all. When the daemon fails to start for some other reason,
  it now writes what it caught to a file beside the socket and the
  failure message points at it, so a cause nobody predicted stays
  reachable.
- **Two `nuka run` invocations against the same project no longer
  collide in `messages.output`.** The file was truncated at the start of
  every run and both processes wrote into it, so a second run starting
  before the first finished cut the first run's stream in half and
  appended its own: a file no single run could have produced, with
  neither run failing or warning about it. Each run now writes its own
  file, named for its run id beside the configured path
  (`messages.<run_id>.ndjson` under the default path), and the
  configured path becomes a copy of the most recently finished run's
  stream, placed there by rename so a reader never catches it half
  written. `nuka clean [--export]` removes both the configured path and
  every run's own file beside it. See
  [docs/upgrading.md](https://github.com/meganemura/nukadoko/blob/main/docs/typescript/upgrading.md) for what changes for a script
  that watches this file.

## 0.6.0 — 2026-08-18

### Added

- **A session can stay live, so exploring does not have to start from
  nothing every time.** `nuka session start <name>` holds one `ctx` open
  in a process; `nuka do --session <name>` then lands on it instead of
  building a world from scratch, and `nuka session stop <name>` ends it.
  What persists is the whole context rather than the browser alone:
  persisting only the browser would leave a world that is half old, a
  fixture rebuilt for this execution sitting beside a page five
  executions deep, with nothing saying which parts are which. This is not
  a new lifetime either. A scenario already builds one `ctx`, runs
  several steps against it, and tears it down, so a live session is that
  same lifetime with the steps arriving one at a time, and the two
  fixture scopes need no third value.
- **The rendezvous is the lock file that already existed.** A session's
  `.lock` holds `{ pid, started_at }` and is already checked with
  `process.kill(pid, 0)`, with a dead pid's lock already defined as stale
  and free to take over. `nuka do --session` finds a live pid there and
  hands its execution to that process, finds none and behaves exactly as
  before. Stopping writes storageState to the same file a session has
  always left behind, so a session has two lifetimes rather than two
  meanings: a process while it lives, and the state it saved once it does
  not.
- **A step record from a live session says so**, through a new
  `session_execution` counting this execution's position in that session.
  Its presence is what marks the record as live, so no second field was
  needed. A step that passed as the thirtieth execution against a world
  nobody can rebuild has proved something different from the same step
  passing on its own, and a green record that could not be told apart
  from the other kind would quietly devalue every record beside it.
- **`nuka do --session` now says which world it ran in**, on stderr: live
  and at what position, or not live and running fresh from saved state,
  and separately when it cleared a socket left by a session that crashed.
  This is the one transition the feature introduces, and without a word
  at the time it would only ever be visible afterwards in the record.
- **`nuka run` and `nuka accept` report a live session** they find, naming
  it, its environment, and the command that stops it. They refuse nothing
  on its account: whether that session has anything to do with the feature
  being accepted is not knowable from here, so this is a fact and never a
  verdict. What it is worth saying is that the application may be holding
  state an exploration put there, which is exactly how a scenario passes
  for a reason nobody wrote down.
- Only one execution runs at a time per session, the socket carries the
  same live credentials the storageState file does and is created with the
  same restricted permissions, and an idle timeout applies by default,
  because a forgotten session is the normal outcome of an interrupted
  exploration rather than an unusual one. Nothing here can reach a
  sign-off: a live session produces no scenario record, and `nuka accept`
  already refuses without a green full run.

- **`nuka harvest` turns a `nuka do` sequence into one feature draft.**
  `nuka do` was already the adaptive loop, where an agent reads one
  validated result and decides the next call, but what it leaves behind is
  deliberately not evidence. So an exploration that found something real
  ended with the finding in a form nothing could gate on, and the path it
  took living only in a directory that is safe to delete. Harvest is the
  bridge: `nuka harvest <step-record-id>... > x.feature` writes the lines,
  their order, and which values chained rather than appeared on a line,
  all read out of what was measured. The ids are the ones each `nuka do`
  printed, and their order in the draft comes from each record's own
  `started_at`, so order stays a measurement while the argument list stays
  a selection. There is no time window and no `--since`, because a window
  cannot tell the probe that was tried and abandoned from the call that
  mattered.
- **Every claim in the draft is left blank on purpose.** Each line's
  keyword is `*` and both names are placeholders, because a step record
  says what ran and nothing about what any of it was for. Deriving the
  keyword from `mutates` was the alternative and it loses on one ground: a
  plausible keyword survives review, and `*` does not. One call is one
  scenario, since where one story ends is not in the records either.
- **Three things the draft names rather than decides**, each on stderr as
  well. A step with no `pattern` becomes a comment, since it cannot be a
  line and whether it was a step or a part is a judgment about the
  scenario. A record whose execution failed becomes a line with the
  failure said out loud, which is what makes a reproduction harvestable:
  red, fixed, green, then accepted, with `nuka accept` refusing while it is
  red. And a line that does not read back to the record it came from is
  named with both what was written and what it read back as.
- **The draft is verified against itself.** Reversing a pattern has no
  single answer where one carries optional text (`item(s)`) or alternation
  (`is/are`), so rather than pick quietly, harvest parses the draft through
  the same gherkin entry point `run` and `check` use and puts each pickle
  step through `run`'s own matching. Parsing the real text rather than
  hand-building a pickle means the docstring and table escaping is checked
  by the same pass, and there is no second matcher to disagree with the
  first.
- **Provenance goes to stderr and never into the file.** The ids point into
  a gitignored directory that is safe to delete, so naming them inside a
  committed feature would leave a reference its reader cannot follow.

## 0.5.0 — 2026-08-17

### Added

- **A step can call another step, so a step can be split without its
  feature file being rewritten.** `defineStep` takes `parts`, the list of
  steps this one's `run` may call, and the new `call` fixture runs one:
  `const project = await call(createProject, { name: args.name })`. There
  is no new kind of unit here. A part is an ordinary step, usually one
  defined without a `pattern`, which was already complete CLI-only
  vocabulary that `nuka do` runs and `nuka steps` lists; what was missing
  was a way to call one. What makes it worth having is what it leaves
  alone. The calling step keeps its pattern, its `args`, and its
  `returns`, so a scenario that was agreed with the people who decide
  what the software is for, and that may already carry a sign-off, stays
  as it is while the implementation underneath is split in two. Giving
  that same part a `pattern` later binds it as a scenario line of its own
  without taking it away from the step that calls it, which is how a
  second scenario gets half of an existing step without the first
  scenario paying for it. `parts` is declared rather than read out of the
  body because a step's fixture bag is built before `run` is called: a
  step's needs are now its own destructured names together with every
  part's, closed transitively, so a composite whose part reaches for
  `page` opens a browser. Reading `call` sites out of a body instead
  would be a parser guessing at control flow, and the guess would be
  wrong on exactly the calls that sit inside a branch. `call` refuses a
  step `parts` does not list, and refuses one discovery never registered,
  which is the mistake `ctx.resultOf` already throws on.
- **A step record carries `calls`**: one entry per part this execution
  ran, with the part's name, the args it was given, the result it
  returned, when it started and finished, and its own error when it
  failed. A part that called a part nests under that entry. These are not
  step records and carry no `step_record_id`. A scenario record's
  `steps[]` stays one entry per feature line, because a feature that does
  not name everything that ran stops being the record this tool exists to
  keep; what a part adds is depth under one of those lines. Everything
  measured stays at the step boundary as well: `observed`, `sections`,
  `used`, `required_env`, the evidence directory, and the trace are the
  calling step's, and count the parts' work inside their own totals, so
  nothing is counted twice and nothing that ran goes uncounted because it
  ran inside a part.
- **`nuka steps --json` and `nuka describe` show `parts`**, so an agent
  reading the vocabulary can see that one step is built out of others
  without opening a file, the same reason `from` is already there. `nuka
  steps`' one-line-per-step text listing is unchanged: it stays readable
  in one screen however large the vocabulary grows. A step's `needs` and
  `needs_browser` now account for its parts too, since the bag its parts
  will destructure from is the one the composite is given.
- **The Allure emitter nests a `calls` entry as a nested step** under the
  step that called it, carrying the part's args and result as parameters,
  through the reporter machinery's own nesting rather than a shape
  invented here.
- **`nuka check` gains three findings about `parts`**, all of them things
  it can be certain of without running anything.
  `part-structural-violation` names an entry that is not a `Step`, or one
  discovery never registered. `part-cycle` names a step that reaches
  itself, which can never close into a fixture bag or a terminating run.
  `part-mutates-contradiction` names a step declaring `mutates: false`
  while declaring a part that declares `mutates: true`, since `mutates`
  covers everywhere the step touches and a part it may call is part of
  that reach. That last one is also what keeps `then-mutates` reading a
  single flag on a single step instead of walking a graph. A declared
  part the body never calls is reported by nothing, on purpose: the call
  is inside `run` while the declaration names a `Step` object, so
  matching them would be a guess about an identifier, and a check that
  guesses costs more than the silence it replaces.
- **A read-only environment now refuses a `mutates: true` part**, at the
  call, before it runs, whatever the calling step declared about itself.
  Only the entry step's own flag was checked before, so a composite
  declaring `mutates: false` while calling a mutating part could reach
  the wire under a read-only policy. The static contradiction check above
  catches the same mistake earlier and more cheaply; this is what holds
  when nobody ran `nuka check`.

## 0.4.1 — 2026-08-16

### Changed

- **`skills/acceptance/SKILL.md` now opens with a staged entry point
  instead of assuming a scenario is already in hand.** A reader can start
  from raw prose with no stated acceptance criteria yet, from general
  acceptance-criteria sentences with no scenario yet, or from a scenario
  ready to write; all three stages funnel into the same loop (`nuka check`
  through `nuka accept`) that was already there. The prose-to-requirements
  stage reads a requirement against the five EARS patterns as a checklist
  for what has to be stated, not a template to generate wording from: a
  slot the source doesn't support becomes a question addressed to a
  person, never a filled-in guess. Lookup detail that used to keep the
  body pinned at its 500-line limit moved into
  `skills/acceptance/references/`, shipped in the same npm tarball as the
  skill itself; the body went from 499 lines to 372.

## 0.4.0 — 2026-08-16

### Breaking

- **Every id-bearing field on a step record and a scenario record now
  follows one rule: `<grain>_record_id`, or `run_id` for a run.** Before
  this, the same key name meant two different things depending on which
  record it sat on: `scenario` was an id on a step record (the owning
  scenario record's id) but a name on a scenario record (the pickle's own
  name), and a step record's own id was `record_id` on the step record
  itself but `record` inside a scenario record's `steps[]` array. A step
  record's `record_id` is `step_record_id` now; the owning scenario
  record's id on a step record, formerly `scenario`, is
  `scenario_record_id`; a scenario record's own `scenario_id` is
  `scenario_record_id`; a scenario record's `steps[].record` is
  `steps[].step_record_id`. A scenario record's own `scenario` field (the
  pickle's name, never an id) and `run_id` are unchanged, and so are the
  `step-`/`scn-`/`run-` id prefixes themselves. An existing acceptance
  record needs re-creating, the same way 0.3.0's own step record rename
  did: `nuka run` the feature again and `nuka accept` it. `nuka tend`
  reports `signoff-record-old-format` for a record it still finds under
  the old field names, which now includes every record accepted before
  this release, 0.3.0's own step records included, since `record_id` is
  exactly the field `signoff-record-old-format` already checked for.
  The same rule closes two more spots that had kept the old, bare
  convention: a step record's `used[]` entries carried the upstream id
  under `record`; that field is `used[].step_record_id` now, matching the
  name (and the value) the step record it points at already carries on
  itself. The Allure emitter's own step parameter list carried the same id
  under the bare label "record"; every other label there already says what
  it is measuring (`mutates (declared)`, `http reads (observed)`), so this
  one is "step record id" now, not a bare "record".

### Added

- **A step record now also carries `run_id: string | null`**: the owning
  `nuka run` invocation's own id for a `run`-originated step, `null` for a
  `do`-originated one, the same split `scenario_record_id` already makes.
  Reading one step record on its own used to mean opening the scenario
  record beside it just to find out which run it belonged to; the step
  record answers that itself now, the same way it already answers
  everything else about what that one execution did.

## 0.3.0 — 2026-08-16

### Breaking

- **The step-level record is called a step record now, not a receipt.**
  Step-level and scenario-level records answered the same question under
  two unrelated words: `Receipt` here, `record` for the scenario level.
  This folds them into one vocabulary, distinguished by grain (`step
  record` / `scenario record`) only where the distinction matters. What
  the old name carried was never the name itself: it was the fact that a
  step record's `result` had passed the step's own `returns` schema, and
  that fact does not move when the name does, so nothing is lost by the
  rename.
- **`.nukadoko/` now splits into `records/`, `export/`, and `cache/`, by
  purpose.** `records/` is the tool's own measurement of a run
  (`records/steps/<id>/`, `records/scenarios/<id>/`), never committed.
  `export/` (`export/allure-results/`, `export/messages.ndjson`) is
  derived output for a reader outside nukadoko, safe to delete since the
  next run rebuilds it. `cache/` (`cache/sessions/`) is not a record of
  anything that happened, only work avoided, so deleting it costs a
  login, never correctness. See
  [Artifacts](https://github.com/meganemura/nukadoko/blob/main/docs/spec.md#artifacts).
- **A step record's own field names and id prefix changed.** `receipt_id`
  is now `record_id`, the `rcpt-` id prefix is now `step-`, and a `used`
  entry's `receipt` key is now `record`.
- **An existing acceptance record needs re-creating.** It embeds each
  step's own record verbatim, so the field-name and prefix change above
  lands inside it too. `nuka run` the feature again and `nuka accept` it;
  `nuka tend` reports `signoff-record-old-format` for one it still finds
  in the old shape.
- **`nuka tend` no longer reports a stale sign-off, or a sign-off's
  drifted condition, once the feature it names lives inside
  `featuresDir`.** Both findings (`signoff-rot`'s four checks and
  `signoff-condition-mismatch`) used to fire for any accepted feature
  regardless of where it lived; now they skip a feature already running
  unattended, because the run itself carries the guarantee those two
  findings used to stand in for, and reporting them anyway would turn
  every ordinary edit to a feature already running unattended into an
  alarm nobody keeps reading. `signoff-record-unreadable` is unaffected:
  a record `tend` cannot even parse has no placement to judge it by. A
  project relying on `nuka tend`'s exit code to catch this for a feature
  already inside `featuresDir` loses that coverage; running that same
  feature, already scheduled on every commit, is what confirms the same
  thing now.

### Added

- **`nuka run` now also writes one Allure test result per *scenario*, on
  top of the existing one per step.** Named `Scenario: <scenario name>`,
  sitting beside its own steps' leaves in the same tree group. Unlike a
  step's own test, a scenario's own test carries an identity that stays
  stable from one run to the next (its own feature path and gherkin name,
  folded together with every step's own text so two scenarios sharing a
  name never collide), so Allure's own history, trend, and
  flaky-across-runs views work again, at scenario grain, once
  `historyPath` (below) is set. This also closes the one display
  regression 0.2.0 recorded in its own entry below: a scenario a Before
  hook stops now shows `failed` on its own scenario-level leaf, not only
  `skipped` on every step underneath it. See
  [Allure emitter](https://github.com/meganemura/nukadoko/blob/main/docs/spec.md#allure-emitter).
- **`nuka init` now writes `historyPath` into the `allurerc.mjs` it
  generates**, pointing Allure's own `generate`/`watch`/`report` at
  `.nukadoko/export/allure-history.jsonl`. Without it, Allure never builds
  history at all, no matter how stable a scenario's own identity is;
  `examples/allure/allurerc.mjs` now carries the same field, for a
  project not using `nuka init`.

### Changed

- **`nuka accept` now writes guidance to stderr after a successful
  sign-off**, naming the choice a project has after freezing a record:
  leave the feature where it is, an acceptance claim about one commit, or
  move it into `featuresDir` so it runs unattended from then on. stdout
  is unchanged, still just the record's own path. The acceptance skill
  and `docs/spec.md`'s own "Sign-off" and "Tending" sections now describe
  this as a decision made once, right after sign-off, rather than the
  previous framing, which read strongly enough to be taken as a rule
  against ever running an accepted feature at all.

### Fixed

- **`nuka accept` no longer refuses a second feature just because the
  first accept, from the same green run, left its own record untracked.**
  The dirty-tree refusal protects the tree a run actually read (a step
  file, a feature, the config); an acceptance record is what accepting
  produces, never an input to the run being frozen, so its being
  untracked or changed no longer counts against that refusal, for any
  feature. A path this cannot even read (most likely one deleted since it
  was measured) still counts as dirty, and anything else dirty still
  refuses exactly as before. See [Sign-off](https://github.com/meganemura/nukadoko/blob/main/docs/spec.md#sign-off).

## 0.2.0 — 2026-08-15

### Breaking

- **`nuka steps --json`'s top level changed from a bare array to `{ steps,
  import_failures }`.** Anything reading the old bare array needs to read
  `.steps` now; `import_failures` (`{ file, message }`) is new alongside
  it, always present, `[]` when nothing failed.
- **Allure now writes one test per step, not one test per scenario.** A
  run used to put nothing on screen until a scenario was over, so a
  20-step scenario that takes minutes showed a blank report the whole
  time; Allure only updates when a new result file appears and never
  re-reads one it has already seen, and it has no way to show a test that
  is still running, so the only unit it can update at is one finished
  test. Mapping a step to a test was the only way to get feedback at step
  granularity instead of scenario granularity (measured: first result
  lands within 150-351ms of that step finishing). The scenario moves into
  the `suite` label and the feature stays `parentSuite`, so a suite row
  still carries the whole scenario's tally and turns red as soon as one
  of its steps does. This costs Allure history: four ways of identifying
  a step across runs were measured, and every one mis-links two
  different steps as the same one (text collides with itself, position
  shifts on any earlier edit, occurrence counting cannot tell an
  inserted duplicate from the original), so nothing links a step's
  `historyId` across runs any more, on purpose, via three hidden
  parameters that change every run. A migrated suite that kept a
  cucumber-shaped report tied to its old history would have gained
  nothing by moving; the compat door is for getting a suite in, not for
  where it settles, and time-over-time observation stays available
  through `nuka tend` instead (see
  [Allure emitter](https://github.com/meganemura/nukadoko/blob/main/docs/spec.md#allure-emitter)). One display
  regression: a scenario stopped by its own Before hook now shows every
  step `skipped` rather than one test turning red, because there is no
  longer a scenario-level test for that failure to live on; `nuka run`'s
  exit code and `record.json` are unaffected, and `nuka accept` is
  unchanged, since the acceptance unit was always the scenario, never
  the Allure report.
- **`nuka steps` now fails when the project has no features directory.**
  It used to print an empty vocabulary and exit `0` there, which reads
  exactly like a project whose features directory exists and simply holds
  no steps yet. Those are different facts, and `nuka check` already told
  them apart: `nuka steps` was reusing discovery's own leniency, where a
  missing directory means "nothing found here" so that an empty
  vocabulary stays a valid answer. The cost landed on the reader who
  reaches for `nuka steps` first, an agent taking its opening move, who
  got a plausible empty answer instead of being told it was in the wrong
  place. Now the resolved path it looked for is named on stderr, stdout
  stays empty in both plain and `--json` form rather than carrying an
  error-shaped payload, and the exit code is non-zero. A features
  directory that exists and holds no steps is unchanged: `{ "steps": [],
  "import_failures": [] }` and exit `0`.

### Added

- **`nuka steps` and `nuka describe` now read the vocabulary per file,
  tolerant of a broken glue file.** One step file that failed to import
  used to take the whole call down with it, which meant the one moment a
  suite mid-migration most needed to read its own vocabulary was exactly
  when these two commands went blind. Now the rest of what discovery could
  read still comes through: the broken file is named on stderr and in
  `import_failures`, and the command still exits 1, since output is not
  withheld but "this succeeded" is not claimed either. `nuka run`, `nuka
  do`, and `nuka init` are unchanged: they are about to execute, or set up
  a project that is about to, so they stay fail-fast on purpose.
- **A typed step's `run()` that this same static reading cannot parse no
  longer empties the whole listing.** `needs` is `null`, with a
  `needs_error` string beside it, instead of throwing the step, and every
  other step, out of `nuka steps` entirely; human output marks the entry
  `needs unreadable` and prints why.
- **That same unreadable `run()` also gets `needs_inferred` for one shape:
  a bare, un-destructured first argument (`run(ctx, args)`, the shape 0.1.0
  replaced with a fixture bag).** A lexical guess at the step's fixture
  needs, read from that argument's own member accesses and filtered to
  known fixture names; a field of its own, never merged into `needs`, and
  never producing `needs_browser`. It misses an alias (`const c = ctx`), so
  it is a starting inventory, not a finished one, and it is simply omitted
  for the other unreadable shapes (a default value, a rest property),
  which carry no identifier to scan by in the first place.
- **`nuka check`'s human output groups a `step-file-import-failed` message
  shared by more than one file.** The message prints once, followed by the
  sorted file list, instead of once per file; a single broken file still
  renders exactly as before, and `--json` is unchanged.
- **`nuka tend` adds one `import-failures-unseen` note when a step file
  could not be imported.** Its own counts and findings were already
  shrinking around a broken file with nothing here saying so; this names
  how many files went unseen and points at `nuka check` for detail.
- **`nuka run` no longer runs silent.** stderr now carries a boundary line
  before each scenario, one line per step as it finishes, every path the
  run actually wrote once it ends, and a one-line summary; a new `--quiet`
  flag drops the two progress lines only, since naming where output landed
  is never worth suppressing for a flag whose whole point is a quieter
  terminal, not a silent one. stdout is unchanged: still NDJSON only, one
  scenario record per line.
- **`nuka tend` adds a `post-navigation-read` note.** For a step whose
  frozen sign-off record shows a call landing shortly after `goto`,
  `reload`, `goBack`, or `goForward` finished, it reports the gap: not a
  verdict that the gap was too short, since only the application's own
  render time decides that and this tool has no way to know it, only the
  fact of how much time passed. A read inside a `ctx.poll` window is
  excluded, since a step written that way is already retrying. Never
  changes the exit code.
- **`docs/upgrading.md` (paired with `docs/upgrading.ja.md`) covers moving
  a project already on nukadoko to a newer release.** `docs/migration.md`
  is for a cucumber-js suite coming in; upgrading is the separate question
  of what an existing nukadoko project has to do about a breaking change,
  split into what stays the same every release and what changed in this
  one.
- **`nuka init` now writes `allurerc.mjs`.** Allure 3's `allure generate`/
  `allure report` read failure categories only from its own config, never
  from a results directory's `categories.json`, so without this file every
  nukadoko failure collapsed into Allure 3's one built-in "Product errors"
  category instead of one of the seven `error.kind` ones. The file's seven
  rules are built from `NAME_BY_KIND` (`src/report/allure/categories.ts`),
  the same source `examples/allure/allurerc.mjs` has always been checked
  against, so the two can never drift apart. `init` checks all six
  extensions Allure auto-detects (`allurerc.{js,mjs,cjs,json,yaml,yml}`)
  first and writes nothing, naming the file it found on stderr, when a
  project already has one.
- **The Allure report is now confirmed against a real browser, not just
  against `allure-js-commons`' own API.** A selftest scenario runs `nuka
  run` against a small fixture with a passing, a failing, and a
  Before-hook-stopped scenario, generates the report with the real
  `allure` CLI, serves it over a real HTTP server, and drives a real
  headless browser against it, reading only data-dependent content (a
  count, a tree row, a status), never the report shell's own boilerplate.
  Confirmed this way: pass/failed/skipped counts match what `nuka run`
  itself reported, a scenario renders as its own group and a step as one of
  that group's rows, a failed step's `receipt.json` attachment is present
  and its own content is readable, `allurerc.mjs`'s categorization actually
  sorts a failure away from "Product errors", and a step's `sections`/
  `polls` render as its own child steps, one level under it, not two.
- **`allure watch` updating live, not just a finished report, is now a
  repeatable check, not a one-off scratch script.** README and
  docs/spec.md already said a run's report can be watched from before the
  first `nuka run` and re-renders as each step finishes; nothing had
  confirmed that claim more than once. A selftest scenario now starts
  `allure watch` against an empty results directory, opens the report in a
  real headless browser exactly once, and spawns `nuka run` against a
  fixture with deliberately slow steps without waiting for it to finish, so
  the browser tab is read while the run is still going. The mid-run count
  it observes has to sit strictly between 0 and the run's own final total,
  or the scenario fails: that in-between reading, arriving with no
  `.goto()`/`.reload()` from the test itself, is the only evidence a
  report update actually arrived on its own.
- **A browser-driven run's own evidence now reaches a real report too.**
  Stage 2 above read a finished report and stage 3 watched one update live,
  but neither ever launched a browser inside the run under test, so the
  Playwright-native redesign's own artifacts (a trace per step and per
  hook, that trace's own calls as child steps, `page_events` counts, a hook
  that touches the browser as its own fixture) had never been opened on
  screen. A new selftest scenario runs a fixture feature whose Before hook
  and step both navigate a `data:` URL (`page.setContent()` never produces
  a `goto` action; a real navigation does) and confirms all four: the
  step's own trace attachment downloads as a valid, non-empty zip; the
  Before hook renders as its own fixture; the trace's own `goto` action
  shows up as a child step, the same locator stage 2 already uses for
  `section:`/`poll:`; and each `page_events` category's parameter reads the
  same count the step's own receipt recorded. Kept in a feature of its own
  so stage 1 through stage 3 keep their existing runtime.
- **`nuka run` now takes a directory in place of a single feature file.**
  `nuka run features/` walks it recursively for every `.feature` file and
  folds all of their pickles into the one invocation: one run_id, one
  summary, one exit code, one messages stream, one Allure results tree, in
  a fixed order (the repo-relative path compared byte by byte, not by
  locale) so a record or a report stays comparable across runs. `:line` on
  a directory is refused, and a directory with no `.feature` file anywhere
  under it fails setup, naming what it walked, the same tone `nuka check`'s
  own `no-step-files-found` uses. README's own CI example
  (`npx nuka run features/`) now runs as written.
- **An unknown parameter type now names the ones this project has.**
  `{count:number}` is a natural thing to write and cucumber-expressions
  answers it with "Undefined parameter type 'number'", which says what is
  wrong without saying what would be right. The message now carries the
  names actually registered for this project, read from the live registry
  rather than a fixed list, so the ones a project added through
  `config.parameterTypes` or a compat `defineParameterType` appear beside
  the built-in ones. A list written into a document could not have done
  that, and would have been wrong for exactly the projects that extended
  the vocabulary furthest.
- **`nuka scaffold`'s template now explains `rationale`.** The template
  guided every other field and said nothing about this one, while
  `nuka tend` flags a step that lacks it (`step-rationale-missing`), so a
  step written the way scaffold suggested was reported the moment anyone
  tended it. The comment says what belongs there (why this shape, what was
  rejected) and how it differs from `description`, which says what the
  step does.
- **`nuka accept`'s dirty-tree refusal now names the state directory when
  that is what is dirty.** A project that never gitignored it (`nuka init`
  does this automatically, but an existing project migrated by hand can
  miss it) could get stuck in a loop: dirty, commit, accept refuses because
  HEAD moved, run again, dirty again from the same state directory, forever.
  The refusal now says whether the dirty paths are entirely or partly under
  the state directory and that `nuka init` gitignores it for that reason,
  without assuming the project didn't mean to track it; a tree dirty for an
  unrelated reason gets the same message as before.
- **`nuka mcp-tools -- <command> [args...]` and `connectMcpServer`/
  `callMcpTool` (from `"nukadoko/mcp"`) reach an ordinary MCP server over
  stdio.** The first reads whatever tools a server declares and prints
  them; the second lets a hand-written step call one and throws when a
  tool reports an in-band failure (`isError: true`), which MCP itself
  returns as a normal, successful response rather than a rejected promise.
  Both are kept apart from `nuka steps` on purpose: a server's own
  declared tools are material for a person writing a step's `args` by
  hand, never something this package turns into a step or its vocabulary
  on its own. A server's process lifetime rides on the existing fixture
  mechanism instead of a new config key: a fixture calls `connectMcpServer`
  in its own setup and `client.close()` in its own teardown, the same
  setup/teardown/scope shape any other fixture-owned resource already
  uses. `@modelcontextprotocol/client` is an optional peer dependency, so
  a project that never touches this surface never installs it; `nuka
  mcp-tools`'s own CLI wiring reaches it through a dynamic import for
  exactly that reason, and names the exact version to install when it is
  missing. `connectMcpServer` connects with the client package's own
  2025-era default (no probe, no new headers) unless a caller passes its
  own `ClientOptions` as a second argument, forwarded straight to
  `Client`'s own constructor, most usefully to opt into the 2026-07-28
  handshake through `versionNegotiation`.
- **`nuka experimental webmcp-tools <url>` and `experimental_callWebmcpTool`
  reach a page's own declared tools, via `navigator.modelContext.registerTool`.**
  Both carry their mark in a position a caller cannot route around, because
  the WebMCP standard's own documentation says it is subject to change, and
  its English and Japanese pages currently disagree about whether a caller
  shaped like this one is supported at all; it measurably works against
  Chromium 149 today, and that is measured, not promised, with the
  condition for dropping the prefix written beside it. The listing is a
  separate face from `nuka steps`, deliberately: folding a page's declared
  tools into the step vocabulary would let the page under test decide part
  of the vocabulary that checks it. Calling a tool needs nothing from the
  executor but `page`, which a step already receives, so it is a plain
  import rather than a fixture. The launch flag Chromium needs is never
  injected: a project states it in its own config's `browser.args`, the
  same as any other Playwright launch option, and a page missing the API
  raises its own error rather than reporting zero tools, so "nothing
  declared" and "no API to ask" stay distinguishable.

## 0.1.0 — 2026-08-06

### Breaking

- **A typed step's `run` now takes a fixture bag, not `ctx`.** Collect what a
  step read off `ctx` into a destructured first argument (`run({ page,
  section }, args)`), and drop the `await` and call parentheses on `page`/
  `request`: they are values now, not functions. No codemod ships for this.
  See "A typed step's `run` takes a fixture bag now, not `ctx`" under Changed
  below.
- **`evidence.trace` moved off the scenario record onto each step's own
  receipt.** Anything reading the scenario record's `evidence.trace` needs
  to read the receipt of the step that opened a page instead; there is no
  longer a single trace spanning the whole scenario. See "`evidence.trace`
  is a step's own trace now, not the whole scenario's" under Changed below.
- **A sign-off record's filename now carries its condition.** The old
  `<feature-basename>.<date>-<sha>.md` is
  `<feature-basename>.<date>-<sha>.<environment>.<browser>.md` now; anything
  reading the old filename shape needs to read the new one. See "A sign-off
  is now scoped to a condition, not just a feature and a commit" under
  Changed below.

### Added

- **The Allure report carries what nukadoko measured.** Three things
  nukadoko had been recording never reached the report at all. Each step's
  own receipt is now attached whole as `receipt.json`, so a field the
  receipt gains later arrives without a second mapping to keep in sync.
  `sections`, `polls`, and now `actions` merge by their absolute timestamps
  into a child-step timeline under the step they belong to, which is what
  those `at` fields were added for: a poll renders with its real duration
  and its own outcome, and its name carries the attempt count, because one
  attempt and forty attempts ask for opposite fixes and nothing else in the
  report tells them apart. An action renders with its own real duration
  too, named after its method and target (`goto /orders`), an `expect`
  call named by its matcher and target instead (`expect #late
  to.be.visible`); never by its own duration, already visible as the child
  step's width. A truncated `actions` array gets one more child step at the
  timeline's tail naming what got cut, so the timeline alone never reads as
  the whole story when it is not. `page_events` counts appear as
  parameters, so a step that passed while the page logged three console
  errors says so without anyone opening an attachment, and a truncated
  category reads `100 of 4213` rather than the number it happened to keep.

- **A receipt now records what the page itself said.** Console errors,
  uncaught page errors, and failed requests land on the step's own receipt
  under `page_events`, so a step that passed while the page threw three
  uncaught errors is readable instead of invisible. The subscription sits on
  the BrowserContext rather than the Page, which is what lets it pick up a
  popup (`window.open`) without a second listener. Each category caps at 100
  entries; when one is cut, a sibling `truncated` field carries the true
  total, because a field whose shape changed with volume would make `jq
  '.page_events.console_errors | length'` quietly answer a different
  question. Secrets are redacted on the pass the rest of the receipt already
  goes through. Service workers stay outside this: a `Worker` has no request
  or error event to subscribe to, so what they emit is not covered.

- **A step's receipt now records what it did on the page, timed.** Every
  Playwright call a step made through `ctx.page()` lands on `actions`,
  `expect` waits included, each with its own duration (`ms`), outcome, and
  absolute timestamp. No `expect` fixture exists to make this work: a step
  reaches `expect` the same way a Playwright test file would, and the trace
  records the call underneath that wrapper. Only five parameter keys
  (`selector`, `expression`, `url`, `isNot`, `timeout`) ever reach the
  receipt; a `setContent` call's own HTML body, for one, stays in trace.zip
  where it belongs. Capped at 100 entries with the same `truncated` sibling
  `page_events` already uses. Redacted on the same pass as the rest of the
  receipt. A trace format version this build does not recognize costs
  `actions` and gets one stderr warning, never a guess.

- **http.jsonl now records the page's own traffic too, not just
  `ctx.request()`.** A step's `ctx.page()` calls used to leave no trace in
  http.jsonl at all: `observed` counted them, but the URL they hit was
  nowhere on the receipt. Every response for a `document`, `xhr`, or
  `fetch` request now lands there beside `ctx.request()`'s own entries,
  each line marked `via: "request"` or `via: "page"`, so neither reads as a
  guess. Images, stylesheets, and scripts are left out on purpose, since a
  single page load can pull in dozens, but never silently: what didn't
  make it in is counted by resource type on the receipt's new
  `http_omitted` field. `observed` is untouched by any of this; it still
  tallies every request the page made, image and script traffic included,
  because it answers a different question than http.jsonl does, and the
  two numbers were never meant to match.

- **`nuka steps --json` now reports each typed step's own fixture needs.**
  Two new fields per step: `needs` (the names its `run()` destructures,
  alphabetized) and `needs_browser` (whether `page` or `context` is one of
  them). Both were already readable, `check` parses the same destructuring
  to catch an unknown fixture name before anything runs; this just exposes
  that same static reading outside `check`, so an agent can tell, before
  running anything, which scenarios never open a browser at all. `needs` is
  never omitted for a typed step, even when it is `[]`, so "this step needs
  nothing" reads differently from a compat entry, which has neither field
  at all (no `run()` exists to read). The non-JSON listing stays terse: it
  marks a browser-needing step with a single word rather than repeating the
  full `needs` list, which stays a `--json` concern.

- **Steps can now order a project's own resources by name, not just
  Playwright's.** `nukadoko.config.ts` gains `fixtures`: a name mapped to a
  bare function, or a `[function, options]` tuple, the same two shapes
  Playwright's own fixture definitions take. This is the place a step's own
  tenant, seeded database, or uploaded file finally has somewhere to put its
  cleanup, without writing that cleanup into the step itself (which would
  make the feature file name something that is not an acceptance
  condition). `defineFixtures`, exported from the `nukadoko` package, keeps
  a fixture map fully typed under `strict`: a plain `export const fixtures =
  {...}` loses TypeScript's own contextual typing the moment it leaves an
  inline call and fails to compile with implicit `any`. A fixture may depend
  on a builtin, on another fixture, or override a builtin outright (`page:
  async ({ page }, use) => {...}` reads `page` as the builtin underneath it,
  never as itself); `auto: true`, Playwright's own "build this even if
  nothing asked for it" option, is refused outright, with a message naming
  why. Two scopes exist: `scenario` (default, rebuilt per scenario or per
  `nuka do` execution) and `process` (built once for the whole `nuka run`
  invocation, the first time any step names it, reused after that); there is
  no `worker` scope, since nukadoko has no parallel execution yet for that
  name to mean anything different from `process`. `process` names one
  address space, not one `nuka run` invocation: the two happen to coincide
  today, but that is not a guarantee, and something that must happen exactly
  once in the world (seeding a database, running a migration, starting a
  mock server that owns a port) does not belong in a `process`-scope
  fixture. Teardown runs in reverse build order regardless of whether the
  step passed or failed, and `use()`'s own return value (`"passed"` or
  `"failed"`) is how a fixture learns which, so it can decide for itself
  whether to keep or discard what it built (a QA team's standard "keep the
  failed one to inspect, destroy the passed one" now has somewhere to
  live). A teardown failure never changes a step's or scenario's own
  status; it lands on the scenario record's new `teardown_errors` (a
  `scenario`-scope fixture) or on stderr (a `process`-scope fixture, torn
  down once with no single scenario record to carry it), and `nuka
  run`/`nuka do` announce it either way without touching the exit code.
  Setup and teardown each get their own timeout (`config.fixtureTimeout`,
  default 60 seconds, overridable per fixture), and a fixture that forgets
  to call `use()`, or calls it twice, is detected and thrown by name rather
  than left to hang the run forever. `nuka check` gains three findings, all
  decided without running a fixture: `fixture-cycle`, `fixture-scope-
  violation` (a `process`-scope fixture depending on a `scenario`-scope
  one), and `page-override-unowned` (a `page` override that owns neither `page`
  nor `context`). `nuka tend` gains two more, both a fact rather than a
  verdict: `fixture-unused` and `fixture-touches-app` (a fixture that
  reaches `page`/`context`, the standing answer to a fixture quietly logging
  a user in before any step asks for it). A receipt now carries `fixtures`,
  one entry per `config.fixtures` entry that step's own bag actually
  touched, `reused: true` telling "already built" apart from "built in
  0ms". `nuka steps --json`'s `needs_browser` now closes over this same
  graph: a step that only destructures a fixture which itself reaches
  `page` reads `needs_browser: true` too.

- **`ctx.page()` can launch firefox or webkit now, not only chromium.**
  `nukadoko.config.ts` gains `browserType` (`"chromium"` by default,
  `"firefox"`, or `"webkit"`), a separate key from `browser` rather than a
  field inside it: `LaunchOptions` (`browser`'s own type) has no key that
  selects an engine at all, so mixing one in would accept something that
  type has no room for. A project that never sets `browserType` launches
  exactly what it always has. Firefox and webkit each still need their own
  binary installed (`npx playwright install firefox`/`webkit`); a missing
  one surfaces as Playwright's own error at launch time, unmodified. Every
  scenario record now also carries `browser: { type, version }`, read from
  the real `Browser` object a run actually launched, never from
  `config.browserType` itself, since a step can override the `page` fixture
  with a different browser than config declared. Absent for a scenario
  whose run never launched a browser at all, the same convention
  `evidence.trace` already follows.

- **A step can now add its own evidence, not only what the harness collects
  on its own.** Two personas asked for this independently: an API response
  body, a DB state snapshot, a generated file's contents, none of which had
  anywhere to go before, short of logging to `console.log` and losing it, or
  a step writing to disk on its own with no place on the receipt to point
  at. `evidence.attach(name, body)` writes `body` (`string | Uint8Array`)
  into the step's own evidence directory and lists it on the receipt's new
  `evidence.attachments`, `{ name, file, at }`; calling it twice with the
  same `name` keeps both files, never overwriting the first. `evidence.path
  (name)` is Playwright's own `testInfo.outputPath()`: it allocates a
  collision-free absolute path without writing anything, and only a path a
  step actually wrote to by the time execution ends lands on the receipt, so
  book-keeping a call was made is never mistaken for evidence that a file
  exists. A `name` containing a path separator, or equal to `.`/`..`/the
  empty string, is refused outright rather than silently rewritten. Capped
  at 100 entries per execution, sorted by `at`; the true total, once that
  cap is hit, reports through the same sibling `truncated` field
  `truncated.actions` already uses, now `truncated.evidence` alongside it.
  The Allure emitter attaches each one the same way it already attaches
  trace/screenshots/http, contentType guessed from the file's own
  extension, `application/octet-stream` when it cannot be.

- **Step discovery reads `.js` and `.mjs` step files, not just `.ts` and
  `.mts`.** A suite whose glue is plain JavaScript, cucumber-js's own
  official ESM sample among them, used to be entirely invisible to
  discovery: an empty vocabulary and every scenario reporting `undefined
  step`, with nothing saying why the vocabulary came back empty. `nuka
  check` now also says why in two new findings:
  `step-file-unsupported-extension`, naming a `.cjs` file discovery walks
  but never imports (`.cjs` is CommonJS regardless of `package.json`'s own
  `"type"`, and nukadoko is ESM-only, an already-documented go/no-go), and
  `no-step-files-found`, naming the directory a walk that found nothing
  loadable actually scanned.

### Changed

- **`evidence.trace` is a step's own trace now, not the whole scenario's.**
  A Playwright trace used to be one file spanning a scenario's whole shared
  browser context, living in the scenario's own directory rather than on any
  one step. It is cut at every step boundary instead: a step that never
  calls `ctx.page()` gets no trace of its own, and a step that does gets one
  holding only what it did, in that step's own receipt directory. Opening
  the trace for the step that actually failed is faster than scrubbing a
  whole scenario's recording for the moment things went wrong, which is the
  whole reason for the change. The scenario record's own `evidence.trace`
  is gone with it: what a single scenario-long trace also gave for free, a
  network view spanning every step at once, a step-scoped trace does not.
  Each step's own trace still shows that step's own requests in full;
  `ctx.request()` traffic keeps its own record in http.jsonl, and (see
  below) page-issued traffic now shares that same file. A Before/After/
  AfterStep hook that touched the browser used to fall through this cut
  entirely: its own `ctx.page()` calls landed in no chunk at all, since a
  chunk only ever opened for a step's own boundary. Every individual hook
  invocation now gets the same treatment a step does, its own isolated
  trace and `actions`, recorded on that invocation's own entry in the
  scenario record's `hooks` array (`trace`, relative to the scenario's own
  directory, since a hook has no receipt dir of its own) rather than
  disappearing the way it used to. The Allure emitter attaches a hook's
  trace to that hook's own fixture and merges its `actions` into that same
  fixture's child-step timeline, matching what a step already gets.

- **A typed step's `run` takes a fixture bag now, not `ctx`.** `run(ctx, args)`
  becomes `run({ page, section }, args)`: only the names a step actually
  destructures ever get built, so a step naming neither `page` nor `context`
  never launches a browser, a fact `check` can now read from the source
  text itself, before anything runs. To migrate a step, collect every
  `ctx.foo` it reads into that first destructured argument, then drop the
  `await` in front of `ctx.page()`/`ctx.request()` along with the call
  parentheses; `page` and `request` are values now, not functions. A
  destructured fixture with a default value or a rest property (`{ page =
  null }`, `{ ...rest }`) is refused, with its own message, since neither
  can be read statically; name every fixture a step needs explicitly
  instead. No codemod ships for this: the reader here is an agent, and a
  mechanical rewrite across a whole `features/steps/` tree is exactly the
  kind of batch edit an agent already does well.

- **A sign-off is now scoped to a condition, not just a feature and a
  commit.** "Chromium accepted, firefox not yet" is a normal state: the
  condition, `(environment, browser)`, is read off what a run actually
  measured, never a declaration, so `nuka accept` now selects among runs
  whose own measured `browser.type` matches the current `config.
  browserType`, and a run that never launched a browser at all stays a
  candidate no matter what `browserType` currently says, since an
  unmeasured axis was never part of what that run confirmed. This is the
  breaking part: the record's own filename now carries the condition too,
  `<feature-basename>.<date>-<sha>.<environment>.<browser>.md` in place of
  the old `<feature-basename>.<date>-<sha>.md` (`<browser>` reads
  `no-browser` for a run that launched none; never a version, which stays
  in the record body only), so two conditions never collide and silently
  overwrite one another. A record's own body gains a "Condition" section
  stating both, explicitly, even when no browser was launched. When no
  run matches the current condition, the refusal now says so and lists
  which conditions do have a green full run, instead of reading as "no run
  exists" when one does, just under a different condition. `nuka tend`
  gains one more note, `signoff-condition-mismatch`: the most recent
  sign-off for a feature naming a browser the current config no longer
  declares, never an error, since nothing about it is wrong yet. A record
  accepted before this shipped carries no condition at all; `nuka tend`
  reads it fine and leaves it out of this one note rather than guessing.

### Fixed

- **Step discovery no longer walks `node_modules` or imports a `.d.ts`
  file.** A project with `featuresDir` set to something wide (a repository
  root, for instance, a real configuration observed in the wild) had
  discovery recurse into every dependency's own files under
  `node_modules`, type declarations included, trying to import each one as
  though it were a step definition. `node_modules` and any dot-directory
  (`.git`, `.nukadoko`, an editor's own `.vscode`, ...) are now skipped at
  every depth, and `.d.ts`/`.d.mts` files are excluded outright.

## 0.0.5 — 2026-08-05

### Changed

- **`nuka do --args` is optional once `--use` is given.** A step whose every
  argument arrives via `from` used to still demand `--args '{}'` on the
  command line: ritual, not a real requirement, once `--use` already says
  "arguments come from the chain". `--args` stays required the rest of the
  time: the exemption only fires when `--use` is present, so a bare `nuka do
  <step>` (neither flag, likely a typo) still fails fast with a message
  naming both flags instead of parsing and only failing later at args
  validation.
- **`nuka tend`'s summary is three lines, not two.** A `scanned:` line comes
  first, naming every directory that run actually looked at (a finding that
  turns out to be wrong is unreadable without knowing what produced it), and
  the `bed:` line now also counts read-only typed steps. Both lines are
  summary, not findings: neither affects the exit code. Called out here
  rather than filed under Added because anything counting `nuka tend`'s text
  output breaks on it; `--json` carries the same fields and does not shift
  under you.
- **`poll` moved onto `ctx`, and now leaves a record.** `import { poll }
  from "nukadoko"` is gone; the same loop is `ctx.poll(fn, options)`, and
  every completed call lands on the receipt's `polls` with how many
  attempts it took, how long it waited, and whether it resolved, timed out,
  or threw. It was an import because it needed nothing the executor owned,
  which was true and was the wrong thing to optimize for: a wait that
  leaves no trace cannot be told apart, afterwards, from one that returned
  on its first attempt. Those two situations call for opposite fixes.
  One attempt at 0ms says the condition was already true and the wait was a
  no-op, so whatever is late is something else entirely; forty attempts
  over 20s says that condition really was the late one. From outside the
  step the two look the same, which is exactly when a receipt is supposed
  to be the thing that answers. Recording it means writing into a collector
  the executor owns and resets at each step boundary, and that is what puts
  it on `ctx`: the same route `ctx.section` took, for the same reason,
  after the same mistake. A timed-out poll is recorded like any other: the
  receipt of the step that failed on that timeout is precisely where the
  numbers are wanted. Migration is mechanical: drop the import, call
  `ctx.poll` instead.
- **A browser step's evidence is one screenshot, not two.** The former
  `finalize(status)` took a screenshot once and wrote the same buffer to
  both `final.png` and, on a failed run, a second time under a second name.
  That second file carried zero additional information, since
  `receipt.status` already answers "did this fail". Worse, because that
  screenshot only ever runs after `run` has already returned or thrown, the
  second copy could be taken seconds after the failure it was named for,
  showing a page that had since changed: `status: "failed"` sitting next to
  a screenshot that looked fine, an apparent contradiction with no fix but
  to distrust one of the two. A real run once measured that gap at roughly
  eight seconds, misdiagnosed as the state itself flickering. `finalize`'s
  and `dispose`'s own `status` argument is gone with it: it had no
  remaining use once the second file did.
- **`evidence.screenshots` entries are `{ file, at }`, not bare file
  names.** `at` is the ISO 8601 moment the screenshot actually resolved (the
  same format `started_at`/`finished_at` already use): the fact a second
  screenshot file used to exist to paper over without ever stating it. A
  screenshot's own timestamp is now on the receipt directly, so a reader
  does not have to guess how stale it might be relative to the step's own
  `finished_at`.
- **`sections` entries are `{ label, at }`, and `polls` gained `at`.** A
  label used to say only that execution reached a stage, never when. "When"
  turned out to matter: a receipt can carry a `status: "failed"` next
  to a screenshot that looks unaffected, and without a shared timeline there
  was no way to tell a real state change apart from a read taken before the
  state settled. `sections`' `at` and `polls`' new `at` (alongside
  `waited_ms`) put every stage and every wait on the same absolute timeline
  `started_at`/`finished_at`/`evidence.screenshots[].at` already use, so
  that question has an answer from the receipt alone.
- **User-facing strings across the CLI no longer use an em-dash.** Forty of
  them changed: `nuka check` and `nuka tend`'s finding messages, `nuka
  accept`'s refusal text, and other strings the CLI prints straight to a
  reader trying to find out what went wrong. `nuka accept` alone had eight,
  more than any other command, since every one of its messages is a reason
  someone cannot do the thing they just tried. Anything that greps one of
  these strings for an exact match is affected: 0.x never made the wording
  a contract, but the wording did move, and that is worth recording here.
  The information itself did not shrink: most of the forty became two
  sentences in place of a comma, so a reader gets the same facts, just
  differently punctuated.

### Added

- **`additionalFeatureDirs` config, and a wider static scan.** A step's
  pattern is bound or unbound as a property of the whole project, not just
  of what an unattended `nuka run` would execute today. So an acceptance
  feature, recommended to live outside `featuresDir` precisely so it never
  runs as a regression, made `nuka check`/`nuka tend` report its steps
  `pattern-unbound` even though they genuinely bind. `additionalFeatureDirs`
  (default `[]`) names directories `nuka check` (no argument) and `nuka
  tend` scan in addition to `featuresDir`, without ever executing them.
  `nuka run` still reads `featuresDir` alone. Two findings come with it: a
  configured `additionalFeatureDirs` entry that does not exist
  (`additional-feature-dir-missing`, an error on `check`, a note on `tend`)
  and an accepted feature outside every scanned directory
  (`signed-feature-unscanned`, a `tend` note: deliberately never used to
  widen the scanned set itself, since that would only ever notice a
  feature already accepted at least once, silently missing the one still
  being drafted).
- **A failed step's receipt carries the upstream values it read.** Each
  `used` entry on a failed step's receipt now also carries `result`: the
  full validated result of the receipt it cites, not only the id and step
  name. Diagnosing a failure used to mean opening a second receipt.json for
  every upstream step a `from` or `resultOf` read from; now the one
  receipt that failed already has it. Present only on a failed receipt (an
  `ok` receipt's own `result` already holds whatever value mattered, so
  repeating an upstream one there would be redundant), and carries the
  whole result rather than the one key that was actually read, since a
  diagnosis needs why the value came out that way, not which key was
  cited.
- **`nuka run <feature>:<line>` says that it is a partial run.** Running one
  scenario is the iteration path and is worth taking: a feature's full run
  costs every scenario's minutes. What it is not is a smaller version of the
  same thing: a partial run can never be signed off, so a green one is a
  debugging result. That was already true and was discoverable only at the
  end, when `nuka accept` refused a road that had been chosen several runs
  earlier. It is now said where the line number is given, on stderr, leaving
  stdout's one-record-per-line contract untouched.
- **`nuka accept`'s refusals name what they were decided from.** A run that
  was red, or a feature that only ever had partial runs, now come back with
  the run in question: its id, when it started, and which of its scenarios
  failed, or which lines the most recent partial run covered. The refusal
  reasons themselves are unchanged; what changed is that the next command
  can be chosen against the record instead of guessed at, which is what the
  git-state refusals in the same command already did.
- **`nuka scaffold`'s template stops framing `returns` as "what later steps
  cite".** That framing is the one a first reader adopts, and it drops every
  value the step's own correctness depends on but nothing downstream reads:
  the date it computed, the id it picked, the name it resolved before
  sending. Those are exactly the values a receipt gets interrogated for once
  a run has gone wrong. A step that sends a date nothing cites, computed in
  the wrong timezone, leaves a receipt that cannot say which date it sent.

## 0.0.4 — 2026-08-04

### Added

- **`nuka tend`, for what is rotting rather than what is broken.**
  `nuka check` answers whether a project can run right now, and everything
  it prints stands between the project and a green run — which is what
  makes its output worth reading, and why findings nobody has to act on
  today do not belong there. Printed before every run, they would train
  people to skim past the line that did have to be acted on. `tend`
  answers the other question, read at a different moment: is this
  vocabulary, and the record it produced, still healthy.
  One finding is an error and exits non-zero — a sign-off that no longer
  matches the code it froze: a frozen `result` that no longer passes its
  step's current `returns` schema, a frozen feature source that no longer
  matches the file, a cited step gone from the vocabulary, or a record that
  cannot be read at all. A record that has quietly stopped meaning what it
  says is worse than no record, because it is still being counted.
  Five are notes a project is allowed to carry: a `from` no occurrence
  exercises, a patterned step no feature binds, a schema field with no
  `.describe()`, a step with no `rationale`, a configured parameter type no
  pattern uses. The middle two are aimed at the agent rather than the
  reader — `nuka describe` is how an agent learns what a field means and
  whether it may rewrite a step, and both go quiet when those are missing.
  Findings state facts and never instruct: a `from` no feature exercises
  may still be reached through `nuka do --use`, so the note says what is
  true and leaves the decision where it belongs.
  It opens with where the bed is — how much of the vocabulary is typed
  rather than still compat, and how much of what a step could declare is
  declared. That is not a finding and does not touch the exit code; a suite
  mid-migration is in a normal state. It exists because the information was
  already there and unread: a receipt's `world` and `declared` counts do
  shrink as a suite promotes, which is true and useless as a way for a
  person to see progress. `--json` names the compat steps rather than
  counting them, since what reads it is assembling work.
- **`from` on `defineStep`, and the binding-order check it buys.** Passing a
  value from one step to the next had exactly one shape: declare the args key
  optional, and fall back to `ctx.resultOf` inside `run`. That worked, and
  cost three things — boilerplate per dependency, an `args` schema that
  called a key optional when the step actually required it, and a dependency
  no tool could read, so a scenario binding the consumer before the producer
  was indistinguishable from a correct one until minutes of real browser time
  had been spent on it. `from: { projectId: [createProject, "id"] }` states
  the same fact as data: this args key is the `id` of whatever that step
  returned earlier in this scenario. A pattern capture still wins, the value
  is filled in before args validation — so the key stays *required* and the
  schema goes back to describing what the step demands — and `nuka check`,
  plus `nuka run` before it executes a scenario, verifies the producer
  actually appears earlier in the same pickle, Background included. A
  required key with neither capture nor producer is an error, since that run
  could only fail args validation anyway; an optional one is silent, because
  the schema already said the value may be absent and warning about a
  contract being honored is noise. A key name, never a selector function:
  a name survives into `nuka steps --json` and `nuka describe` as
  "`projectId` ← `createProject.id`", which is what lets an agent assemble
  an order nobody told it, and what `check` reads.
  A key may list several mutually exclusive producers —
  `[[createProject, "id"], [importProject, "projectId"]]` — for a value
  reachable two ways, so the consumer stays one step instead of splitting
  into two. No priority comes with them: no declaration order, no
  most-recent rule reaching across different steps. The check requires that
  exactly one listed producer is bound earlier in the scenario, and two or
  more is an error whether the key is required or optional — a schema gets
  to say a value may be absent, but none asked for "either of these, and
  the feature file cannot tell you which". A scenario that genuinely
  exercises both producers is not describing alternatives at all and gives
  each its own key. `ctx.resultOf` is unchanged and stays for the reads a
  key name cannot express — a value needing reshaping, a read decided at
  run time, a whole result used as one.
- **`nuka do <step> --use <receipt-id>`** (repeatable) supplies a `from` key
  from an earlier execution's result, so a chain assembled by hand across
  several `do` calls no longer means hand-writing JSON from the previous
  receipt. The upstream step's name is not written on the command line
  because the receipt already carries it: nukadoko reads which step that
  receipt records, finds the `from` entries pointing at it, and takes the
  named keys out of its stored `result`. `--args` still wins for the same
  key. A receipt whose step no `from` entry names, or whose execution
  failed, is an error rather than a silent no-op — a failed step never
  produced a validated result to read.
- **A `Step` that discovery never registered is now an error rather than a
  permanent `undefined`.** Both `from` and `ctx.resultOf` identify the
  upstream by the `Step` object's own identity, so a step reached through
  `await import()` resolves to a different instance than the one discovery
  registered and matches nothing. That used to be silent: `resultOf` simply
  returned `undefined` forever, with no failure to trace back to the import.
  `from` names its upstream statically, so `nuka check` reports it and
  `run`/`do` refuse to execute the step at all; `resultOf` can only be
  caught at the call, where it now throws and names the dynamic-import
  mistake. A registered step that has not run yet still returns `undefined`
  — that is a state, not a mistake.
- **`required_env` on every receipt.** `ctx.requireEnv()` is the one call
  site the library controls on the way to a required environment variable,
  so the names passed through it are recorded as a measurement rather than
  derived by reading step sources: deduplicated, in first-read order,
  omitted when empty — the same shape `used` and `sections` already have.
  Names only, never values, since a value can be a secret. Recorded before
  a missing key throws, so a run that failed for one still reports what it
  asked for. A step reading `ctx.env[name]` directly leaves no trace: that
  path is a plain object no code here mediates. Nothing reconciles these
  names against anything yet — there is no contract on the nukadoko side to
  reconcile them with, and the shape of one should be decided against what
  actually gets measured rather than ahead of it.
- **`browserContext` and `requestContext` config keys.** `newContext`'s
  options had no way in at all, which left `ignoreHTTPSErrors` unreachable:
  a project behind a self-signed certificate could use neither `ctx.page()`
  nor `ctx.request()`, with no workaround from inside a step. Two keys
  rather than one, because `browser.newContext()` and
  `playwrightRequest.newContext()` take two different option types — even
  an option both accept is not the same type on each side, so one shared
  key would mean hand-writing a union instead of deferring to Playwright's
  own types. `baseURL` and `storageState` are rejected on both, with a
  reason in the error: `config.baseURL` is meant to be the only place a
  base URL is stated, and the session mechanism owns `storageState`.
- **Acceptance records end with a `## Declared vs observed` section.** The
  material for that comparison was always in the record — every receipt it
  embeds carries both `mutates` and `observed` — and nothing performed it,
  so a wrong declaration stayed falsifiable but never falsified. The
  section lists every step that declared `mutates: false` and was measured
  making a write. It states the raw fact and no verdict, because a step
  that reads over POST lands there on every acceptance by design. It never
  refuses: the seven refusal conditions are unchanged. It is present even
  when nothing disagrees, so "compared, found nothing" stays
  distinguishable from "never compared", and compat steps are counted
  separately rather than folded into the clean case.
- **`nuka init` creates `<stateDir>/allure-results/`.** Allure's CLI
  refuses to start against a results directory that does not exist, so
  `allure watch` failed on any project that had not run yet — which
  inverts what `watch` is for, since its whole point is to already be
  running while a run happens. An empty directory is enough for it.

### Changed

- **Three findings moved from `nuka check` to `nuka tend`.**
  `parameter-type-support-origin`, `secrets-public-key-unknown`, and
  `secrets-redact-key-unknown` all describe a run that will succeed, so by
  the line the two commands are split on — is this something to know
  *before* this run — they were on the wrong side. The first is the clearest
  case: it appears for as long as a suite has any compat glue left, which is
  a normal state to be in, and printing it before every run trains people
  past the lines that do stop one. The codes are unchanged, so the move is
  a change of address rather than of vocabulary.
  Their neighbours stay on `check`, and the contrast is the point:
  `secrets-redact-key-too-short` and `tracked-secret-looking-key` both mean
  plaintext reaches a log the moment the run starts, which is exactly
  something to know beforehand. So does `then-compat-step` — a compat step
  in Then position is a live tension about this run, and promoting it is
  only one of the ways to resolve it.
- **A receipt's `used` names the step beside each receipt it cites.** It was
  a bare list of receipt ids, which made an acceptance record unreadable
  without resolving every id against other files — files that are local
  working records under `.nukadoko/`, while a sign-off is meant to outlive
  them. Each entry is now `{ "receipt": "rcpt-…", "step": "create-project" }`.
  The step name is redundant with the cited receipt on purpose: a record
  that has to be joined against something else to be read is a worse record
  than one that is legible alone. Deduplication by receipt id and first-read
  ordering are unchanged, as is omitting the key entirely when nothing was
  read. `used` also now covers every way a value can be drawn from an
  earlier execution — a `from` injection and a `nuka do --use` receipt, not
  only a `ctx.resultOf` call. **This is a breaking change** for anything
  reading `used` out of a receipt or out of the Allure report's "used
  receipts" parameter.
- **`nuka steps`' text output is formatted for a terminal.** It was one
  tab-separated line per step, which real vocabularies push to 120-145
  characters; an 80-column terminal soft-wraps that with no indentation, so
  a reader cannot tell where one step's row ends. Output is now one
  blank-line-separated block per step, wrapped to the terminal's width,
  with continuation lines indented one step deeper. Wrapping happens at
  space boundaries only and a single over-wide word is left unsplit, since
  a pattern is a cucumber-expression or a regex and splitting one mid-word
  makes it uncopyable. **This is a breaking change for anything parsing
  that output** — `--json` is unchanged and is the machine-readable path.

### Fixed

- **`ctx.request()` no longer requires a `baseURL`.** It threw when
  `config.baseURL` was unset while `ctx.page()` on the same ctx passed the
  same undefined value through and worked. Playwright's own
  `request.newContext()` treats it as optional, so the requirement was
  nukadoko's own addition — and a suite talking to several hosts by
  absolute URL has no single baseURL to name, so satisfying it meant
  writing something untrue into the config. A step that passes a relative
  path with no baseURL configured now fails on Playwright's own call.

### Documentation

- How to actually view the report: `allure watch` (live — it re-renders as
  a run writes), `generate`, and `open`, verified against this repository's
  own results. Every command passes `--output .nukadoko/allure-report`,
  because Allure defaults that to the current directory and would otherwise
  leave a generated report in the repository root, un-ignored.
- Upgrading before 0.1 needs `npm install -D nukadoko@latest`: npm writes
  `^0.0.x`, and a caret pins the patch there, so `npm update` never moves
  off the first installed version.
- The secrets rule — git classifies env files, untracked means secret
  source, tracked means plain configuration — now appears in the README
  rather than only in the spec.
- How a step stays runnable under `nuka do` and still chains in a scenario:
  an optional argument with a `ctx.resultOf` fallback, plus the rule that
  makes it work (a schema key with no capture must be optional, and
  `nuka check` does not catch a required one).
- The spec now states that nukadoko never reconciles `mutates` against
  `observed` itself, and why automating that claim is not on the table.
- README.ja.md glosses each English heading in Japanese.

## 0.0.3 — 2026-08-03

### Changed

- **`mutates` is now a declaration nukadoko trusts, not a verdict it derives
  from measurement.** A Then-position step that observes a network write no
  longer fails, and neither does one that writes under a `read-only`
  environment. Write detection runs on HTTP method, which is a proxy for
  write semantics rather than the semantics itself: GraphQL, RPC-over-POST,
  and most vendors' query endpoints implement pure reads over POST, so a
  truthful `mutates: false` step calling one was counted as writing, barred
  from `Then`, and unusable read-only — with no escape hatch. The
  distinguishing signal is protocol-specific every time and invisible from
  the HTTP layer, so there is no general rule to widen the proxy with.
  Everything is still recorded: `observed` remains on every receipt, beside
  `mutates` in the Allure table, with every call in `http.jsonl`. A wrong
  declaration stays falsifiable after the fact, which is why trusting it is
  not the same as abandoning measurement.
- Declaration-based gates are unchanged: a `read-only` environment still
  refuses a declared mutator before it runs, and `nuka check` still warns
  when one is bound in `Then` position.

### Removed

- `then_mutated` and `read_only_violation` are gone from `ErrorKind`. Nothing
  assigns them any more, and a closed vocabulary that lists unreachable
  values is a lie about what a receipt can say. `categories.json` and the
  bundled `allurerc.mjs` ship seven rules instead of nine.

### Added

- `rationale` on `defineStep`: why a step is implemented the way it is, and
  what was rejected. Shown by `nuka describe`, never in `nuka steps`' listing
  (which stays one line per step), and never on a receipt (it describes the
  contract, not an execution).
- `ctx.requireEnv(name)` returns `string` by throwing when a variable is
  unset or empty, so a step reading a required value stops writing its own
  presence check — and stops phrasing the failure differently in every
  project, which matters when agents are the ones reading it.
- `ctx.section(label)` marks a stage inside a step; the receipt carries
  `sections`, the labels in call order. A failed step's array ends at the
  last stage it entered, so a long step finally says where it stopped.
- `nuka init --features-dir <dir>` for a project that doesn't use the
  default layout, writing `featuresDir` into the generated config as well as
  creating the directory.
- `nuka check` reports a glue file it cannot import (`step-file-import-failed`,
  carrying Node's own message) and keeps checking the rest of the project,
  instead of dying on the first one. It also reports unsupported hook tag
  expressions. A migrating suite's normal state is "some glue is still
  broken", which is exactly when a migration dashboard has to keep working.
  The undefined-step errors that a missing file's vocabulary would cause are
  suppressed while any import failed, with a warning saying how many were
  held back.
- `config.browser` takes Playwright's own `LaunchOptions` and passes it to
  `chromium.launch`. It was `unknown` before, with only `headless` read out
  of it, so anything else written there was silently ignored.
- `nukadoko/compat` exports `Status`, `AfterStep`, `IWorldOptions`, and
  `ITestCaseHookParameter` — every remaining name the compat audit counted
  except `setParallelCanAssign`, which stays unsupported by decision:
  nukadoko has no parallel execution, so accepting the call would leave a
  suite believing a rule was in force while nothing enforced it. `AfterStep`
  runs once per executed step (never for a step that was skipped) and its
  record entry carries `step_index`.

### Fixed

- `poll`'s signature said `fn` and `poll` returned the same type, while the
  implementation treats `undefined` as "not ready yet". Passing
  `() => Promise<Job | undefined>` therefore typed `poll` as possibly
  returning `undefined`, which it cannot do, and callers under `strict` had
  to assert it away. Only the parameter type changed; the body is untouched.
- `nuka check`'s `parameter-type-support-origin` reported an absolute path in
  `file` where every other issue reports one relative to the project root.

### Packaging

- `docs/` ships in the tarball. The README and the migration guide both link
  to `docs/spec.md` relatively, and from an installed copy those resolved to
  nothing — which undercut the one thing this package says about itself,
  that the design and its limits live in a single place you can reach.
  `examples/` stays out (316K, and it carries generated artifacts); links to
  it are absolute now.

## 0.0.2 — 2026-08-03

### Fixed

- `nuka --version` printed the version of whichever project was running the
  CLI rather than nukadoko's own. yargs was never told a version, so its
  default resolution walked up from the current working directory: a
  consumer whose package.json said `9.9.9` got `9.9.9`, and one with no
  version field got `unknown`. It now reads this package's own
  package.json, resolved from the module's own location.

### Added

- The cucumber-messages `meta` envelope carries `implementation.version`.
  It was omitted in 0.0.1 only because nothing here could read the
  package's own version at runtime, which is the same gap the fix above
  closed.

## 0.0.1 — 2026-08-03

First published version. Covered by 523 tests.

### Typed steps

- `defineStep` with zod schemas for `args` and `returns`, validated at the
  run boundary, and named capture (`{name:string}`) so reordering two
  same-typed values in a pattern cannot silently swap them.
- `ctx.resultOf(step)` reads a previous step's validated result by the Step
  object's identity rather than by name, which makes the dependency a static
  import as well as a receipt entry.
- `mutates` is declared per step and checked against what the run observed:
  a Then-position step that writes fails on the measurement, not on the
  declaration.

### Receipts

- Every execution writes a receipt: the validated result, the network reads
  and writes the tool itself observed, evidence, environment, and target
  version.
- `nuka accept` freezes one green run as a committed record beside its
  feature. Execution and sign-off stay separate commands; failing runs are
  not recorded.

### Running

- `nuka init`, `scaffold`, `steps`, `describe`, `do`, `check`, `run`,
  `accept`, `session`, and `skill path`. Every command has a `--json` form
  or machine-readable output where it makes sense.
- `nuka check` reports duplicate patterns, ambiguous steps, undefined steps,
  and bare `{string}` captures before anything runs.
- Sessions, environments (`--env`), and secrets loaded from configured env
  files.

### Compat

- `nukadoko/compat` runs an existing cucumber-js suite by switching one
  import, keeping pattern syntax, hooks, and the World working while
  receipts are measured underneath. Switching the import back returns a
  plain cucumber-js suite.
- ESM only: `require("nukadoko/compat")` fails outright, so a CommonJS suite
  needs a module-format change first.

### Reports

- Allure emitter, filling the report from receipts with no per-project hook
  wiring, including the validated per-step result that classic Cucumber
  discards.
- cucumber-messages (NDJSON) emitter, so existing formatters and JUnit-based
  CI keep working.

### Skills

- Two skills following the [Agent Skills specification](https://agentskills.io/specification):
  `acceptance` (a ticket's criteria through to a committed record) and
  `migration` (moving a cucumber-js suite across in two stages). Neither
  writes down what the CLI can answer.

### Not in this release

Compat gap detection in `nuka check`, an AI-assisted glue converter, and
scenario harvesting. See the [roadmap](https://github.com/meganemura/nukadoko/blob/main/docs/spec.md#roadmap).
