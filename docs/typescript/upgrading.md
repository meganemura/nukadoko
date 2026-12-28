# Upgrading nukadoko

For a project already running on nukadoko, moving to a newer release.
Coming from a cucumber-js suite instead? See
[docs/typescript/migration.md](migration.md); that door and this upgrade are
different questions for different readers.

## How to upgrade, every time

This part does not change release to release.

- **Upgrade command**: run `npm install -D nukadoko@latest`. npm writes a
  caret range during installation. While the major version is `0`, a caret
  also pins the minor (`^0.14.1` allows `0.14.x` only; for `0.0.x` it pins
  the patch), so `npm update` alone never moves beyond the initially
  installed minor. While nukadoko is 0.x, any release can change the public
  API. Read the
  [changelog](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md)
  instead of relying on the range for safety.
- **The completion condition is `nuka check` reporting green, not `tsc`
  passing.** A step can stay completely type-valid under `tsc` and still be
  refused by `nuka check`: a step's `run()` that takes an undestructured
  first argument, for one, typechecks fine but is rejected outright, since
  `check` reads a step's static shape more strictly than the type system
  does. `tsc` clean is not the signal to stop upgrading; `nuka check` green
  is.
- **`nuka steps` and `nuka describe` still read the vocabulary mid-upgrade.**
  One step file that fails to import does not take either command down:
  what discovery could still read comes back, and what it could not is
  named on stderr and in `import_failures` (`nuka steps --json`'s top level
  is `{ schema_version, steps, import_failures }`, not a bare array).
- **`needs_inferred` reads even from a step nobody has touched yet.** A
  step whose `run()` still takes an undestructured first argument gets a
  best-effort `needs_inferred` list, read lexically from that argument's
  own member accesses, so a fixture inventory does not have to be built by
  hand while the upgrade is in progress.
- **`nuka check`'s findings are grouped, not repeated.** A finding that
  applies to more than one file (`step-file-import-failed`, for instance)
  prints its message once, followed by the sorted file list, instead of
  once per file.
- **Order**: upgrade the package, run `nuka check`, fix what it names, run
  `nuka run`, repeat until both are green.
- **Across several releases, read every section from yours up, and the
  newest one wins.** Each section below describes its release as it
  shipped. A command, a flag, or an exit code that an older section names
  can have been removed or changed by a later one: in the newest release,
  a refusal exits 2, and `nuka clean` takes no `--records`, `--cache`, or
  `--export`.
- **A release with no section below needs no action.** 0.4.1, 0.6.0,
  0.13.1, 0.14.0, 0.19.0, and 0.20.0 are such releases (0.19.0 and 0.20.0
  only added or fixed things, and changed no exit code, config key, or
  step contract). Start reading at the first section whose range ends above your
  version: a project on 0.13.0, 0.13.1, or 0.14.0 starts at "0.14.0 to
  0.14.1", and one on 0.18.0, 0.19.0, or 0.20.0 starts at "0.20.0 to
  0.21.0".

## 0.29.0 to 0.30.0

- **One pass of a run against one program is a system, not a world.** The
  word was nukadoko's own for one pass of the scenarios against one
  program, started for one environment and one tree, and cucumber-js gives
  the same name to the per-scenario `this` object the compat door carries:
  two different things under one word, and the reader who already knows
  cucumber reads the wrong one. Nothing about how a run works changed.
  What a project writes and reads did:

  - `nukadoko.config.ts`: the `{world}` placeholder is `{system}`. A field
    that still writes `{world}` is not a gap, since nothing fills a name
    nukadoko does not know, so it has its own error:
    `program-placeholder-renamed`, which `nuka check` reports and
    `nuka run` and `nuka do` refuse with before any command runs, naming
    the field and `{system}`.
  - The types a program imports: `ProgramWorld` is `ProgramSystem`, and
    `ProgramWorldPlace` is `ProgramSystemPlace`. What a `setup` or a `url`
    function receives is the same value under the new name.
  - `run.json`: `worlds[]` is `systems[]`, `table.worlds` is
    `table.systems`, a cell's and a scenario execution's `world` is
    `system`, a step record's `world_name` is `system_name`, and a claim's
    `after_world_stop` is `after_system_stop`.
  - The run directory: `worlds/<environment>/` is
    `systems/<environment>/`, and `nuka do` keeps its record's program
    files under `system/`, not `world/`.
  - A redacted record writes `{{secret.SYSTEM_TOKEN}}` where it wrote
    `{{secret.WORLD_TOKEN}}`, and an unjudged events claim's gap word is
    `system-unread`, not `world-unread`.
  - stderr opens those lines `system <name>:` where it opened
    `world <name>:`.

  A script that reads a run, a CI step that uploads a path under the run
  directory, and an assertion on a redacted value take the new names.
  cucumber-js's `World` keeps its name wherever the compat door is what is
  being written about: the class and its constructor, `defineWorld`,
  `setWorldConstructor`, `worldParameters`, the `world_invalid` failure
  kind, the `duplicate-world` and `world-setup-failed` codes, and the step
  record's own `world` field.
- **A system's program is a list of services, and its record moves with
  it.** A program that writes no `services` is one service named `main`,
  so its config needs no change. What moves is where the record keeps
  what that service did:

  - `run.json`'s `systems[]` keeps `name`, `tree`, `url`, and `error`,
    gains `primary`, and keeps only `setup_ms` and `stop_ms` in
    `timings`. `commands`, `log`, `program_log`, `events`, `lists`, and
    the `build_ms`, `prepare_ms`, `serve_ms`, and `lists_ms` timings move
    to `systems[].services[]`, where `main` is the only entry. A script
    that read `systems[0].log` reads `systems[0].services[0].log`.
  - The system's log moves from `systems/<environment>/program.log` to
    `systems/<environment>/main/program.log`, its copy of the execution
    events from `systems/<environment>/events.jsonl` to
    `systems/<environment>/main/events.jsonl`, and `{dir}` names
    `systems/<environment>/main/`. `nuka do` keeps the log at
    `system/main/program.log` beside its record.
  - A step's `observed.program_log` is
    `{ trace_id, stamped, services: { main: { lines, file, stamped } } }`,
    and the slice beside the record is `program-log.main.txt`, not
    `program-log.txt`. The late lines are in `program-log-late.main.txt`,
    and `run.json`'s step carries `program_log_late: { main: { lines,
    file } }`.
  - A system at a `url` records `observed.program_log` as
    `{ trace_id, stamped, services: { main: null } }`, where it was
    `null`, so a step's count of stamped requests is there too.
  - A step may now write evidence named `program-log.txt`. A name of the
    shape `program-log.<service>.txt` or `program-log-late.<service>.txt`
    is refused with `ReservedEvidenceNameError` instead, for any service
    name.

  A reader that opens these files by path, such as a CI step that uploads
  `program.log` or a script that reads `program-log.txt`, takes the new
  path.
- **A step's execution events are keyed by service too.** Every service
  that names `{events}` gets a file of its own and is read, where only
  the primary service's file was. A program of one service needs no
  change to its config, and its records move:

  - `observed.events` is
    `{ trace_id, stamped, services, process_spans, whole, open }`, with
    `mcp_spans` when the step sent an MCP call. `lines`, `file`,
    `kinds`, `stamped`, `stamped_spans`, `unreadable`, `unowned`, and
    `process_requests` are in `services[<name>]`, where `main` is the
    only entry for a program of one service. A script that read
    `observed.events.lines` reads
    `observed.events.services.main.lines`. A service whose events
    nukadoko does not read, one at a `url` or one that names no
    `{events}`, has `null` for its entry.
  - `whole` and `open` stay where they were, one answer for the step.
    A gap about one service carries `service`, so a reader that matched
    a gap by `gap` alone still matches, and one that printed a gap's
    sentence reads the service in it.
  - The step's slice beside the record is `events.<service>.jsonl`, not
    `events.jsonl`, its late lines are in
    `events-late.<service>.jsonl`, and `run.json`'s step carries
    `events_late: { main: { lines, file } }` where it carried
    `events_late: { lines, file }`.
  - A step may now write evidence named `events.jsonl`. A name of the
    shape `events.<service>.jsonl` or `events-late.<service>.jsonl` is
    refused with `ReservedEvidenceNameError` instead, for any service
    name.
  - A `flags` row in `run.json` carries `service`, and so does every
    `path` entry and request. A script that joined a flag by `name` and
    `side`, or a path key by its fields, reads `service` too: a key
    with no service is never the same key as one that has it.

  A reader that opens a step's events by path, or compares path keys
  between two runs, takes the new shape.
- **An environment that writes `url` no longer takes the top level's
  `build`, `prepare`, or `root`.** Those are for the code the top level
  starts, and a `url` reaches code nukadoko does not start, so a run
  against a deployed server builds nothing. The `build: []` and
  `prepare: []` such an environment wrote to stop them can go; they still
  read. An environment at a `url` that counted on the top level's
  `prepare`, to seed the deployed server for one, writes its own
  `prepare` now. The same holds for a service an environment moves to a
  `url` under its own `services`.
- **A system's `setup` has to return a JSON value, or nothing.** What it
  returns now reaches every step as the `setupResult` fixture, so it
  crosses to a `--concurrency` worker and into `run.json` as JSON. A
  `setup` that returned something else, a `Date` or a class instance among
  them, failed nothing before, because nothing read the value; it fails
  the system with `program-start-failed` now, naming the path of the part
  that cannot cross (`setup returned a value that is not JSON at
  .customer.created`). A `setup` that only prepares data and happens to
  return its last expression returns nothing instead, or the JSON value a
  step should read.
- **`exit_code` and `duration_ms` of a step record's
  `observed.processes[]` entry are optional.** The entry of a command a
  system's `stepsReach: "url"` refused holds `refused: "steps-reach-url"`
  and neither of them, since a measurement of a process that never ran
  would be a lie. A script that read `exit_code` from every entry reads it
  as optional, and treats an entry that carries `refused` as a command
  that did not run.
- New, and nothing to do: `stepsReach` says how far the code that runs
  with the scenarios may reach into the program, `"any"` by default, which
  leaves every helper as it is. An environment or a program that declares
  `"url"` refuses `runCommand` with `CommandRefusedError`, records the
  command it did not start, makes that execution's cell `broke`, reports
  `command-refused` in the run, and reports `steps-reach-command` from
  `nuka check`. A step reads the system's test tenant from the
  `setupResult` fixture, whose shape a project declares once by augmenting
  the `SetupResult` interface, and `setup` receives `services` and
  `conditions` to make it. See "Steps reach" in
  [docs/spec.md](../spec.md#steps-reach).
- New, and nothing to do: an events key of a claim step takes `service`
  to count one service's lines alone, the new gap `service-unrecorded`
  names a service the step sent a request to whose events are not read,
  and `nuka check` reports `events-service-unknown` for a `service` no
  service of a system the run would start has. A line of a step's
  http.jsonl names the `service` that answered it. See "Execution
  events" in [docs/spec.md](../spec.md#execution-events).
- New, and nothing to do: a program can name several services (`services`,
  `primary`, `root`, `external`), reach one from another through
  `{service.<name>.url}` and `{service.<name>.port}`, and a step reads
  them in the `services` fixture. `nuka check` reports
  `program-service-root-missing` for a service whose `root` is no
  directory. A service whose code is a checkout outside the repository is
  built once for head's system and the base's under `nuka run --base`, and
  the run records the commit it had checked out. See "Services" in
  [docs/spec.md](../spec.md#services).

## 0.26.0 to 0.27.0

- **The program moves into the config.** `nukadoko.program.ts` and
  `defineProgram` are gone, and the program under test is `program` in
  `nukadoko.config.ts`: a function that returns the object
  `defineProgram` took. A project root that still holds
  `nukadoko.program.ts` or `nukadoko.program.mts` stops every command,
  `nuka check` included, with exit code 2:

  ```text
  refused	program-file-moved	-	nukadoko.program.ts is no longer read: the program under test is part of nukadoko.config.ts now, so nukadoko does not start what nukadoko.program.ts describes.
    fix: Move what nukadoko.program.ts describes into nukadoko.config.ts as its program, and delete nukadoko.program.ts; CHANGELOG.md, under "The program moves into the config", shows the move.
  ```

  Move the object into the config, and delete the program file:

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

  A helper or a constant the program file declared moves above
  `defineConfig`. A config that still imports `defineProgram` is
  refused with `config-invalid`. A `--base` ref from before the move
  needs nothing: the run still reads that ref's program file for its base
  system. The upgrade is done when `nuka check` is green.

## 0.25.0 to 0.26.0

- **A scenario whose claims held is `broke` when the program failed
  underneath it.** A cell whose steps all passed reads `broke@<line>`
  when one of them got a response with a status from 500 to 599, its
  page threw an error nothing caught, or (where the program writes
  execution events) the program reported an `error` with `handled:
  false`, and no `@expects:` tag of the scenario names that failure. Its
  row is `failed`, the run exits 1, and an `unexpected-failure` finding
  names the step, the status and its URL, the page error's name, or the
  class. Fix the program. A scenario that causes the failure on purpose
  (a maintenance page, an error boundary, a declined card) names it on
  its Scenario line, `@expects:status=503`, `@expects:page-error=TypeError`,
  or `@expects:error=<class>`; the finding's `fix:` line spells the tag
  (see "Failures underneath" in docs/spec.md). `nuka check` reports a tag
  that does not read as `expects-tag-malformed`, which stops a run.
- **Under `--base`, an `@expects:` tag is part of the criterion.** Adding
  one makes the criterion `changed`, so it needs proof at the base. A
  scenario tagged only to move across this release did not change its
  behaviour: tag it `@held` too, so its base cell passes under the same
  tag, or land the tags in a change of their own before the change a
  reviewer reads.
- **A test that asserted a run exits 0 while its page throws** now sees
  exit 1; tag the scenario with the name the step record's
  `page_events.page_errors` shows, or stop the throw.
- **run.json gains fields a strict reader may not know:** a step's
  `underneath`, a scenario's and a table row's `expects`, a cell
  `reason` that names a failure underneath, and the finding codes
  `unexpected-failure` and `expects-unseen`. A step record's page error
  gains `name`. A run in which a failure underneath turned a passed
  cell `broke` prints the `criteria:` line after the count line, as a
  run with a control does.
- **A file named `INTENT.md` at the repository's top is read under
  `nuka run --base`** when the base does not hold the same text
  (docs/intent.md). A project that already keeps an unrelated file under
  that name and changes it in a branch gets `intent-unread`, which fails
  the run; rename the file.
- **A writer's own kinds (`x_...`) take part in paths.** A program that
  emits its own events sees them under "Changed paths" and in run.json's
  `paths` when their count differs between the base and head, and a
  path entry's `kind` can now be such a kind. A criterion that differs
  only in them was `same` before and is `changed` now.
- **`explained_by` in run.json's `paths` can be `"intent"`,** and a
  difference can carry `intent`, the row that declares it. A job that
  treated every value other than `"criterion_change"` as `null` reads
  `"intent"` as declared.
- **Each Then that reads a page takes 50 to 100 ms longer,** since it
  keeps a view of each open page right after its judged reading
  (`judged_view`, see "What the pages showed" in docs/spec.md). A step
  whose `timeout` left no room for that, or a `poll` whose timeout is that
  close to the step's, gets the room back with `judgedView: false` in
  `nukadoko.config.ts`, which also saves the files.
- **The run summary's verdict table gains a `seen` column** when a Then
  of the run can be seen, and Claims entries and red rows' failure lines
  end in `seen` links. A job that parses `summary.md` by column reads the
  last column as `seen`, or reads `run.json`'s `table` instead.
- **The run summary moved its gap sections into one.** "Scenarios with
  no claim", "Unmeasured actions", the line under the table that counts
  criteria `--env` left out, and the condition lines `check: skipped`,
  `program log of system ...`, and `events of system ...` are gone; each
  is an entry under "What this run does not show", right after the
  table's reasons. A job that searched `summary.md` for one of those
  headings or lines reads run.json's `limits` instead, by `kind`
  (`no-claim`, `unmeasured`, `after-record`, `left-out`,
  `check-skipped`, `unrecorded-log`, `unrecorded-events`). A test that
  asserted stderr ends with the count line now sees a `limits: ...`
  line after the findings when the run has a limit.
- **`judged` is a reserved evidence name.** `evidence.attach("judged", ...)`
  and `evidence.path("judged")` throw `ReservedEvidenceNameError`, since
  the view goes in that directory. Pick another name.
- **run.json gains enum values a strict reader may not know.** A claim's
  `outcome` can be `for-judgment`, a scenario's `claims` can count
  `for_judgment` and its `judged_by` can be `"judgment"`, a table row
  can carry `judgment`, the table `judgments_changed` under `--base`,
  a claim `value_digest`, and `limits` the kind `judgment` (see
  "Judgments" in docs/spec.md). A job that rejects an unknown value
  accepts these; one that counts `held` claims to decide a scenario held
  reads `for-judgment` as passed but not held. Nothing changes for a
  project with no `judged-as` claim.
- **`judgments/` at the project root is where `nuka judge` writes.** A
  project that keeps an unrelated directory under that name and starts
  using `judged-as` moves it, since `nuka run` reads
  `judgments/<feature path>.json` for each feature that asks for a
  judgment and fails with `judgments-unread` on a file it cannot read.

## 0.24.0 to 0.25.0

- **A claim that a key an earlier step's `returns` dropped could change
  is `unjudged` where it held,** and the scenario fails on it. The run
  reads the keys the producing step's record names in `returns_dropped`,
  and the reason names the step, the place, and the keys. Declare such a
  key in `returns` as optional (`password: z.unknown().optional()`), or
  declare the object with `z.looseObject`, which keeps every key, so the
  claim judges the key, or claim only the fields that matter with
  `has-fields`. A claim through a `z.strictObject` is judged as before.
- **`nuka do --use` of a record an earlier nukadoko wrote reads the
  producer's `returns` in its place,** since such a record has no
  `returns_dropped`, and leaves a claim on an object that a `z.object`
  there parsed `unjudged` wherever a key it does not declare could
  change it. Run the producing step again with `nuka do` and pass the
  new record id to `--use`.
- **A broken `equal` line on two lists with an item inserted or removed
  names the items the two do not share in order,** where it ended with
  the first difference by place (`; 1 actual item is extra:
  ["4","chair","2"] (item 3)` where it read `; first difference at 3.0:
  actual "4", expected "3"`), and a line on two lists that hold the same
  items in another order starts its first difference with `the same
  items in another order, `. No verdict or exit code changes, and no
  step file changes. Update a script that matched the old text.
- **A count claim on the events of a step that ran a command-line tool
  is judged where it was `unjudged`,** once each `runCommand` process
  the step ran has closed with no process of its group left. Such a
  claim now holds or breaks: read the reason of one that breaks, since
  it counts what the tool's requests did. A step whose tool leaves a
  helper running in its process group keeps `processes-unbounded`, as
  before: stop the helper before the step ends, or start it from a
  fixture, when the step's events should be whole.
- **Inside a step on POSIX, a `runCommand` process has no controlling
  terminal,** since it runs in a process group and a session of its own.
  A tool that prompts on the terminal fails there: give it the answer
  through `input` or `env`. A reader that compares the entries of
  `observed.processes` whole adds the key `group`.
- **Two claims that could hold are refused before the run,** and a
  scenario that passed on them fails `nuka check`. An `each` whose
  `where` compares an item's value in order (`greater-than`, `at-least`,
  `less-than`, `at-most`), or with `not-equal` against a literal, and
  claims `is-a` of a kind that is that value's JSON type alone, such as
  "every item over 10 has a number price", held whatever the data was:
  `defineStep` refuses it now, and the run breaks the pair when the line
  fills the kind or the compared value. Claim what the value is beyond
  its type, or drop the `is-a` claim. A `lacks-field` claim, or a `where`
  that selects by one, on a value the claim step's own `args` declares
  as a `z.object` that does not declare the field is
  `claim-args-dropped`: declare the value with the producing step's own
  schema (`user: signUp.returns.shape.user`) or with `z.looseObject`. The other new
  refusals and findings name claims that never held, so a scenario that
  passed meets none of them.
- **MCP calls: a fixture that connects an MCP client can make each call
  part of the step record.** Nothing changes for a client as it is
  connected now. Pass its transport through `measureMcp` from
  `nukadoko`, in the fixture that builds it:
  `await client.connect(measureMcp(new StdioClientTransport({ command, args })))`.
  Each call a step sends is then a line of the step's `mcp.jsonl`, and
  carries the step's trace context in `params._meta.traceparent`. Over
  streamable HTTP to the system, the program's lines for the call are the
  step's, and a count claim on them can be exact. Over stdio, an exact
  count claim on the server's work is `unjudged` (`mcp-unbounded`):
  claim `at-least`, or reach the server over HTTP. A transport written
  inside the `connect` call cannot be wrapped, and `nuka check` names
  it as the note `mcp-transport-unmeasured`: build it first, then pass
  it through `measureMcp`. See docs/spec.md "MCP calls".

## 0.23.0 to 0.24.0

- **`run.json`'s `counts` always has `stopped`,** 0 for every run but a
  walk (`nuka run --step`). A reader that compares `counts` whole adds
  the key. Outside a walk, `failed` counts what it counted before.
- **A walk adds a scenario status, a cell outcome, and a hook status,
  under `--step` only.** A scenario a person stopped is `status:
  "stopped"` with its cell `stopped`, and an After hook there gets
  `result.status` `SKIPPED`, which the compat `HookParameter` type now
  allows. A run without `--step` writes none of them. Change code only
  where it reads `run.json` with a switch that refuses a status it does
  not know, or where an After hook narrows `result.status` to `PASSED`
  or `FAILED`.

## 0.22.0 to 0.23.0

- **`nuka scaffold --then` writes a claim for a line that states its value
  with a number word,** given one `z.number()` `--from`, where it refused.
  Its refusal for a line that states no value names number words among
  the words that state one; a script that matched the old text updates it.
- **A broken claim's failure message shows `{{secret.NAME}}` where a
  loaded secret stood,** cut after redaction, so its character positions
  are those of the redacted text, as in the run summary. No step file
  changes.
- **`neither` and `nor` right before `no`, `none`, `nothing`, or `empty`
  negate it, as `not` does.** A claim that compared "the reply is
  neither empty nor blank" with `equal ""` held for an empty reply, the
  opposite of the line, and is now refused at import, naming the words
  "neither empty". Claim `not-equal` there, or rewrite the claim so the
  line states what it compares.
- **A step whose `observe` no claim reads is refused at import.** Every
  claim's actual is a `from` key and no expected value is `{ observe }`,
  so what `observe` returns changes no verdict; the usual cause is a key
  it returns under a `from` key's name, which the `from` value hid.
  `nuka check` names the file as `step-file-import-failed`. Rename the
  key `observe` returns so no `from` key has its name, or drop `observe`.
  At run time, a claim whose actual `from` key `observe` also returned
  now breaks and names the key, where it used to read the `from` value.
- **`observe` no longer receives the actual `from` key of a claim whose
  expected value is `{ observe }`.** An `observe` that reads that key
  throws, and the step is `unobserved`; read what it needs from another
  key. A step `nuka check` refused as `claim-compares-itself` for this
  shape passes now, when `observe` reads no other key that holds the
  actual value.
- **`measured` is `null` for a number another channel of the record
  also holds, and for any value while a text channel of the record was
  cut, is not text, or was not read.** The run summary prints
  `measured: none` where it used to name a channel that may not have
  been the source. No
  step file changes; a reader that relied on the named channel reads the
  value from the step record itself.
- **The `--base` summary line and the `moved` and `unproven` reasons
  read differently.** When the old system ran fewer unchanged criteria
  than needed it, the line says how many it ran; a reason names every
  environment whose cell came to the same thing. No verdict or exit code
  changes. Update a script that matched the old text.
- **`features-dir-missing` in a directory with no config file names the
  directory as its file,** where it named `nukadoko.config.ts`, and its
  fix says to run `nuka init`. When a parent directory holds a config
  file, the fix says to run nuka from that directory instead. The exit
  code is the same.
- **A broken `each` claim's summary line ends with the first broken
  item,** and the item lines of its failure message name the item's
  `id`, `name`, or `key` when it has one. A broken item result in the
  step record may carry `identity`. No step file changes.
- **A broken `equal` line on a long or multi-line text, or on two arrays
  or two objects, ends with `; first difference at ...`.** It appears in
  the failure message, the run summary, and the Allure step name. No
  step file changes.

## 0.21.0 to 0.22.0

- **A typed Then declares claims, and a Then that runs code is an
  error.** `nuka check` reports each typed step that runs and is bound in
  Then position as `then-without-claims`, and `nuka run` refuses to
  start while one is reported. For each one, replace `run` with
  `claims`, and drop `returns` and `mutates`, which `defineStep` refuses
  on a claim step. A value the step read through `from` stays a `from`
  key; a value it read itself moves into `observe`, which returns what it
  read. Then pick where each expected value comes from (docs/spec.md
  "Claims"). The sentence states it:

  ```ts
  export default defineStep({
    pattern: "it exits with {code:int}",
    description: "The process exit code is exactly this",
    args: z.object({ code: z.number(), exitCode: runTally.returns.shape.exitCode }),
    from: { exitCode: [runTally, "exitCode"] },
    mutates: false,
    run({}, { code, exitCode }) {
      assert.equal(exitCode, code, `exitCode: expected ${code}, got ${exitCode}`);
    },
  });
  ```

  ```ts
  export default defineStep({
    pattern: "it exits with {code:int}",
    description: "The process exit code is exactly this",
    args: z.object({ code: z.number(), exitCode: runTally.returns.shape.exitCode }),
    from: { exitCode: [runTally, "exitCode"] },
    claims: [{ actual: "exitCode", compare: "equal", expected: "code" }],
  });
  ```

  An earlier step returned it: `{ from: "<from key>" }`.

  ```ts
  // Before: run({ request }, { before }) { ...; expect(items.length).toBe(before); }
  args: z.object({ before: countItems.returns.shape.count }),
  from: { before: [countItems, "count"] },
  async observe({ request }) {
    const res = await request.get("/items");
    return { count: ((await res.json()) as unknown[]).length };
  },
  claims: [{ actual: "count", compare: "equal", expected: { from: "before" } }],
  ```

  The pattern's fixed words state it: `{ literal }`. A literal the pattern
  does not state, word for word, is refused at import, so a sentence that
  keeps its value in step code is reworded to state it. A value that a
  word such as `no` or `empty` fixes is compared with `equal` only.

  ```gherkin
  # Before: Then the command succeeds
  Then the command exits 0
  ```

  ```ts
  // Before: pattern "the command succeeds", run: expect(exitCode).toBe(0)
  pattern: "the command exits 0",
  claims: [{ actual: "exitCode", compare: "equal", expected: { literal: 0 } }],
  ```

  A second reading: `{ observe: "<path>" }`. An `observe` that reaches
  `page`, `context`, or `pageAs` states `poll` (`claim-poll-unstated`).

  ```ts
  // Before: run({ page }, ...) { ...; expect(firstAt).toBeLessThan(secondAt); }
  async observe({ page }, { first, second }) {
    const titles = await page.locator(".result h2").allTextContents();
    const at = (title: string) => (titles.includes(title) ? titles.indexOf(title) : undefined);
    return { firstAt: at(first), secondAt: at(second) };
  },
  poll: { timeout_ms: 5000 },
  claims: [{ actual: "firstAt", compare: "less-than", expected: { observe: "secondAt" } }],
  ```

- **A Then parses the line's text with `expected_view`, not with its
  schema.** An args schema that rewrites a value a claim reads
  (`z.coerce`, a transform, a preprocess, a pipe, `trim` and the other
  overwrite checks, `catch`, a default or a prefault, a refine on an
  object or an array, or any of these on the args object itself) is
  refused at import. A docstring of JSON
  keeps a plain `z.string()` key, and the claim reads it as JSON:

  ```ts
  // Before: expected: z.string().transform((text) => JSON.parse(text))
  args: z.object({ expected: z.string(), body: z.unknown() }),
  claims: [{ actual: "body", compare: "equal", expected: "expected", expected_view: "json" }],
  ```

  A claim on a `Date`, a bigint, a `Proxy`, or another value that is
  not plain JSON is `unjudged` at run: return the value as JSON (an ISO
  date string, a decimal string, a number) and claim on that.

- **A boolean becomes the word the sentence uses, or the measurement
  behind it.** A boolean literal is refused against a value `observe`
  computed, and a sentence says `accepted`, not `true`. A producer that
  returned `accepted: boolean` returns the outcome as a word, and the Then
  claims the word its sentence states:

  ```ts
  // Before: returns { accepted: z.boolean() }, and the Then: expect(accepted).toBe(true)
  returns: z.object({ outcome: z.enum(["accepted", "refused"]), reason: z.string().nullable() }),
  // The Then "the sign-in is accepted":
  claims: [{ actual: "outcome", compare: "equal", expected: { literal: "accepted" } }],
  ```

  An `observe` that returned `{ visible: true }` returns what it saw (a
  count, a text, a list) and the claim compares it.

- **A Then that only reads or records a value moves to When**, or becomes
  a claim on what it reads: `Then the created todo id is read back via
  resultOf` became `Then the created todo is titled "Read a book"` in
  `examples/migration`. A claim step bound in Given or When position is
  `claims-outside-then`, and so is one on a `*` line: write its keyword.

- **A claim step takes an earlier step's value through `from`, not
  `resultOf`.** `resultOf` throws inside a claim step, also when a
  project fixture calls it there, with a message that names the step.
  Read through `resultOf`, the value carried the label `observe:`; read
  through `from`, the record names the line that returned it. Move the
  read into `from`, and claim on the `from` key:

  ```ts
  // Before: observe({ resultOf }) { return { createdTitle: resultOf(createTodo)?.title }; }
  args: z.object({ title: z.string(), createdTitle: createTodo.returns.shape.title }),
  from: { createdTitle: [createTodo, "title"] },
  claims: [{ actual: "createdTitle", compare: "equal", expected: "title" }],
  ```

  A step that runs keeps `resultOf` as it was. `nuka check` also refuses
  a claim step whose `observe` receives a `from` value that an expected
  `{ from }` reads, or the `from` value an actual reads when the expected
  value is `{ observe }` (`claim-compares-itself`): take one of the two
  from another step.

- **A Then that returned a value for a later Then hands that value to a
  step that runs.** A claim step has no `returns`, so a chain of Thens
  where each read the one before cannot keep its shape. Move what the
  first Then measured into the When (or a Given) that ran the command,
  return it there, and point each later Then's `from` at that step.
  `from` reads the most recent result of the step it names, so when one
  step file served two lines whose results later Thens tell apart (a
  first check and a check run again), split it into two step files, one
  per line, and name the one each Then means.

- **A fact an old Then checked that its sentence does not state goes in
  the When, as a precondition.** A claim compares only with what its line
  states, so an exit code of 0 or a status of 200 under a sentence that
  names neither has no claim to carry it. Check it in the When that ran
  the command or sent the request, and throw when it does not hold: the
  step fails at its own line, and no Then is judged on a system that was
  never in the state the scenario meant.

- **A parameter type with a transformer cannot fill a claim's expected
  value.** `nuka check` reports such a pattern as
  `claim-expected-transformed`, and `nuka run` refuses to start while it
  is reported; under `--no-check`, a claim that compares with such a key
  is `unjudged`. Capture the key with a type that has no transformer, such
  as `{key:string}`, and name `expected_view` on the claim when it reads
  the text as JSON or as lines.

- **`scenario-without-then` warns for more scenarios.** A scenario of
  only `*` lines, and one whose Then lines each bind a step that is not a
  claim step (a compat step), are reported now. A job that runs `nuka
  check --fail-on scenario-without-then` fails on them: give each one a
  Then line that binds a claim step.

- **`nuka scaffold --then` refuses a pattern that states no value.** It
  exits 2 with `invalid-value`, where it used to write a claim against a
  value `observe` computed. Capture the value in `--pattern` ("the count
  is {count:int}"), state it with a word (`none`, `empty`), or give the
  feature line a docstring or a table. `nuka scaffold --feature` skips
  such a Then line with a note on stderr instead of writing a stub.

- **run.json has three more fields.** Each scenario entry has `claims`,
  and one in which no claim on a Then line was judged has `judged_by`;
  the document has `check`. A reader that compares a scenario entry or the document as a
  whole adds them; a reader that reads keys by name has nothing to do.
  The run summary gains "Scenarios with no claim", a `check: skipped`
  condition line under `--no-check`, and `measured:` on every claim
  line.

- **`then-mutates` is gone.** `nuka check --fail-on then-mutates`
  refuses the code with `fail-on-unknown-code`; drop it. The error
  `then-without-claims` fails the check with no flag.

- **A Then that `nuka scaffold --then` wrote earlier is a step that
  runs.** `--replace` refuses it, because it is not what scaffold writes
  now. Rewrite it as above, or delete the file and scaffold it again.

- **Three error kinds and three Allure categories are new.** A reader
  that switches on `error.kind` adds `claim_broken`, `unobserved`, and
  `claim_unjudged`. A project with an `allurerc.mjs` from an earlier
  release copies the three new rules from [examples/allure/allurerc.mjs](https://github.com/meganemura/nukadoko/blob/main/typescript/examples/allure/allurerc.mjs);
  without them, Allure 3 files these kinds under "Product errors".
  `nuka report --format allure` writes Allure 2's `categories.json` with
  all ten on its own.

- **A step file exports the step `defineStep` returned, and leaves it as
  it is.** `defineStep` now freezes the step it returns, with its claims,
  `from`, and `parts`, and discovery refuses a default export that is a
  copy (`{ ...step }`, `Object.assign({}, step)`). It validates a copy
  of the definition's data, so a getter, a setter, a Proxy, a class
  instance, or a hole in an array in the claims, `from`, `parts`,
  `poll`, or the patterns is refused at the call, and so is a claim
  with a key it does not have; write them as plain objects and arrays,
  with the keys the spec names. Each shows as `step-file-import-failed`. A file that copied a step to change an
  option passes the option to `defineStep` instead; a step listed in
  `parts` is the one `defineStep` returned, too. A file that changed
  another step's `parts` after the call throws at import, so `nuka check`
  reports `step-file-import-failed` where it reported `part-cycle`.

- **`nuka tend` is removed; `nuka check` reports its findings.** `nuka
  tend` now refuses with `removed-command`. A job that read
  `nuka tend --json` runs `nuka check --json` on the whole project (no
  feature targets) and keeps the findings whose `severity` is `"note"`,
  for example `jq '.findings[] | select(.severity == "note")'`. A job that
  ran `nuka tend --fail-on X` runs `nuka check --fail-on X`: the exit
  code is 1 when the report contains `X`, and `--json` lists each hit in
  `fail_on_hits`. `nuka check` with feature targets, and `nuka run`,
  compute no notes, so a gate on a note runs a whole-project check.
  `secrets-public-key-unknown` and `secrets-redact-key-unknown` are
  warnings of every `nuka check`; neither changes the exit code unless
  `--fail-on` lists it. The `scanned:` line and the field-description
  totals of tend's summary have no replacement: `pattern-unbound` names
  the directories it scanned in its own message.

- **`repeated-scenario-prefix` comes from `nuka run`.** Every `nuka run`
  adds it to its own findings as a note, measured from that run: it is
  in `run.json`'s `findings`, in the `--json` document, and on stderr
  after the count line. It never changes the exit code. A job that read
  it from the removed `nuka tend --json` reads the `findings` of the run
  instead, and filters by `code`. A gate on it drops the code: `nuka
  check --fail-on` refuses it with `fail-on-unknown-code`, because a
  check report never contains it.

- **Four notes are gone.** `fixture-replaces-builtin`,
  `fixture-touches-app`, `parameter-type-support-origin`, and
  `post-navigation-read` are no longer reported. A job that gated on one
  of them, or filtered `--json` for it, drops that gate: `nuka check
  --fail-on` refuses the four codes with `fail-on-unknown-code`. Nothing
  replaces them. The facts they named are still on disk for a person who
  looks: a fixture's destructuring, a support-side `defineParameterType`,
  a step record's `actions`.

- **`nuka run --probe` is removed.** Take the flag out of scripts and CI
  jobs: it now refuses with `removed-flag`. A job that read
  `then-passed-with-changed-capture` or `then-probe-not-measured` from
  `findings`, or `probes` from run.json, drops that read. Nothing
  replaces the note: read each Then's step record and step file.

- **The HTTP method counts are gone, and two version numbers moved.** A
  reader of `observed.http_reads` or `observed.http_writes`, in a step
  record or in run.json, drops them; the step record's `http.jsonl` lists
  each request with its method. A reader that tests `schema_version`
  accepts 4 for a step record, for run.json, and for every `--json`
  document. `nuka report` refuses a run.json that an earlier release
  wrote, so report a run with the release that ran it.

- **The run summary has no "Declared vs observed" section.** A job that
  read it from `summary.md` drops that read.

- **`observed` has three more keys, and every one is always present.**
  A reader that compares `observed` as a whole, such as
  `{ "processes": null }`, compares
  `{ "processes": null, "http": null, "files": null, "unmeasured": [] }`
  instead; a reader that reads keys by name has nothing to do. A request
  the step's own code sends through `fetch`, `node:http`, or
  `node:https` is now a line in `http.jsonl`, so a job that counted
  lines there counts these too, or filters on `via`.

- **`runCommand` keeps the `input` a step writes to stdin.** The new
  `stdin` file is redacted only for a value loaded from an env file or
  named in `redact`, the same rule as `command`, so a step that passes
  a value it holds itself as `input` names it in `redact`. The content
  in `observed.files` is redacted only for a value loaded from an env
  file, so a secret a step writes to a file is one it loaded from an env
  file.

- **Two more evidence names are the harness's.** `ctx.evidence.attach`
  and `ctx.evidence.path` refuse `process-<n>.stdin.txt` and
  `process-<n>.json` (the entry of a `runCommand` process that started
  after its step ended) with `ReservedEvidenceNameError`, in any case. A
  step that attached a file under either name picks another name.

- **The program under test moves to `nukadoko.program.ts`, and
  `runServer` is gone.** A config or a step file that imports
  `runServer` now fails to load. `nuka run` and `nuka check` print, for
  a config:

  ```text
  refused	config-invalid	-	Could not import config at nukadoko.config.ts: The requested module 'nukadoko' does not provide an export named 'runServer' (nukadoko.config.ts:1); runServer was removed from nukadoko: nukadoko.program.ts describes the program under test now, and nukadoko starts it once per run with serve: { command, ready } and stops it after
    fix: Remove runServer and the fixture that called it, and write the program's command in nukadoko.program.ts instead; docs/typescript/upgrading.md in the nukadoko package, under "The program under test moves to nukadoko.program.ts", shows the move.
  ```

  A step file gets the same sentence and `fix:` line, as
  `step-file-import-failed`. A config with `baseURL` or `environments`
  is refused with `config-key-removed`:

  ```text
  refused	config-key-removed	-	Invalid config at nukadoko.config.ts: baseURL was removed: the program under test is described in nukadoko.program.ts. Write url there for a program nukadoko does not start (export default defineProgram({ url: "http://localhost:3000" })), or serve for one it starts; the system's URL is the baseURL every page and request resolves against. environments was removed: write each environment in nukadoko.program.ts, with its policy, envFiles, and version; its baseURL is url there, and --env starts that environment's system.
    fix: Remove baseURL and environments from nukadoko.config.ts: write baseURL as url in nukadoko.program.ts (or serve, for a program nukadoko starts), and write each environment under environments in nukadoko.program.ts.
  ```

  Write the program file beside the config and take those keys out of
  the config. A server a fixture started with `runServer`:

  ```ts
  // nukadoko.config.ts, before
  import { defineConfig, defineFixtures, runServer } from "nukadoko";

  export default defineConfig({
    baseURL: "http://127.0.0.1:3000",
    fixtures: defineFixtures({
      server: async ({ baseURL }, use) => {
        const server = await runServer("node", ["src/server.ts"], { url: baseURL });
        await use(server);
        await server.stop();
      },
      request: async ({ request, server }, use) => {
        void server;
        await use(request);
      },
    }),
  });
  ```

  ```ts
  // nukadoko.config.ts, after
  import { defineConfig } from "nukadoko";

  export default defineConfig({});
  ```

  ```ts
  // nukadoko.config.ts
  import { defineProgram } from "nukadoko";

  export default defineProgram({
    serve: { command: "node src/server.ts", ready: "/" },
    env: { PORT: "{port}" },
  });
  ```

  Drop the `server` fixture, the `request` override that only started it,
  and the `StepFixtures` declaration for `server`. nukadoko now picks the
  port, so the program reads it from `PORT` (or from `{port}` in its
  command) instead of listening at a fixed URL; `port: 3000` keeps a
  fixed one, and nukadoko refuses it when something already answers
  there. The program is ready when `ready` answers 2xx, not when the port
  accepts a connection. It starts once per run instead of once per
  scenario, so a scenario that relied on an empty server gets its state
  from a Given, or the program's state goes in `{dir}` and `prepare`
  resets it per system. A step that read `server.url` reads `baseURL`.

  A `baseURL` and environments, with a server someone else starts:

  ```ts
  // nukadoko.config.ts, before
  export default defineConfig({
    baseURL: "http://localhost:3000",
    envFiles: [".env"],
    environments: {
      staging: { baseURL: "https://staging.acme.example", policy: "read-only", envFiles: [".env.staging"] },
    },
  });
  ```

  ```ts
  // nukadoko.config.ts, after
  export default defineConfig({ envFiles: [".env"] });
  ```

  ```ts
  // nukadoko.config.ts
  import { defineProgram } from "nukadoko";

  export default defineProgram({
    url: "http://localhost:3000",
    environments: {
      staging: { url: "https://staging.acme.example", policy: "read-only", envFiles: [".env.staging"] },
    },
  });
  ```

  `nuka init --server` and `--server-url` refuse with `removed-flag`;
  run `nuka init` and write the program file by hand. A reader of
  run.json finds the new `systems` array, and each step record a new
  `system_name`; both are additive. A CI step that started the app before
  `nuka run` can go, once `serve` starts it.

  A command-line tool whose steps run build output git ignores (`dist/`)
  needs a program file too, for `--base`: the base and old trees hold
  nothing git ignores, so give the file a `build` that makes the output
  in each tree (`export default defineProgram({ build: ["npm run build"]
  })`), and build at head before `nuka run` when a step file imports
  it. Any tool configuration that names `nukadoko.config.ts`, such as a
  `tsconfig.json` `include` or a lint or module-boundary checker's
  exclude list, names `nukadoko.program.ts` beside it.

- **Requests to the system carry a `traceparent`, and `observed` has
  `program_log` when the run has a system URL.** A step's requests to the
  system's origin now carry a W3C `traceparent` header; a request that
  sets its own keeps it. A reader that compares `observed` as a whole
  adds `program_log` (`{ "trace_id", "lines", "file", "stamped" }`, or
  `null` for a system at a `url`), and one that compares http.jsonl lines
  as a whole adds `traceparent` to a line of a request nukadoko stamped.
  To get each step's lines of the program's log, make the program write
  the request's trace id into its log lines, and write them unbuffered:
  docs/spec.md "Trace context and the program's log" shows the Rails and
  Node lines. Until then, the run summary says once per system that the
  log carries no trace ids, or that its lines arrived after the steps
  ended.

- **A run without `--env` runs every environment that declares
  `conditions`.** While no environment in `nukadoko.program.ts`
  declares `conditions`, nothing changes: the run uses `default`. Once
  one does, a run without `--env` runs each environment that declares
  them, in the order the file lists them, and not `default`; an
  environment with none, such as a deployment target, runs when `--env`
  names it. A CI job that relied on `default` names `--env default`, or
  the program file names the selection with `defaultEnvironments`.
  `nuka do` without `--env` still uses `default`.

- **A tag that starts `@with:` or `@without:` names a condition.** A
  suite that used such a tag for a meaning of its own gets
  `condition-tag-malformed`, `condition-unknown`, or `condition-unmet`
  from `nuka check`, and `nuka run` refuses to start. Rename the tag,
  or declare the condition under the environments' `conditions`
  (docs/spec.md "Verdicts").

- **run.json's `verdicts` is `table`.** A reader of `verdicts` reads
  `table.rows`: one row per criterion, with `feature`, `line`, and
  `name` (the old cell's `scenario`), one cell per environment in
  `cells`, and the row's `verdict` (`held`, `proven`, or `failed`)
  and `reason`. A cell's `outcome` (`pass`, `fail`, `broke`,
  `flaky`, or `not-run`) replaces its `verdict`, and `runs` replaces
  `executions`, and `conditions` names the conditions the cell's role
  came from; there is no `passed`, so a reader that needs it counts
  the passed entries in `scenarios`. A run with no condition tag has
  only `required` cells, and its rows are `held` or `failed` as the
  old cells were `passed` or `failed`. Each scenario entry has `role`,
  and `counts` has `controls` and `controls_not_run`: `scenarios`,
  `passed`, and `failed` count the executions of required cells only,
  `not_run` counts the required cells that did not run, and a control
  that failed has no `do`. The stderr count line counts required cells
  alone too, and a run with a control adds a `<n> control runs` line
  under it.

- **The run summary opens with the verdict table.** The per-feature
  tables and the per-execution durations are gone; the title counts
  criteria, and rows `held`, `proven`, and `failed`; and each red row
  gets one line that says why. A job that parsed `summary.md` reads
  run.json's `table` instead, and a duration from each scenario entry's
  `started_at` and `finished_at`.

- **The Allure results and the messages stream carry the verdict.** Each
  Allure result has one more parameter, `verdict`, `excluded`, so
  `historyId` does not change, and one more label, `role`; a control's
  result is named `<scenario> (control)`, with `fullName` unchanged. A
  control that failed is a failed Allure result by design: gate CI on
  `nuka run`'s exit code. The messages stream leaves out every control
  execution, so a JUnit report counts required executions only, and each
  test case has one more attachment, `verdict.json`, of media type
  `application/vnd.nukadoko.verdict+json`. A consumer that counts a test
  case's attachments counts one more.

- **`nuka run --since` is removed; `nuka run --base <ref>` judges what
  `--since` reported.** `nuka run --since` is refused with
  `removed-flag`. Replace it with `--base` and the same ref: `npx nuka
  run --base "$(git merge-base HEAD origin/main)"` in place of `npx nuka
  run --since "$(git merge-base HEAD origin/main)"`; the refusal's `do`
  line is `nuka run --base` with the ref `--since` was given. Keep the
  merge base rather than `origin/main`: once main has moved on since the
  branch began, its tip holds criteria the branch never had, which read as
  `removed`, and changes the branch never made, which read as the
  branch's. Only a merge commit of the branch and main's tip, such as the
  checkout of a GitHub `pull_request` event, compares with
  `origin/main` as it is (docs/ci.md). `--since` only reported and never
  failed a run; `--base` runs a new or changed criterion against the
  base's code and an unchanged one under the base's steps when the
  mapping changed, and exits 1 on an `unproven` or `moved` row
  (docs/spec.md "Verdicts"). A CI job on a shallow clone fetches the base
  first: the `base-shallow` refusal's `do` is the command. A project
  whose `featuresDir` is the project root moves its features and steps
  into a directory of their own before it can use `--base`.

  The one commit that upgrades from 0.21.0 cannot pass `--base` with a
  ref from before the upgrade. Its Thens become claim steps, so the
  mapping changed, and every unchanged criterion runs in the old system:
  the new release on the ref's step files, whose Thens still run code.
  That tree does not pass `nuka check` (or its config does not load), so
  every such row is `moved`, its `do:` line gives the same result, and
  no edit at head can make it pass. Gate that commit with `nuka run`
  without `--base`. The next change compares with a base that has the
  new steps.

  A scenario whose sentence the upgrade rewords is not `unchanged`, so
  this does not apply to it: its row is `changed`, runs against the
  base's code, and reads `unproven` when it passes there, never
  `moved`, since nothing shows its Then failing without a change. When
  only the wording changed and the base already has the behaviour, tag the
  scenario `@held`; its row then reads `held` when it passes at the base.

- **run.json has no `since`, and a scenario entry has no `criteria`.**
  A reader of `criteria.changed_since` reads the row's `change` in
  `table.rows` (`unchanged`, `changed`, `new`, or `removed`, and
  `renamed_from` for a criterion renamed or moved). `ambiguous` and
  `unknown` are gone: a repeated name whose scenarios content cannot pair
  is `new` and `removed`, and a base feature file that does not parse
  gives a `base-feature-unparsed` warning and counts its criteria as
  `new`. A reader of `since.removed` reads the `removed` rows, whose
  `lines` hold the base's sentences. `since.step_files` has no
  successor: the mapping is compared as one unit, and `table.mapping_changes`
  names the files that changed. Under `--base`, `scenarios` also holds
  the executions of the base and the old system, each with `system` and
  `row`; a reader that counts head's executions skips the entries that
  have `system`, as `counts` does.

- **The run summary has no "Criteria since" section.** Under `--base`,
  one line above the table counts what changed and says whether the
  mapping changed, the table has a `change` column and a column per base
  and old environment, and "Removed criteria" quotes each removed
  criterion.

- **The `since-*` refusal codes are gone.** `since-ref-unknown`,
  `since-outside-git`, and `since-git-failed` are `base-ref-unknown`,
  `base-outside-git`, and `base-git-failed`, and `base-shallow` and
  `base-features-at-root` are new. A script that matched a `since-*`
  code matches the `base-*` one.

- **A step-file refactor runs every unchanged criterion in the old
  system.** The old system is head's code under the base's feature files and
  the base's steps, so a refactor that changes the mapping (a step file,
  a helper under the features directory, the config's `fixtures`, an
  environment's `conditions`) makes each unchanged row prove it still
  means what it meant: the base's steps run against head's code, and the
  row is `held` when they pass. The base's helpers under the features
  directory travel with the base's steps, so a helper moved or renamed
  there does not break them. What breaks them is code outside the
  features directory that the base's steps import and head changed: a
  module of the program they reach into, renamed or moved. The old
  mapping then does not load, every unchanged row is `moved`, and the
  reason names the import that failed. Keep that import working through
  the refactor (leave a re-export at the old path), or change what the
  steps import in one change and the program in a later one. A refactor
  that does neither leaves the gate red for its change, and a team that
  lands it anyway decides that outside nukadoko; the next change compares
  with a base that has the new steps.

- **A `url` function receives `tree`, and may return nothing for the
  base.** `tree` is `"base"` for the base system of `--base` and
  `"head"` otherwise. A function that has no URL for the base returns
  `undefined`, `null`, or `""`, and the base system runs no cell; a
  function that returns nothing for head fails the system with
  `program-start-failed`, as it did. A base system whose environment
  writes a fixed `url` runs no cell either, since that URL is head's.
  An existing `url` function has to branch on `tree` before `--base`
  can use it: one that returns head's URL for the base too leaves the
  base system's cells not run, with the reason `` the url function returned
  head's URL for the base tree; branch on `tree` ``.

- **A run that selects no scenario exits 1.** A CI job that runs
  `nuka run` on a target with no scenario yet, or with an `--env` that
  meets the conditions of none of the selected scenarios, went green
  and now fails with `nothing-selected`. Add the scenario, name a target
  that holds one, or name an environment that meets the scenarios; when
  `--env` left every scenario out, the finding's `do:` line is the run
  that does, with or without `--env`.

- **The `check-errors` refusal's `do:` line has no `:line`.** It names
  each targeted file once, so `nuka check` runs it; nothing changes in a
  project. A script that ran the old line got `line-not-supported`.

- **What a step prints is redacted on stderr.** A loaded secret that a
  step, hook, or fixture prints reads `{{secret.NAME}}` on stderr, as in
  its record. A script that read the value back from nukadoko's stderr
  reads it from the env file instead.

- **A system's progress lines name paths from the project root.** A
  `{dir}` or `{root}` in a command reads `.nukadoko/runs/<run_id>/systems/<environment>`
  or `.` on stderr; run.json's `systems[].commands` keeps the words the
  program received.

- **A step that calls `process.exit` fails.** `nuka run` and `nuka do`
  ended with the code the step passed; now the step fails with an error
  that names the call, and the run exits with its own code. A step that
  ended the run on purpose throws an error instead.

- **`nuka check <targets> --fail-on <note>` is refused.** A check with
  targets computes no notes, so the gate never fired and the job went
  green. Gate on a note with a check that names no target, as the
  refusal's `do:` line does, or leave the note out of `--fail-on`.

## 0.20.0 to 0.21.0

- **The skills have new names.** `acceptance` is `nukadoko`, and
  `verification` is `nukadoko-verification`. A host that installed them
  with `gh skill install meganemura/nukadoko --all` installs again and
  removes the copies under the old names. A path written as
  `<nuka skill path>/acceptance/` becomes `<nuka skill path>/nukadoko/`.

- **The migration skill is gone.** A host that installed it with
  `gh skill install meganemura/nukadoko --all` keeps the old copy until
  it is removed; remove it, and point an agent that is moving a suite at
  docs/typescript/migration.md instead. Its "Working rules" section carries what the
  skill said.

- **Two more evidence names are the harness's.** `ctx.evidence.attach`
  and `ctx.evidence.path` refuse `process-<n>.stdout.txt` and
  `process-<n>.stderr.txt` with `ReservedEvidenceNameError`, in any case:
  nukadoko now keeps what a `runCommand` process printed under those
  names. A step that attached a file under one of them picks another
  name. A step that attached a command's output only so a reviewer could
  read it can stop: the step record already names that file.

## 0.17.0 to 0.18.0

- **`nuka run --quiet` is removed.** It is refused with `removed-flag`.
  A CI step that wanted a short log runs `nuka run --json`: stderr is
  empty, and stdout is `run.json`.

- **Markdown oaths are removed.** The `oaths` config key is refused with
  `config-key-removed`, and a `.md` target of `nuka check` or `nuka run`
  is refused with `markdown-target`. Write the scenarios of each oath as
  Gherkin in a `.feature` file under `featuresDir`, then delete the
  `oaths` key.

- **Sessions are removed.** `nuka session list` and `nuka session clear`
  are refused with `removed-command`, and `nuka do --session` with
  `removed-flag`. Each `nuka do`
  call starts clean, as each scenario already did.
  - A step that needs login state gets it from a fixture. A project that
    keeps a Playwright storageState file names it in
    `browserContext.storageState` or `requestContext.storageState`, which
    the config now passes through to Playwright instead of refusing.
  - Run `nuka clean`, or delete `.nukadoko/cache/` by hand: nothing reads
    it, and `cache/sessions/` holds each session's browser storage state,
    cookies included, so a stale login stays on disk until it goes.
    `nuka clean` lists and removes it, and the `records/` directory an
    earlier release wrote, under `legacy` in its `--json` plan, beside
    `records` and `export`.
  - A step record's `schema_version` is 3, and the record has no
    `session` field. A reader that checks `schema_version === 2` checks 3.

- **`nuka experimental explore` and its model API are removed.** The
  command (and the older `nuka explore` spelling) is refused with
  `removed-command`. `experimental_defineModel`,
  `experimental_defineRelation`, `experimental_modelCommand`, and
  `experimental_relationEntry` are no longer exported from `nukadoko`, so
  a file that imports them fails to load. Write each sequence worth
  keeping as a scenario, then delete the model and relation files. The
  `explore-*` finding codes are gone.

- **`nukadoko/mcp` is removed**, with the optional peer dependency on
  `@modelcontextprotocol/client`. A fixture that called `connectMcpServer`
  or `callMcpTool` uses the SDK's own client: add
  `@modelcontextprotocol/client` to the project, build a `Client` with a
  `StdioClientTransport` (from `@modelcontextprotocol/client/stdio`) in
  the fixture's setup, and close it in its teardown. A later release
  measures that client's calls: see the MCP item under "0.24.0 to the next
  release".

- **Each run is one directory, `.nukadoko/runs/<run_id>/`, and
  `records/` is no longer written.** A script, a CI step, or a tool that
  reads the state directory changes these paths:
  - `.nukadoko/records/runs/<run_id>/run.json`, `summary.md`, and
    `exports` are `.nukadoko/runs/<run_id>/run.json`, `summary.md`, and
    `exports`.
  - `.nukadoko/records/steps/<id>/` is
    `.nukadoko/runs/<run_id>/steps/<id>/` for a step `nuka run` ran, and
    `.nukadoko/do/<id>/` for a `nuka do` call.
  - `.nukadoko/records/scenarios/<id>/` is
    `.nukadoko/runs/<run_id>/scenarios/<id>/`.
  - Every path inside `run.json` (a step's `record`, a `used` entry's
    `record`, a scenario's `evidence.dir`) is relative to the run
    directory: `steps/<id>`, not `.nukadoko/records/steps/<id>`. Join it
    with the directory that holds `run.json`. The run summary's `record`
    cell is the same path. A step record's own `evidence.dir` is still
    relative to the project root.
  - A CI step that uploaded `.nukadoko/records/` uploads
    `.nukadoko/runs/` (docs/ci.md has a pinned `actions/upload-artifact`
    step; `.nukadoko` is a hidden directory, so it sets
    `include-hidden-files: true`).
  - A script that matched the retention line's age clause matches
    `unfinished runs and nuka do records older than`.
  A `.nukadoko/records/` directory an earlier release left is not read,
  and neither retention nor `nuka clean` removes it: delete it by hand
  (`rm -rf .nukadoko/records`). `nuka do --use` with an id from
  that directory is refused as not found; run the producing step again.
  The export output does not move.

- **`run.json` holds the whole run, and scenario record files are gone.**
  A script that read `run.json` or `nuka run --json` changes these reads:
  - `schema_version` is 2, the envelope's, and the document starts with
    `command: "run"`, `verdict`, and `findings`, which now holds every
    warning the run raised as well as each failed scenario.
  - A scenario's `rerun` is its `do`, present only on a failed scenario.
    Its `record` (the path of a scenario record file) is gone; read its
    `steps` instead: each step has `line`, `text`, `step`, `status`,
    `step_record_id`, `record` (the step record's directory), and for a
    failure `error.kind`, `error.message`, and `used`.
  - The top-level `summary` path is gone. The summary is
    `summary.md` in the same directory as `run.json`.
  - `commit` (`sha`, `dirty`), `target_version`, and `selection` are new.
    A script that tested a scenario record's `git.clean` tests
    `!commit.dirty`.
  - A script that read `.nukadoko/records/scenarios/<id>/record.json`
    reads that scenario's entry in `run.json`; the file is no longer
    written, and a scenario that wrote no screenshot, hook trace, or
    attachment leaves no scenario evidence directory (see the run
    directory item above for where one now lives).
  - A script that matched the "Partial run" paragraph on stderr reads
    `selection` in `run.json`, `partial` or `full`, or the
    `- selection:` line of the run summary.
  - A `--records` line is now a scenario's `run.json` entry: it has no
    `run_id`, `environment`, `git`, `nukadoko`, or
    `schema_version`; read those from `run.json`.
  The run summary gains a `- selection:` line and a "Findings" section; a
  CI step that only posts it needs nothing.

- **Every command's `--json` is one envelope, and every finding has one
  grammar.** A script that reads `--json` reads
  `{ schema_version: 2, nukadoko, command, verdict, findings, ... }`:
  - `errors`, `warnings`, and `notes` are gone. Filter `findings` by
    `severity` (`error`, `warning`, `note`, `refused`, `failed`).
  - A refusal is no longer `{ error, do }`. It is a finding with severity
    `refused` and a code, and the exit is still 2. Switch on `code`, not on
    the message.
  - `nuka steps --json` keeps `steps` beside `findings`; its
    `import_failures` are `step-file-import-failed` or
    `playwright-missing` findings. `nuka describe` keeps its contract
    fields beside `findings`. `nuka tend --json` keeps `summary` and
    `fail_on_hits`. `nuka run --json` keeps the `run.json` fields.
    `nuka check --codes --json` and `nuka tend --codes --json` keep
    `codes`, and each entry is a finding: its meaning is `message`, not
    `description`, and its general edit is `fix`, not `do`.
  - `verdict` is `passed`, `failed`, or `refused`, for exit 0, 1, and 2.
- **A finding's text is `<severity>\t<code>\t<where>\t<message>`, then
  `  fix:` and `  do:` lines.** A parser of `nuka check` text reads the
  severity in the first column. `  do:` is now only a command a shell runs
  as written; a hint in words, such as "Escape the bare ( ) ...", is on a
  `  fix:` line. A script that ran every `do:` line as prose stops reading
  it as prose; a script that runs it can run it as it is.
- **A failed scenario is a `scenario-failed` finding.** The `failed` and
  `rerun` lines on stderr are gone. A script that grepped `rerun` reads
  the `  do: nuka run <feature>:<line>` line under each
  `failed\tscenario-failed\t` line, or each failed scenario's `do` in
  `run.json`.
- **Warnings are findings with codes.** The no-config line is
  `warning\tconfig-missing\t-\t...` on stderr, and under `--json` it is
  in `findings`, with stderr empty. The same holds for a failed fixture
  teardown (`fixture-teardown-failed`), an emitter failure
  (`emitter-failed`), a version probe that did not answer
  (`version-probe-failed`), and the other run warnings `nuka check
  --codes` lists. A script that matched `Warning:` on stderr matches the
  `warning` column and the code.
- **An `undefined-step` message no longer names the scaffold command.**
  The command is on the `  do:` line. Each line with an undefined step
  has its own finding now, also a second line with the same text, so a
  count of `undefined-step` findings is a count of lines.

- **`nuka run` writes scenario records to stdout only under `--records`.**
  A pipe, a file, a CI log, and an agent's shell no longer get one JSON
  record per line by default; stdout stays empty. A script that parsed
  that stream picks one of three: add `--records` to the `nuka run` it
  reads (each line is now a scenario's `run.json` entry, see the
  `run.json` item below), switch to `--json`, or read
  `.nukadoko/runs/<run_id>/run.json`, which the run writes either
  way. A CI step that only shows the log needs nothing. The run summary, the
  stderr lines, and `nuka do`'s stdout do not change.
- **`evidence.attach` and `evidence.path` refuse `trace.<name>.zip` and
  `final.<name>.png`.** A `pageAs(name)` context writes those files beside
  a step's own `trace.zip` and `final.png`, so the names are reserved for
  every valid context name, in any case, with
  `ReservedEvidenceNameError`. A step that attached a file under such a
  name renames it, for example `trace-aki.zip` or `aki-final.png`.
- **`nuka tend` reports every code, and `--all` is removed.** A plain
  `nuka tend` now reports `schema-field-undescribed` too, in text and in
  `--json`. `nuka tend --all` exits 2 and says so; drop the flag. A job
  that reads plain `--json` and acts on some codes only filters
  `findings` by `code`, or passes `--fail-on` for each code it acts on.
  `nuka tend --codes` prints each code as a finding (see the next item),
  with no `reportedByDefault` on an entry.
- **A step record's `observed` channels are `null` when the step never
  reached them.** `http_reads` and `http_writes` are both `null` for a step
  that called none of `ctx.request()`, `ctx.page()`, and `pageAs()` and
  had no request recorded, and `observed.processes` is `null`, not absent,
  for a step that never called `runCommand`. The step record's
  `schema_version` is 2. A script that sums the counts treats `null` as
  "not measured", not as `0`; a script that tested for a missing
  `processes` key tests for `null`. A step whose zero count should mean
  something calls the server through the `request` fixture instead of
  `fetch`.
- **`--json` prints one document and nothing around it.** A script that
  scraped `nuka run --json`'s stderr for the `run` path, the count line, or
  a `rerun` line reads them from the document instead: `counts` and each
  failed scenario's `do`. A script that split a `--json`
  refusal by lines parses stdout as one JSON value; it is pretty-printed
  now. A test that compared `nuka steps` text at a terminal width other
  than 80 compares at 80.
- **`run.json` names every environment of the run, and holds one verdict
  per scenario and environment.** What changes for a reader of a run:
  - A script that read `run.json`'s `environment` reads
    `environments[0].name`, and `target_version` is
    `environments[0].target_version`. A run without `--env` has one entry,
    `default`.
  - A script that judged a scenario by its entries in `scenarios` reads
    `verdicts`, one cell per scenario and environment with `verdict`,
    `executions`, and `passed`. Each `scenarios` entry also names its
    `environment`.
  - A script that parsed the run summary's table reads the column named
    after the environment (`default` without `--env`) where it read
    `status`, and one row per scenario where `--repeat` gave one row per
    execution.
  - A CI job that ran `nuka run --env` once per environment can run
    `nuka run --env a --env b` as one step, with one summary.
  - An Allure history keyed on the old history ids starts over once: the
    environment is now part of a result's identity.

- **`nuka run` writes no Allure results or messages stream; `nuka report`
  renders them after the run.** The `allure` and `messages` config keys
  are refused with `config-key-removed`, and `nuka run --summary` with
  `removed-flag`.
  - Delete the `allure` and `messages` keys from the config.
  - Where a script or CI step read `.nukadoko/export/allure-results/`
    after `nuka run`, run `nuka report --format allure` after the run
    first. Where `allure.resultsDir` moved it, pass that directory as
    `--out`.
  - Where it read `messages.ndjson`, run `nuka report --format messages
    --out <path>`; where it read `messages.<run_id>.ndjson`, render that run
    with `nuka report .nukadoko/runs/<run_id> --format messages --out
    <path>`.
  - Where `nuka run --summary <path>` wrote a pull request comment, run
    `nuka report --format markdown --out <path>` in a step after the run,
    with `if: always()` so a red run is posted too.
  - A run from an earlier release has no `sources.json`, so its Allure or
    messages render is refused with `run-sources-missing`: run the
    scenarios again to render them.
  - An Allure history carries on: the result identity is unchanged. The
    `host` and `thread` labels are gone, and `allure watch` shows a run
    when it is rendered, not while it runs.
  - A JUnit or HTML report built from a messages stream of a run over
    several environments shows each scenario once per environment, named
    `<scenario> (<environment>)`.
  - A script that matched the `emitter-failed` or
    `export-path-outside-project` code matches `report-incomplete`; the
    second has no successor, since `nuka clean` no longer reads paths from
    the config. `emitter-failed` was a warning, and `report-incomplete`
    makes `nuka report` exit 1: a CI step that renders a run whose
    directory lost a file fails, so upload the whole run directory.
  - `nuka clean` removes under `.nukadoko/export/` only the files a run's
    exports manifest names and the contents of `allure-results/`. A file
    nukadoko did not write there, such as an `allure generate` report,
    stays; delete it yourself if a clean used to.

- **An env file that cannot be read is refused with
  `env-file-unreadable`, exit 2, under `nuka run --no-check` too.** It was
  `unexpected-error` under every command, and an `error` finding with exit
  1 under `--no-check`. A script that matched `unexpected-error` for an
  unreadable env file, or read exit 1 there as a failed run, matches
  `env-file-unreadable` and exit 2: nothing ran.

## 0.16.1 to 0.17.0

- **`nuka run` writes no scenario record to stdout when stdout is a
  terminal.** A pipe, a file, a CI log, and a shell an agent drives through
  a pipe still get one JSON record per line, unchanged. A tool that runs
  `nuka run` under a pseudo-terminal and parses its stdout passes
  `--records`, which writes them to a terminal too. The records on disk,
  the stderr lines, and `nuka do`'s stdout do not change.
- **Node 22.18.0 or later on the 22 line, or 23.6.0 or later.**
  `engines.node` is `^22.18.0 || >=23.6.0`. These are the first releases
  in which Node strips TypeScript types with no flag, and nukadoko now
  loads the config, the step files, and everything they import through
  Node itself. It no longer depends on tsx. A CI job pinned to Node 20 or
  to an earlier 22 moves to a supported version: `docs/ci.md` uses 24.
  Node 23.6 to 23.x prints an `ExperimentalWarning` the first time it
  loads a `.ts` file; 22.18 and 24 and later do not.
- **Only TypeScript that erasing its types leaves intact loads.** An
  `enum`, a `namespace` with values in it, and a constructor parameter
  property have run-time behavior, so Node refuses the file. This holds
  for a project file a step file imports too. `nuka check` reports
  `step-file-import-failed` with the file, the line, and what to write
  instead: an enum becomes an object with `as const`, and a parameter
  property becomes a field assigned in the constructor. Set
  `"erasableSyntaxOnly": true` (TypeScript 5.8 and later) in
  `tsconfig.json`, and `tsc` reports each one before nuka does. On Node
  23.x, Node's report names no file. The finding still names the line
  when the step file itself holds the syntax; when an imported module
  holds it, the finding has no line and says so.
- **A type imported without `type` fails to load.** Node cannot tell that
  `import { Options } from "./options.ts"` names only a type, so the import
  fails with "does not provide an export named 'Options'". Write
  `import type { Options }` or `import { type Options }`. With
  `"verbatimModuleSyntax": true`, `tsc` requires that spelling. For a
  type that nukadoko exports, such as `IWorldOptions` from
  `nukadoko/compat`, `nuka check`'s finding says to write `import type`.
- **`nuka scaffold` imports a `--from` producer by its `.ts` name when
  `tsc` accepts one.** A step scaffolded with `--from run-greet.<key>`
  imports `./run-greet.ts` when `tsconfig.json`, or a file it extends,
  sets `rewriteRelativeImportExtensions` or `allowImportingTsExtensions`
  to true, and when the project has no `tsconfig.json`. Otherwise it
  imports `./run-greet.js` and prints a `note:` line on stderr that names
  the option. A step file that already imports by the `.js` name keeps
  loading under nuka, which falls back to the `.ts` file when no `.js` file
  exists, so renaming is optional. A plain `node` run of that file does not
  fall back. For `tsc` to accept a `.ts` name, `tsconfig.json` needs
  `"rewriteRelativeImportExtensions": true` (TypeScript 5.7 and later) or
  `"allowImportingTsExtensions": true` (which `tsc` accepts only with
  `noEmit`). `nuka init` now adds the first one to a `tsconfig.json` that
  has `compilerOptions` of its own and names neither option, unless a
  file it `extends` names one. A `tsconfig.json` whose options come only
  through `extends` gets a line on stderr instead. A project initialized
  before this release adds it by hand.
- **`paths` and `baseUrl` in `tsconfig.json` no longer resolve at run
  time.** tsx read them; Node does not. A step file that imports
  `@app/server` through `paths` fails to import. Use a relative path, or a
  `#app/*` entry in `package.json`'s `imports`, which Node and `tsc` both
  read.
- **A `package.json` with no `"type"` now loads a `.ts` file written as an
  ES module.** Node reparses it, and prints a `MODULE_TYPELESS_PACKAGE_JSON`
  warning for each such file. `nuka init` still writes
  `nukadoko.config.mts` there, and `.mts` step files load with no warning.
  Add `"type": "module"` to `package.json` to keep `.ts` names with no
  warning. `nuka tend` reports this as `package-type-missing`. With `"type": "commonjs"`, a `.ts` file still fails to import,
  and the error says to rename it to `.mts`.
- **`undefined-step`'s message names `nuka scaffold --feature <file>`.**
  It used to end with "run `nuka scaffold <name>` to add one"; it now
  names the feature file the line is in, so the command writes a stub for
  every undefined line of that file. The code and its `file` and `line`
  are unchanged. Under `nuka run --no-check`, an undefined step's
  `error.message` in the scenario record changes the same way. A script
  that matches the old sentence matches on the code instead, or on the
  step's `status: "undefined"` in a scenario record.
- **A step record that passed says `"status": "passed"`, not `"ok"`.** The
  same word now means success in a step record, in a scenario record's
  `steps[]` and `hooks[]`, and in `nuka experimental explore --json`'s
  `steps[]`. A
  script or a jq filter that tests `.status == "ok"` tests `"passed"`. A
  record that nukadoko 0.16.1 or earlier wrote still says `"ok"` on disk; `nuka do
  --use` and the emitters read it as `"passed"`, so it can
  stay until retention removes it. The exported TypeScript type
  `StepRecordOk` is now `StepRecordPassed`.
- **`nuka run`'s step lines on stderr say `passed`, `failed`, and
  `skipped`, not `ok`, `FAIL`, and `skip`.** They now use the word the
  step record uses for the same outcome. A script that searches a CI log
  for `  FAIL  ` searches for `  failed  `.
- **`nuka tend --json` names its summary keys in snake_case.**
  `typedSteps`, `compatSteps`, `compatStepNames`, `scannedFeatureDirs`, and
  `readOnlySteps` become `typed_steps`, `compat_steps`,
  `compat_step_names`, `scanned_feature_dirs`, and `read_only_steps`.
  `describe` keeps its name.
- **`nuka describe` shows `from` in the shape `nuka steps --json` uses.**
  A key with one producer is `{ "step": "create-project", "key": "id" }`
  instead of the string `"create-project.id"`, and a key with several is
  an array of those objects instead of `"either of A or B"`.
- **`nuka run --session` is gone.** It exits 2 and writes nothing. A
  scenario that needs login state gets it from a fixture or a Given step
  its feature names, so each scenario starts clean whatever ran before it
  and at any `--concurrency`. A fixture that signs in with `scope: "process"`
  logs in once per process, not once per scenario. `nuka do
  --session <name>` is unchanged.
- **`nuka init` takes `--allure` only.** `--base-url`, `--features-dir`,
  and `--env` exit 2, name what replaces them, and write nothing. Set
  `baseURL` in the generated config after `init`. For a features
  directory other than `features/`, set `featuresDir` in the config and
  move `features/steps/` there. `init` now always adds `.env`, `.env.*`,
  and `!.env.example` to `.gitignore`; delete those lines if the project
  commits a `.env` on purpose. (`--env` was briefly spelled
  `--env-files` before this release; that spelling is refused the same
  way.)
- **`nuka clean` takes `--dry-run` and `--json` only.** `--records`,
  `--cache`, and `--export` exit 2 and remove nothing. `nuka clean`
  always removes records, cache, and export together. To keep one of
  them, copy it out of `.nukadoko/` first, or let retention remove old
  runs on its own at the end of every `nuka run`.
- **`nuka check --codes --json` and `nuka session list --json` print an
  object, not a bare array.** Every JSON document now starts with
  `schema_version`, and an array has no place for it. The list moved under
  one key: `{ "schema_version": 1, "codes": [...] }` and
  `{ "schema_version": 1, "sessions": [...] }`. A jq filter `.[]` becomes
  `.codes[]` or `.sessions[]`. Every other document only gained the
  `schema_version` key in front, and the step and scenario records also
  gained `nukadoko`.
- **`records/runs/<run_id>/complete.json` is now `run.json`.** The run's
  completion marker grew into its whole result: `verdict`, `finished_at`,
  and `counts.failed` hold what `complete.json` held as `verdict`,
  `finished_at`, and `failed_scenarios`, beside the run id, every scenario
  with its record and rerun command, and the summary path. A script that
  read `complete.json` reads `run.json`, or runs `nuka run --json` and
  reads stdout. Runs written by 0.16.1 or earlier have only `complete.json`, which
  retention no longer reads as proof that they ended, so it keeps them
  until they are older than `retention.adHocDays`; `nuka clean` removes
  them now (it also removes the cache and the export, so copy out what you
  keep first).
- **`nuka scaffold` refuses to write below a directory that holds the
  config.** Run where neither `nukadoko.config.ts` nor
  `nukadoko.config.mts` exists, while a parent directory up to the nearest
  `.git` has one, it exits 2 with `Refusing to scaffold:` and the relative
  path to that config, where it used to write a step file the config never
  read. Run `nuka scaffold` from the directory that holds the config; in a
  workspace that is the package. A script that scaffolded from a
  subdirectory moves its `cd`. Every other command keeps its exit code and
  stdout, and adds one stderr line that names the missing config.
- **A project on a later Playwright 1.x keeps it.** The `playwright` peer
  range is `^1.61.1` now, not the exact `1.61.1`, so npm installs nukadoko
  beside any later 1.x without `ERESOLVE`. A project that pinned its own
  `playwright` to 1.61.1 only for nukadoko can move it forward. nukadoko is
  still tested against 1.61.1, and the `playwright-missing` install line
  still names that version.
- **`defineStep` no longer takes `rationale`.** Delete the `rationale:`
  lines from your step files. Until you do, `nuka check` warns
  `step-option-ignored` once for each, naming the step file, and `tsc`
  reports each one as an excess property where `tsconfig.json` includes
  the step files. `nuka` ignores the value at run time, so runs do
  not change. A reason worth keeping can move into a comment above
  `defineStep`. `nuka describe` prints no `rationale` key, and `nuka
  tend --json` has no `summary.rationale`.
- **A step with no `returns` fails when `run` returns an object with
  keys.** The value used to be dropped and the step record held `{}`
  while the step passed. Now the step fails with `result_invalid`, and
  the message names the keys. Declare `returns` with those keys if the
  value is worth keeping in the record, or stop returning it. `tsc`
  already rejected such a return where `tsconfig.json` includes the step
  files, so a project that typechecks them sees no change.
- **`nuka tend` no longer reports `step-rationale-missing`,
  `additional-feature-dir-missing`, or `import-failures-unseen`.** The
  first went with `rationale`. The other two said what `nuka check` already
  reports, as `additional-feature-dir-missing` (an error) and
  `step-file-import-failed`, so gate on `nuka check`'s exit code instead.
  `nuka tend --fail-on` with any of the three exits 2 and says what to do
  instead, so a CI job that names one fails until it is edited. The
  `declared:` line reads `declared: describe <n>/<total>`; a script that
  reads the `rationale` count reads the `describe` count instead.
- **`nuka harvest` is removed.** It exits 2 and names this note. Write
  the scenario from the `nuka do` calls you ran: one line per step in the
  order they ran, worded to match its pattern, with `Given`, `When`, or
  `Then` chosen by what the line tells a reader. Leave a value an earlier
  step produced off the line, since the step's `from` supplies it. Then
  run `nuka check`, which reads every line back against the vocabulary.
  The acceptance skill's "Where to start" route for an exploration says
  the same.
- **Live sessions are removed: `nuka session start`, `nuka session stop`,
  and `--idle-timeout`.** `nuka session start` and `nuka session stop`
  exit 2 and name this note. `nuka do <step> --session <name>` still
  carries login state across calls as a saved storageState file, and
  `nuka session list` and `nuka session clear` still list and delete
  those files. What a live session was for, exploring a browser app whose
  state cannot be repeated, now goes through the agent host's Playwright
  MCP server: a Claude Code host adds it with
  `claude mcp add playwright npx @playwright/mcp@latest`, and the
  acceptance skill says how to tell whether it is connected and how to
  turn what it found into a scenario. Its `--isolated
  --storage-state=<file>` options start it from a session that
  `nuka do --session` saved. With live sessions gone, a step record no
  longer carries `session_execution`, `nuka do --session` no longer
  prints a line saying the session is not live, and `nuka run` no longer
  reports a live session or skips retention for one. `nuka clean` no
  longer refuses while a session lock is held. A script that started a
  session, drove it with `nuka do --session`, and stopped it gets the
  same login state from `nuka do --session` alone; state beyond login
  does not carry across calls.
- **`recordStep` is no longer exported, and neither are
  `RecordStepOptions`, `StepExecution`, or
  `UnsupportedExternalFixtureError`.** A Playwright Test spec that imports
  `recordStep` fails to compile. Call the shared function the step's `run`
  calls directly from the spec, and delete the `nukadoko` import: the spec
  then depends only on Playwright again (docs/typescript/migration-playwright-test.md,
  "Share the implementation, not the runner"). Records `recordStep` wrote
  stay on disk with `kind: "external"` until retention removes them.
- **The text output of `nuka check` and `nuka tend` prints a `do:` line
  under each finding, and names the step file of a step finding.** The
  line starts with two spaces (`  do: nuka scaffold --feature
  features/greet.feature`). For a finding about one step, the third column
  now holds the step file, not the step name; the message still names the
  step. `--codes` text has a fourth column, the code's general `do`. A
  script that reads text output skips the lines that start with two
  spaces, or reads `--json`, where `file` and `do` are fields and nothing
  else changed.
- **`nuka explore` is now `nuka experimental explore`.** Same flags, same
  output. `nuka explore` exits 2 and names the new spelling, so a script
  that ran `nuka explore features/explore/add-model.ts` becomes
  `nuka experimental explore features/explore/add-model.ts`. A model or a
  relation file imports the renamed functions: `defineModel` is
  `experimental_defineModel`, `modelCommand` is
  `experimental_modelCommand`, `defineRelation` is
  `experimental_defineRelation`, and `relationEntry` is
  `experimental_relationEntry`. The type names do not change. Under
  `experimental`, the command and the functions can change shape or go in
  a later release without a deprecation notice.
- **`nuka experimental webmcp-tools`, `experimental_callWebmcpTool`, and
  `nuka experimental mcp-tools` are removed.** Each was experimental. To
  list an MCP server's tools, use the agent's own MCP host or an MCP
  client such as the MCP Inspector. A step that called
  `experimental_callWebmcpTool` calls the page's tool itself through
  `page.evaluate`. `connectMcpServer` and `callMcpTool` from
  `nukadoko/mcp` are unchanged.
- **A `--json` command that refuses writes `{ "schema_version", "error",
  "do" }` on stdout.** It used to write prose on stderr and nothing on stdout. A
  script that reads stdout only after a zero exit is unaffected. One that
  reads stderr for the reason reads `error` from the JSON line instead,
  and `do` names the command to run next. `nuka describe` always answers
  this way, with or without `--json`. A refusal without `--json` keeps
  its stderr message and adds a last line, `do: <command>`.
- **A command that refused exits 2, not 1.** Exit 1 used to mean both
  "the suite is red" and "nothing ran". It now means only the first: a
  `nuka check` error, a failed scenario, a failed `nuka do` step, a
  `nuka tend --fail-on` hit. A refusal (an unknown flag, an invalid
  config, a missing target, an unknown step, a missing peer dependency,
  and `nuka run` stopped by the errors `nuka check` reports) exits 2. A
  script or CI step that tests `!= 0` keeps working. One that tests
  `== 1` to mean "red" now misses a refusal: test `!= 0` for "not green",
  or `== 2` for "fix the invocation". The table is in docs/spec.md
  "Streams and exit codes".

## 0.15.0 to 0.16.1

- **`nuka tend` leaves out `step-rationale-missing` and
  `schema-field-undescribed` unless asked.** A missing `rationale` or
  `.describe()` is a gap a project may keep, and reporting both on every
  run buried the findings about real rot. `nuka tend --all` reports them
  again, in text and in `--json`. A job that runs `nuka tend --fail-on
  step-rationale-missing` (or `schema-field-undescribed`) keeps working
  unchanged, since naming a code in `--fail-on` reports it. A job or
  script that reads either code from plain `nuka tend --json` adds
  `--all`. A placeholder `rationale: ""` written only to quiet the note
  can go.
- **`nuka tend` reports `step-description-todo` by default.** A typed step
  whose description still begins with `TODO: describe`, the placeholder
  `nuka scaffold` writes without `--description`, gets one note naming
  its file. The exit code does not change unless `--fail-on` names the
  code. A job or script that treats any note from plain `nuka tend` as a
  failure, or waits for `ok: nothing to tend`, sees one note per such
  step: write what each step does in its `description`.
- **`nuka mcp-tools` is now `nuka experimental mcp-tools`.** Same flags,
  same output. The old spelling exits 1 and names the new one, so a
  script that ran `nuka mcp-tools -- <command>` becomes
  `nuka experimental mcp-tools -- <command>`. Under `experimental`, its
  shape may change in a later release without a deprecation notice. 0.17.0
  removes both spellings; see "0.16.1 to 0.17.0".

`nuka run` now refuses what `nuka check` refuses, which a project that runs a feature `check` reports an error for has to act on.

**`nuka run` performs the static check first.** Before it executes
anything, `nuka run` reports what `nuka check` reports for the scenarios it
selected. When one finding is an error, it prints the errors on stderr,
writes no record, and exits 1. What to do:

- **A script that chains `nuka check && nuka run features` keeps
  working.** It checks twice, which costs one more step discovery. It can
  shrink to `nuka run`: with no target, `nuka run` now runs `featuresDir`
  (it used to exit 1 asking for a target). Keep the separate `nuka check`
  where `additionalFeatureDirs` holds features, since `nuka run` with no
  target does not walk them.
- **A feature `nuka check` rejects no longer runs.** Fix the finding, or
  pass `--no-check` for a deliberate run of it, for example while a
  migrating suite still has an `undefined-step`. A run-scope error, such
  as a `duplicate-pattern` or a step file that fails to import, now stops
  every `nuka run` in the project, not only the scenarios that reach it.
- **A script that matched a run-time failure for one of these now sees
  the refusal.** An undefined step used to fail its scenario with a record;
  now no scenario runs, and stderr carries the `nuka check` line instead.

`playwright` is no longer installed with nukadoko, which a project with a browser or HTTP step has to act on.

**Playwright is an optional peer dependency.** It and `playwright-core`
were most of the install, and a project whose steps never use `page`,
`context`, or `request` never needed them. nukadoko now declares
`playwright` as an optional peer dependency and loads it only when one of
those fixtures is first built. What to do:

- **A project with a step or fixture that uses `page`, `context`, or
  `request` adds `playwright` to its own `devDependencies`,** at the exact
  version nukadoko is tested against:
  `npm install -D -E playwright@1.61.1`. Without it, `nuka check` reports
  `playwright-missing` with one line that names the step and this command,
  and `nuka run` stops before any step runs, as it does for any `nuka check`
  error. `nuka run --no-check` runs anyway, and the first such step fails
  with the same line. `nuka experimental webmcp-tools` needs it the same way.
- **CI changes only by that one line in `package.json`.** `npm ci` installs
  `playwright` once it is a devDependency of the project, and
  `npx playwright install --with-deps chromium` keeps downloading the
  browser in the job that runs browser steps, as [docs/ci.md](../ci.md) shows.
  A job that runs only `nuka check`, or a project with no browser step, can
  drop any browser install line.
- **A project without a browser or HTTP step typechecks without
  `playwright`, with any `skipLibCheck`.** nukadoko's own type
  declarations name Playwright's `Page` and `APIRequestContext` for the
  `page` and `request` fixtures. When `playwright` is missing, those types
  are `any` and `tsc` passes. When it is installed, they are Playwright's
  own types.
- **A project whose own `playwright` is at another version pins it to
  1.61.1.** npm refuses (`ERESOLVE`) to install nukadoko beside a
  different `playwright`, where it used to install a second copy.

## 0.14.1 to 0.15.0

`nuka accept` and every sign-off finding are removed, which a project that signs off features, or gates CI on a sign-off, has to act on.
Compat behaviour a project can notice, one redaction change, and one evidence-name change.
`nuka session clear --env` and `nuka session stop` also name a typo that used to exit 0 with no output.
The Allure and messages emitters are off by default now, which a project that reads either export has to act on.

**`nuka accept` is gone, and the run summary replaces it.** No project kept
the records it wrote, and the run summary carries the same claim ("green
at this commit") as evidence bound to its commit; the approval itself is
recorded wherever the team records approvals. Every `nuka run` now writes that summary; [docs/ci.md](../ci.md) shows
how to post it on the pull request. What to do:

- **Remove `nuka accept` from scripts and CI.** The command no longer
  exists, so `nuka accept <feature>` exits 1 with yargs' unknown-argument
  error (exit 2 from the release after 0.16.1 on, where every refusal
  exits 2). Where a job ran it after a green `nuka run`, post the run summary
  instead: `nuka run <features> --summary <path>`, then a step that comments
  that file on the pull request (the workflow in [docs/ci.md](../ci.md) has
  one).
- **Replace a PR check that a feature has a sign-off record.** A job that
  looked for a `<feature>.*.md` file beside each changed feature, or ran
  `nuka tend --fail-on feature-never-signed`, has nothing left to check.
  The reviewer now reads the `.feature` in the diff and the run summary on
  the pull request; the run is the evidence, and where the approval is
  recorded is the team's process (see "Review" in
  [docs/spec.md](../spec.md#review)). `nuka
  tend --fail-on` with any of the removed codes (`feature-never-signed`,
  `signed-feature-unscanned`, `signoff-condition-mismatch`,
  `signoff-feature-changed`, `signoff-feature-missing`,
  `signoff-record-old-format`, `signoff-record-unreadable`,
  `signoff-result-invalid`, `signoff-step-missing`) exits 1 (2 from the
  release after 0.16.1 on) before analyzing anything, and stderr names the code and says the run summary
  replaced it. Drop the flag, or gate on a code `nuka tend` still reports.
- **Old `*.feature.*.md` records are inert.** Nothing reads them any more:
  `nuka tend` says nothing about them, and they are not scenarios unless
  `oaths` names them. Delete them, or keep them as history; either is
  safe.
- **`nuka tend` exits 0 unless `--fail-on` fires.** Its one error used to
  be a stale sign-off. Every finding is now a note, and `--json` keeps
  `errors` as an empty array, so a reader of that field needs no change.
- **A `:line` run's stderr notice changed.** It used to say a partial run
  could not be accepted. It now says the run summary covers only the
  selected scenarios. A script matching the old sentence has to match the
  new one.

The env file parser now follows dotenv for comments, quotes, escapes, and
values that span lines. A project whose env files relied on the old reading
has to look at those values before the next run.

- **`nuka tend --json` names a fixture in `fixture`, not `step`.** The
  `fixture-unused` and `fixture-touches-app` notes used to carry the fixture
  name in `step`. They now carry it in a new `fixture` field and leave `step`
  unset. A script that selected these notes by `.step` should select by
  `.fixture`. Text output is unchanged.
- **`this.link`'s second argument is another URL, not a display name.**
  `this.link(a, b)` used to record one link whose name was `b`. It now
  records one declared link per argument, and none of them has a name,
  which is what cucumber-js does with a URL list. A call that passed a
  display name should drop that argument. An allure `link(url, name)` call
  is unchanged: that name still lands on the declared link.
- **`this.attach` now follows the cucumber-js payload forms.** A `base64:`
  media type is decoded before the file is written. `{ mediaType, fileName }`
  uses that file name. A readable stream is read, and the call returns a
  promise the step must await. A project that read the old base64 text, or
  the JSON of a stream object, out of the attachment file will now read the
  decoded bytes or the stream's contents.
- **`defineWorld` refuses `page` and `request`.** Those names are harness
  getters. A declaration of either used to pass `nuka check` and then crash
  `nuka run` with `WorldNotOpenedError`. Remove the key from `defineWorld`.
  A subclass can still assign `this.page` and `this.request`.
  `await this.openPage()` and `await this.openRequest()` are unchanged.
  `nuka check` reports a leftover declaration as `step-file-import-failed`,
  and `nuka run` stops with the same message, which names the field.
- **Encoded forms of a loaded secret disappear from records, and two keys can newly collide.**
  The percent-encoded form and the JSON-escaped form are replaced with
  `{{secret.NAME}}`, same as the raw value. A script that searched a
  record for the encoded secret was reading a leak. It now finds the
  token. Two object keys that are the raw value and one of those forms
  redact to one string, and `redact` throws and names both keys instead
  of dropping one. A JSON number equal to a numeric secret is unchanged.
  Nothing in config has to move.
- **`ctx.evidence.attach` and `ctx.evidence.path` refuse a harness file name.**
  `record.json`, `final.png`, `trace.zip`, and `http.jsonl` now throw
  `ReservedEvidenceNameError`, including a spelling that differs only by
  case. A step that attached one of those and read that path back has to
  pick a different name. Two other names that differ only by case are kept
  as two files, the same way two identical names already were: the second
  gets `-2` before the extension (`Report.txt`, then `report-2.txt`). On a
  case-sensitive volume those two names used to be two files. On a
  case-insensitive volume they used to be one file, and the first body was
  lost.
- **A `#` in an unquoted value is a comment.** `TOKEN=abc123 # rotated` used
  to load `abc123 # rotated`. It now loads `abc123`. The `#` needs no space
  in front of it. To keep a `#` in the value, put the value in quotes.
- **Double quotes expand `\n` and `\r`.** `KEY="line1\nline2"` used to load
  the two characters `\` and `n`. It now loads a newline. Single quotes and
  backticks do not expand escapes, so use those when the backslash must stay.
  A backslash before `\n` is not special: `\\n` in double quotes is a
  backslash followed by a newline.
- **A quoted value may span lines, and backticks are quotes.** A private key
  written across lines used to be split, and a line inside it could become
  its own key. The secret then sat in neither `ctx.env` nor the secret set.
  It is now one value. `` KEY=`backtick` `` used to keep the backtick
  characters. It now loads `backtick`.
- **`nuka check` warns with `env-file-skipped-line`.** The finding names the
  file and the line number, not the text. The run still loads every binding
  it could read, and the warning does not by itself fail `nuka check`. A
  line that was never a binding was already not loaded. The warning is how
  you see it. The separator is `=`. A line that uses `:` is this warning.
- **`nuka session clear --env <name>` refuses an environment the config
  does not define, when that environment has no session files left.** It
  used to exit 0 and print nothing, so a typo looked like the sessions
  were gone. The message is the same one `nuka do --env` already uses.
  Session files left under an environment removed from the config are
  still cleared, and the command still exits 0. stderr names that
  environment. Omitting `--env` is unchanged: it clears the implicit
  `default` environment, which does not have to be listed.
- **`nuka session stop <name>` of a name that was never a session still
  exits 0, and now writes one stderr line** naming the session and the
  environment. A script that treats any stderr as failure will see that
  line. Stopping a live session, or cleaning up a stale lock, is
  unchanged and still quiet on success.
- **`returns` is optional, and `nuka scaffold` takes `--pattern` and
  `--then`. Nothing a project already has changes meaning.** A step that
  declares `returns` still has to return the value it validates, and a
  one-parameter `run({ page })` still names a fixture. A step whose
  `returns` is `z.object({})` may drop that line and its `return {}`, and
  does not have to. An early `return {}` inside an `if` becomes `return;`,
  or the step falls through to the code after it.
- **The Allure and messages emitters are off until their config key is
  present.** `nuka run` used to write `.nukadoko/export/allure-results/`
  and `.nukadoko/export/messages.ndjson` with no configuration. A project
  that reads Allure results adds `allure: {}` to `nukadoko.config.ts`, and
  a project that feeds cucumber messages to a formatter or JUnit-based CI
  adds `messages: {}`. A project that already sets `allure.resultsDir` or
  `messages.output` changes nothing, since the key is already there. A
  project that reads neither can delete `allurerc.mjs` and the export
  directory; `nuka clean --export` still removes what earlier runs wrote.
  From the release after 0.16.1 on, `--export` exits 2 and plain
  `nuka clean` removes the export together with the records and the
  cache.
- **`nuka init` writes less and wires more.** It no longer writes
  `allurerc.mjs`, the results directory, or the `.env` lines in
  `.gitignore` unless `--allure` or `--env` asks for them, and it adds a
  `test:scenarios` script to `package.json`. This changes only what a new
  `init` writes; a project already initialized needs nothing.

**Optional after upgrading from 0.14.x or earlier.** Three things a
project often wrote by hand are built in since 0.15.0. `nuka check` and
`nuka run` accept the hand-written copies, so nothing fails until they go.
From the release after 0.16.1 on, `nuka tend` reports the first one as
`fixture-replaces-builtin`.

- **`scratch` is a builtin fixture.** A `scratch` entry in
  `config.fixtures` and its `StepFixtures` declaration can go when
  `scratch.dir(prefix)` and `scratch.copy(source)` cover what they did.
  Each returns a new temporary directory, which is removed when the
  scenario ends, pass or fail, and is listed in the step record's
  `evidence.scratch`. While the project's own entry exists, it replaces
  the builtin.
- **`runCommand` replaces a `spawnSync` wrapper, and an `execFileSync` or
  `execSync` call.** `import { runCommand } from "nukadoko"`, then
  `await runCommand(command, args, { cwd, env, input, timeout })`. Each
  call inside a step adds an entry to the step record's
  `observed.processes`. Two differences from `spawnSync` cost a
  run if they are missed. It returns a Promise, so each caller gains
  `await` and becomes `async`: a caller without `await` passes
  `nuka check` and fails at run time with `returns validation failed`
  (`tsc` reports it first). And `exitCode` is `number | null`, `null`
  when a signal ended the process, so a step whose `returns` declares
  `exitCode: z.number()` returns `exitCode ?? 1`, or declares
  `z.number().nullable()`. A failed run prints the `used <step> exit
  <code> <first stderr line>` line only when the step that ran the
  program returns both `exitCode` and `stderr`.
  A third difference applies to `execFileSync` and `execSync`, and
  missing it fails nothing: they throw on a nonzero exit, and `runCommand`
  resolves. A step that relied on that throw as its assertion passes when
  the program failed, and `nuka check` stays green. Where the step needs
  the program to succeed, check `exitCode` yourself:
  `if (exitCode !== 0) throw new Error(stderr)`. `runCommand` returns
  `{ exitCode, signal, stdout, stderr }`, not the stdout text, and it runs
  no shell, so an `execSync` string becomes a command and its arguments.
- **An empty `returns` can go.** A step whose `returns` is
  `z.object({})` may drop that line and its final `return {}`. An early
  `return {}` inside an `if` becomes `return;`: deleting it makes the step
  fall through to the code after it, such as the next assertion.

## 0.14.0 to 0.14.1

- **`nuka check` can newly report `outline-does-not-run`, an error.** A
  Scenario Outline with no Examples table, and an Examples table with a
  header and no body row, used to pass `check`. The first ran once with
  the placeholder text left in, and the second produced no scenario at
  all. Add an Examples row for each case that must run, or remove the
  empty Examples table. This is the only reason a `check` that was green
  on 0.14.0 turns red on 0.14.1.

## 0.12.0 to 0.13.0

Behaviour changes worth knowing before upgrading.

- **A typed step that runs longer than twenty minutes now fails.** It used
  to run forever, taking the run with it. The limit is `stepTimeout` in
  `nukadoko.config.ts`; one step raises its own with
  `defineStep({ timeout })`. If a step in this project legitimately takes
  longer, set the number before upgrading, since the failure looks like an
  ordinary step failure with `error.kind: "timeout"`. There is no value
  meaning "no limit". Compat steps are unaffected: they still run unbounded
  unless their own glue declares `{ timeout }` or calls `setDefaultTimeout`.
- **A `--concurrency <n>` run writes one extra line per scenario**, naming
  the worker and the scenario as it starts. A script parsing stderr for the
  existing `scenario <n>/<total>` line is unaffected; one matching every
  line starting with `scenario ` now sees both. `--quiet` suppresses both.
- **A config file with no default export, or a Promise as its default, now fails and names the file.**
  It used to be read as `{}`, so the keys in the file were ignored.
  Export the object: `export default defineConfig({ ... })`.
- **An env file that cannot be read, or a directory at that path, now
  stops setup.** It used to be skipped, and the first `requireEnv` blamed
  the key. The refusal names the configured path and the errno. A path
  that is not on disk still contributes nothing, and `nuka check` still
  warns about that absence. Fix the path or its permissions before
  upgrading if a run was depending on the skip.

## 0.11.0 to 0.12.0

Additions, one fix, and one name.

- **New acceptance records are named `<feature-filename>.<date>-<sha>...`,
  extension included.** Records already written keep their old name and
  keep working: nothing reads a record by its name. A script that globs
  `<basename>.*.md` matches both forms; one that globs `<basename>.20*.md`
  matches only the old one and needs `<basename>.feature.*.md` as well.
- **A step can take one key from `from` and another from a table or
  docstring on the same line.** A suite that had made the chained key
  optional to get past `table-docstring-key-mismatch` can make it required
  again, which restores the from-order check for that step.
- **`nuka run --repeat <n>`, `nuka tend --fail-on <code>`, and the Condition
  section's declared-vs-observed count** are additions; nothing already in
  place changes.

## 0.10.1 to 0.11.0

`nuka run` now removes old records on its own, and a trace file exists once
on disk instead of twice.

- **The first `nuka run` after upgrading removes every run older than the
  newest 20.** Runs are read from the scenario records already on disk,
  so a state directory that grew for weeks shrinks at the end of that first
  run, and the run prints one `retention:` line saying how many runs went.
  If that is not wanted, set `retention.runs` in `nukadoko.config.ts`
  before running; there is no "keep everything" value, only a larger
  number. `retention.adHocDays` (default 7) is the separate lifetime of a
  record no run owns, such as a `nuka do` record.
- **`nuka accept` and `nuka tend` see only the retained runs.** A feature
  whose last green run is older than the newest `retention.runs` runs now
  reads as never run; run it again before accepting it. Sign-off records
  already written are unaffected: they live beside the feature, not under
  `.nukadoko/`.
- **`nuka do --use <id>` and `nuka harvest <id>` can now refuse an id that
  used to resolve.** The refusal says the record may have aged out and
  names the policy in force, rather than only "no such step record".
- **`allure-results/` written by 0.10 and earlier is not pruned.**
  Retention removes an export file only through the manifest the run that
  wrote it left under `.nukadoko/records/runs/<run_id>/`, and older runs
  left none. Every run from now on removes its own files when it ages out,
  so what stays forever is only what was written before the upgrade.

  `nuka clean --export` empties the whole directory, which also drops the
  reports of the runs kept since the upgrade. (From the release after
  0.16.1 on, `--export` exits 2, and plain `nuka clean` also removes the
  records and the cache.) To keep those, delete only
  what predates the upgrade instead, which nothing tracks either way:

  ```sh
  find .nukadoko/export/allure-results -type f ! -newermt '<the day you upgraded>' -delete
  ```
- **A trace or screenshot under `allure-results/` is now a hard link to
  the file under `records/steps/<id>/`.** Nothing reads differently.
  Copying `.nukadoko/` with a tool that does not preserve links makes two
  files again, as before; `allure.resultsDir` on another filesystem falls
  back to a copy on its own.
- **`nuka clean --records` also removes `.nukadoko/records/runs/`.** A
  project that scripted a clean by path should include that directory.
  From the release after 0.16.1 on, `--records` exits 2, and plain
  `nuka clean` removes the records, the cache, and the export together.

## 0.10.0 to 0.10.1

One fix, with two things a project could notice.

- **A record's own object keys can now read differently.** `redact` used to
  walk object values and copy keys through untouched, so a secret spelled
  inside a key reached a step record verbatim. Keys go through the same
  replacements now. A script that reads a record by a key holding a secret
  was reading a leaked secret; it now reads `{{secret.NAME}}` in that
  position. Nothing else about a record moves, and the fixed-shape fields
  never carried a secret in a key to begin with.
- **`redact` can now throw where it silently dropped data before.** Two
  distinct keys can redact to one string, and the old code would have let
  the second overwrite the first and take a whole subtree with it. It
  throws and names both keys instead. The shape that reaches this is one
  key already spelling `{{secret.TOKEN}}` as ordinary data beside a sibling
  holding the raw value that token stands for. A run that hits it was
  losing data before this release without saying so.

## 0.9.0 to 0.10.0

`nuka run` writes more on stderr, and `nuka tend` reports one new note.
Why is in [CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.10.0`.

- **`nuka run` names each failed scenario on stderr, after the summary
  line.** One line per scenario that did not pass, carrying its feature
  path, line, and name, and `--quiet` keeps them the same way it keeps the
  summary. Anything parsing this command's stderr sees lines it has not
  seen before. stdout is unchanged: still one scenario record per line,
  and still the channel to parse.
- **`nuka tend` gains a `repeated-scenario-prefix` note.** It never
  changes the exit code, like every tend finding except sign-off
  staleness, so a periodic job that acts on tend's exit status is
  unaffected.

## 0.8.0 to 0.9.0

The acceptance record has one breaking change. `nuka tend`'s
`post-navigation-read` note also reads from a different place now. Why is
in [CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.9.0`.

- **A record `nuka accept` writes from now on drops `actions`,
  `page_events`, `sections`, `polls`, `declared`, `http_omitted`, and
  `truncated` from each step.** A script reading a newly accepted record
  needs to stop expecting these keys. Every one of them still lands on
  the step record under `.nukadoko/`; only the copy embedded in the
  committed record narrows. The committed record's own text names each
  key it dropped, so a reader is never left guessing.
- **A record already committed keeps working, unchanged.** Reading an
  existing acceptance record needs no change.
- **Each scenario in a record written from now on also carries a summary
  table**: step, status, ms, mutates, reads, writes.
- **`nuka tend`'s `post-navigation-read` note now reads step records under
  `.nukadoko/records/steps/`, not a committed one.** Nothing to do on the
  project side. To get the note back for a step, run the feature again.

## 0.7.0 to 0.8.0

The Allure report structure has one breaking change. One other behavior
change affects consumers of `nuka tend --json`.

- **Allure now writes one result for each scenario pickle.** Gherkin steps
  are entries inside that result. The Suites tab no longer groups results
  by `parentSuite` and `suite`, so a saved Suites view appears flat.
  Find Features in the Behaviors tab through the `feature` label, or use
  the result's `titlePath` hierarchy. A plain scenario keeps its existing
  history. Each Scenario Outline row starts a new history once because
  its Examples cells are now visible parameters. Live reports still
  update after each step, but temporary progress snapshots now provide
  those updates. During a live session, a running scenario's retries can
  show older unknown snapshots. Nukadoko removes them when the scenario
  ends, so they do not appear in a report generated after the run.
  A consumer that reads `allure-results` during a run must treat
  `*-progress-result.json` as a temporary file. These files do not exist
  after a completed run.

- **`nuka tend`'s `post-navigation-read` notes are grouped now.** One note
  used to be emitted per step record, so a Background step in a suite with
  two dozen scenarios produced two dozen notes that differed only by file
  name. Matches that share a step, its navigation call, and the call that
  followed it are one note now, carrying how many step records it happened
  in and the range the gaps fell in. A script that counted notes to count
  occurrences counts distinct shapes instead; the occurrence count is in
  the note's own text.

## 0.6.0 to 0.7.0

One breaking change, plus a behavior change that is not breaking but is
worth knowing about, since it changes what a script watching `nuka run`'s
output actually sees. The breaking one: why is in
[CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.7.0`.

- **An args key a step's schema does not declare is refused now, not
  silently dropped.** `nuka describe` already published each object
  schema's own `additionalProperties: false`; the runtime now enforces
  the same shape everywhere a step can be called: `nuka do`, `nuka do
  --session <live>`, `nuka run`, `recordStep`, and the `call`
  fixture a part is invoked through. A key `from` or `--use` fills is
  never flagged, since either can only ever name a key the step already
  declared. **A successful step record's own `args` also changed shape**:
  it is now the schema-validated value, not the raw one, so a key filled
  by the schema's own `.default(...)` shows up in it even where the
  caller never typed it. A script comparing a step record's `args`
  against what it sent needs to allow for that: an added default is not a
  sign anything went wrong. A failed record is unaffected, and neither is
  a part's own `CallEntry.args`, which stays raw on both outcomes either
  way.
- **Not breaking, but worth knowing: `nuka run` no longer writes straight
  into `messages.output` while a run is in progress.** Each invocation now
  writes its own file (the configured path's own name with the run id
  spliced in, `messages.<run_id>.ndjson` under the default path) beside
  the configured path, and only replaces the configured path, atomically,
  once the run finishes; the change closes a real bug where two `nuka run`
  invocations against the same path used to interleave into one broken
  file. A script
  that tailed `messages.ndjson` to watch a run live no longer sees
  anything until the run ends; watch Allure instead (`npx allure watch`)
  for that. A script that treated the file being truncated as "a run just
  started" needs a different signal, since the configured path is not
  touched until the run's own end now. `messages.output` still ends up
  holding the newest completed run's own stream either way, so nothing
  that only reads it once the run is done needs to change. One thing to
  add to housekeeping: each run's own file accumulates beside the
  configured path now, removed only by `nuka clean [--export]`, a new
  command this release also adds (see the command's own `--help`).

## 0.4.1 to 0.5.0

Additive, with one narrow exception. Why is in
[CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.5.0`.

- **`Step` now always carries `parts`, so a hand-written `Step` object
  literal no longer typechecks.** `Step` is an exported type and `parts`
  is required on it, the same way `from` already is, so every reader can
  iterate it without checking for `undefined` first. Nothing built by
  `defineStep` is affected, and neither is code that only annotates or
  passes a `Step` around; the one thing that breaks is constructing the
  object by hand, which a test double is the usual reason to do. Add
  `parts: []` to it, or better, build it with `defineStep`.
- **Nothing else needs doing.** A step record gained an optional `calls`
  field, `nuka steps --json` and `nuka describe` gained `parts`, and
  `needs`/`needs_browser` now account for a step's parts. No field was
  renamed or removed, so an existing acceptance record stays valid and a
  script reading either JSON keeps working.

## 0.3.0 to 0.4.0

One breaking change, plus one action that is not breaking. Each entry
says what to fix; why is in [CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under
`## 0.4.0`.

- **A step record's and a scenario record's id-bearing field names
  changed again, following one rule now: `<grain>_record_id`, or `run_id`
  for a run.** A script reading either JSON needs the current names: a
  step record's `record_id` is `step_record_id`; the owning scenario
  record's id on a step record, formerly `scenario`, is
  `scenario_record_id`; a scenario record's own `scenario_id` is
  `scenario_record_id`; a scenario record's `steps[].record` is
  `steps[].step_record_id`. A scenario record's own `scenario` field (the
  pickle's name, never an id) and `run_id` did not change, and neither
  did the `step-`/`scn-`/`run-` id prefixes. An existing acceptance
  record may need re-creating: `nuka run` the feature again and `nuka
  accept` it. Run `nuka tend` before upgrading to find out whether yours
  does, rather than assuming: it names every acceptance record that is
  actually affected (`signoff-record-old-format`), and names none for a
  feature that already lives inside `featuresDir`, since that feature
  runs unattended and its sign-off is no longer what carries the
  guarantee. Two more spots
  followed the old, bare convention and now match the same rule: a step
  record's `used[]` entries carried the upstream id under `record`,
  formerly; a script reading it needs `used[].step_record_id` now. And
  the Allure emitter's step parameter that used to be named just
  `"record"` is `"step record id"` now, so a script parsing Allure
  output by parameter name needs the new label.
- **Not breaking: a step record now also carries `run_id: string |
  null`.** Nothing stops working without reading it. A script that wants
  to know which run a step record belongs to, without opening the
  scenario record beside it first, can read this field instead.

## 0.2.0 to 0.3.0

Five breaking changes, plus one action that is not breaking but is needed
to opt in to a new capability. Each entry says what to fix; why is in
[CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.3.0`.

- **A step record's JSON changed field names and id prefix.** A script
  reading a step record's or scenario record's JSON needs the current
  names: `receipt_id` is now `record_id`, an id starts `step-` rather
  than `rcpt-`, and a `used` entry's upstream key is `record`, not
  `receipt`.
- **`.nukadoko/` now splits into three directories, by purpose:
  `records/`, `export/`, and `cache/`.** A step record's own directory is
  now under `records/steps/<id>/`, a scenario record's under
  `records/scenarios/<id>/`; the Allure and messages emitters now write
  under `export/`; a session now lives under `cache/sessions/`.
  `.nukadoko/` is gitignored working state, so the old directories can
  simply be deleted; the next `nuka run` writes the new layout, nothing
  needs migrating out of them.
- **`--use` takes a `step-...` id now.** An id minted before this release
  points at a directory layout the tool no longer reads; re-run the
  producing step (`nuka do` or `nuka run`) to get one in the current
  shape.
- **An existing acceptance record may need re-creating.** Run `nuka
  tend` before upgrading and let it answer: it names every acceptance
  record actually affected (`signoff-record-old-format`), and names none
  for a feature inside `featuresDir`, whose sign-off it stopped
  reporting on in 0.3.0. For the ones it names, `nuka run` the feature
  again and `nuka accept` it.
- **`nuka tend` stops reporting a stale sign-off or a drifted condition
  for a feature that already lives inside `featuresDir`.** If a project
  relied on that finding for such a feature, the coverage moved: running
  that feature, already running unattended, is what confirms the same
  thing now. `signoff-record-unreadable` is unaffected. No code change is
  needed either way.
- **Not breaking, but needed to opt in: a project with its own
  `allurerc.mjs` needs `historyPath` added by hand to get Allure's
  history, trend, and flaky-across-runs views at scenario grain.** Nothing
  stops working without it, the same as before this release; the new
  scenario-level Allure test result just never shows up in those views.
  Add `historyPath: ".nukadoko/export/allure-history.jsonl"` (adjusted if
  `stateDir` in `nukadoko.config.ts` points elsewhere) alongside the
  existing `categories` array; `examples/allure/allurerc.mjs` shows the
  field in place. A project created with `nuka init` on this release
  already has it.

## 0.1.0 to 0.2.0

Three breaking changes. Each entry says what to fix; why is in
[CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.2.0`.

- **`nuka steps --json`'s top level changed from a bare array to `{ steps,
  import_failures }`.** Anything reading the old bare array needs to read
  `.steps` now; `import_failures` (`{ file, message }`) is new alongside
  it, always present, `[]` when nothing failed.
- **Allure now writes one test per step, not one test per scenario.** A
  report's test count is now a step count, not a scenario count. Read a
  scenario's own pass/fail from its `suite` row, not from a single test.
  Allure's history, trend, and flaky-across-runs views no longer work: if
  CI carried `history.jsonl` forward from a run's generated report into
  the next run's `allure-results/`, that carry-forward no longer does
  anything, since nothing in this emitter's output links a step to itself
  in an earlier run.
- **`nuka steps` now exits non-zero when the project has no features
  directory.** A script that ran it outside a nukadoko project, or after
  `featuresDir` was renamed without the config following, used to get an
  empty vocabulary and a clean exit. It now gets the resolved path it
  looked for on stderr and a non-zero exit, with nothing on stdout. If a
  pipeline was relying on the clean exit, point it at the right directory
  or fix `featuresDir` in `nukadoko.config.ts`. A project whose features
  directory exists but holds no steps is unaffected, and still exits `0`.

## 0.0.5 to 0.1.0

Three breaking changes. Each entry says what to fix; why is in
[CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md) under `## 0.1.0`.

- **A typed step's `run` takes a fixture bag now, not `ctx`.** Collect
  every `ctx.foo` a step reads into a destructured first argument
  (`run({ page, section }, args)`), then drop `await` and the call
  parentheses on `page`/`request`: they are values now, not functions. No
  codemod ships for this.
- **`evidence.trace` moved off the scenario record onto each step's own
  record.** Anything reading the scenario record's `evidence.trace` needs
  to read the step record of the step that opened a page instead.
- **A sign-off record's filename now carries its condition.** Anything
  reading the old `<feature-basename>.<date>-<sha>.md` shape needs to read
  `<feature-basename>.<date>-<sha>.<environment>.<browser>.md` instead.

## Before 0.0.5

See [CHANGELOG.md](https://github.com/meganemura/nukadoko/blob/main/typescript/CHANGELOG.md).
