# The program under test

## The program

The config holds the criteria, and its `program` holds how a run gets the program the
scenarios talk to: how to build it, prepare its state, start it, and the env its processes
get. `nuka init` does not write it: write it from what the README or CI script already
runs. How the config writes it is `typescript/program.md` or `ruby/program.md`; the gem
reads `serve`, `env`, `environments`, and `defaultEnvironments`, and the rest of this page
is the TypeScript engine's.

`nuka run` starts one system per environment: it runs `build` and `prepare`, starts
`serve` on a free port, waits until `ready` answers 2xx, runs the scenarios against that
URL (the base URL of `page`, `request`, and the `baseURL` fixture), and stops the program
after the AfterAll hooks. `nuka do` does the same for its one execution. No terminal has
to keep a server running, and no fixture starts one.

A command is an argv array, or a string split on whitespace. Neither goes through a shell;
write `["sh", "-c", "a && b"]` when one is needed. The program learns its port only from
`{port}`, in the command or in `env`. `ready` is a path on the program's own server, and
only a 2xx answer counts: a redirect is not followed, so name a path that answers 200 with
no login (`/up`, `/health`). `url` is an `http:` or `https:` URL with no user or password
in it.

| Placeholder | Its value |
| --- | --- |
| `{port}`, `{url}` | the service's port (the one `serve` got, or the `url`'s, 443 or 80 when it names none) and URL |
| `{service.<name>.url}`, `{service.<name>.port}` | another service's URL and port in the same system |
| `{dir}` | the service's own directory under the run, `systems/<environment>/<service>/`: its database, its pid file |
| `{root}` | the directory the service's commands run in, the one placeholder `build` may name |
| `{system}` | the environment's name |
| `{token}` | random per system, redacted as `{{secret.SYSTEM_TOKEN}}` in every record |
| `{events}` | a private empty file a system nukadoko serves gets for its program's execution events |
| `{condition.<name>}` | the value the environment declares for that condition: `true`, `false`, or the string |
A placeholder a system has no value for (`{port}` or `{url}` with neither `serve` nor
`url`, `{events}` without `serve`, `{condition.<name>}` the environment does not declare,
anything but `{root}` in `build`) is `program-placeholder-unfilled`, and `{world}`, the
old name of `{system}` that nothing fills, is `program-placeholder-renamed`: `nuka check`
reports them for the systems a `nuka run` with the same `--env` flags starts, and `nuka
run` and `nuka do` refuse them before any command runs.

One system serves every scenario of an environment, so what one scenario writes is there
for the next: a scenario creates what it reads and claims only on that
(`scenario-rules.md`, S8, and `typescript/examples/http-api.md`).

A step reads the same `env`: in `process.env` during the run and in the `env` fixture,
after the config's env files. `setup(system)` runs once per system before the first
scenario, to make its test tenant and seed data, and every step reads what it returns, a
JSON value, as the `setupResult` fixture; reading it where no `setup` makes one is
`setup-result-missing`. `stepsReach: "url"` makes a service URL the only way in, so
`runCommand` is refused there (`command-refused`, a `broke` cell, and the `check` note
`steps-reach-command`), and a system a team starts itself declares `stepsReach: "any"`,
the default. What `setup` prints reaches stderr and `program.log` redacted. A `setup` or
`url` function past its limit is abandoned and its `signal` aborted: it stops only if it
honours it.

Every phase has a limit: 600 s for each `build` or `prepare` command, 60 s for `serve` to
answer `ready`, `setup`, and a `url` function. Write `{ command, timeout_ms }` for a
command, `serve.timeout_ms`, `setup: { run, timeout_ms }`, or `url: { resolve, timeout_ms
}` for another, in whole milliseconds up to 2147483647, the longest delay a Node.js timer
keeps. Each phase prints `system <name>: <phase> started` on stderr, so a long wait names
what it waits on. A `build` or `prepare` command's process group is killed when the
command exits: a service that has to outlive `prepare`, such as a database, starts with
`setsid`, as a daemon does. `serve.command` stays in the foreground: one that daemonizes,
as `rails server -d` does, exits before `ready` answers and fails the system, and the
daemon keeps running, out of nukadoko's reach.

## Several services

`services` names each server of a program, with its own fields and `root`, where its code
is (`../billing`, a clone beside the repository); `primary` names the one the steps reach,
and `external: true` one only reached at its `url`. With no `services`, the program is one
service, `main`. `{service.<name>.url}` names another service's address, and a step
reaches one through the `services` fixture (`services.billing.url`), never a URL of its
own, so the same scenarios run where an environment moves every service to a `url`. A
`root` that is no directory is `program-service-root-missing`. Under `--base`, a `root`
outside the repository builds once, and the summary names its commit. docs/spec.md
"Services" has every rule.

## When it does not start

A system that does not start fails the run with `program-start-failed`, which names the
command, how it ended (a phase past its limit included), and the end of the failing
service's `program.log`: read that file first, at
`.nukadoko/runs/<run_id>/systems/<environment>/<service>/program.log` (`main` for one
service). No scenario runs in that environment. A fixed `port` something else already
answers on is refused the same way, since every request would reach a server nukadoko did
not start. `program-exited` (a warning) says the program died during the run, which the
failed steps alone would not.

`run.json`'s `systems` names what each service ran (`services`), its URL, timings, log,
and the system's own `setup_result`; each step record names its system in `system_name`.

## Each step's lines of the program's log

Every request a step sends to a service's origin, an external one aside (through `fetch`,
`node:http`, `request`, and a Chromium page), carries a W3C `traceparent` with the step's
own trace id. A request that sets its own keeps it. When the program writes the trace id
into its log lines, each step record gets each service's lines that carry it in
`program-log.<service>.txt`, counted in `observed.program_log.services`. Read that file
first when a step against the program fails: it holds what the server did for that step. A
line that arrived after the step ended is still that step's, in
`program-log-late.<service>.txt`; the summary names it on `after-record`.

`lines: 0` with `stamped` above 0 says only that no line carried the step's trace id by
the time its record was written. Read the system's `unrecorded-log` entry in the summary,
decided from the whole log once the system stopped: "carries no trace ids" means the
program does not tag its lines; a late line is on its step's `after-record` entry. When
the system's entry says none came in time, output buffered on a pipe is a possible cause:
`STDOUT.sync = true` fixes it in Ruby and `PYTHONUNBUFFERED=1` in Python. For Rails, send
the test log to stdout and tag it, in `config/environments/test.rb`:
<!-- engine: neither -->
```ruby
config.logger = ActiveSupport::TaggedLogging.logger($stdout) if ENV["RAILS_LOG_TO_STDOUT"].present?
config.log_tags = [ ->(request) { request.headers["traceparent"] } ]
```

with `RAILS_LOG_TO_STDOUT: "1"` in the program's `env`. A Node server prints
`req.headers.traceparent` at the start of each line it writes for a request. A service at
a `url` has no log nukadoko reads: its entry in `observed.program_log.services` is `null`,
and the server's own log finds a step's requests by the `traceparent` on its `http.jsonl`
lines, each with `traceparent_sent_to`, the origins that received it.

## Each step's execution events

A program can also write one JSON line per operation it ends (a request, a statement, a
transaction, a job, an outgoing call, a flag, an error) to the file `{events}` names, in
the format of docs/execution-events.md: `env: { EXECUTION_EVENTS: "{events}" }`. Each line
carries the request's `traceparent`, a job's the one that enqueued it, so the lines of
every process the program runs reach the step that caused them. Each service that names
`{events}` gets a file of its own, and each step record gets each service's lines,
redacted, in `events.<service>.jsonl` beside it, counted in `observed.events` (`{
trace_id, stamped, services, process_spans, whole, open }`, and `mcp_spans` after an MCP
call), whose `services` holds one entry per service (`{ lines, file, kinds, stamped,
stamped_spans, unreadable, unowned, process_requests }`, `null` for one whose events are
not read). A `runCommand` process gets the step's trace context as `TRACEPARENT`, an MCP
call through `measureMcp` in `params._meta.traceparent` (`references/evidence.md`); a tool
or a stdio server that copies it into its requests' `traceparent` header makes their lines
the step's (`process_requests` counts a tool's). Only the program gets the variable that
names `{events}`, never a step or a process it starts, so no line a step writes reads as
the program's. Read it to see what the program did inside a step: which tables it read and
wrote, which jobs it enqueued and ran.

`whole` and `open` are one answer for the step, over every service's lines: the trace is
one, and only the files are several. `whole: true` says every request the step stamped has
its `request` line, every job it enqueued performed, each `runCommand` process it ran
ended with its process group, each MCP call went to the system over HTTP, and nukadoko
reads the events of every service it sent a request to. `whole: false` never says nothing
more happened: `open` names why, one word each, a gap about one service naming it in
`service`: `no-requests` (no stamped request, `runCommand` process, or MCP call, such as a
Then that only reads the page), `processes-unbounded` (a process it ran still runs, left
its group running, or ran on Windows), `mcp-unbounded` (an MCP call went over stdio or to
another origin), `service-unrecorded` (a service it sent a request to names no `{events}`
or runs at a `url`), `no-lines` (no writer, or a wrong variable), `request-unreported`,
`jobs-pending` (with `job_ids`, matched per service), `unreadable` (a line spliced or
cut), `truncated`, `file-replaced`. A line that arrived later is in
`events-late.<service>.jsonl`, and the run summary names it. Each service's whole file,
redacted, is in `systems/<environment>/<service>/events.jsonl`; a system at a `url` has
none, and `observed.events` is `null` there. run.json's step gets `path`, what its trace
did, late lines included (writes, jobs, requests, flags; no reads), each entry naming the
`service` whose file held it; its flags and requests make run.json's `flags` (one row per
service, flag, and side) and `routes`, and `lists` (docs/spec.md "Lists") names those no
step reached (`references/verdicts.md`).

## Claiming what the program did

A Then counts an earlier step's events: `events: { writes: { of: placeScore, count: {
kind: "db", op: ["insert", "update", "delete", "other"], committed: true } } }` beside a
claim on `actual: "writes"` and a number. The key counts every service's lines of that
step's trace, or one service's with `service: "billing"` beside its `count`; `nuka check`
reports `events-service-unknown` for a name no service of the system has. It waits while
they may still be `whole` (the step's `timeout`, else 10 s), and is `unjudged`, naming the
gap, while the count is a range: an absence holds on a whole reading only. Its line and
`events_read` name what it `counted`, and what a `db` count with no `table` left out on
tables `lists.tables` marks (`left_out`, `references/diagnosing.md`); a line after the
claim makes the cell `broke`. `events-inlet-missing` and `events-unread` name a system
that reads none (a `--base` ref without `{events}` still runs).

## Environments and programs nukadoko does not start

An entry of `environments` overrides any field above (`env` merges by key). A feature
behind a switch gets one environment per side, each naming its side in `conditions`
("Environments" on your engine's page).

`conditions` sets nothing, and nukadoko does not check it against the program;
`{condition.checkout_v2}` hands the program the declared side, so the two cannot disagree.
It says which side the environment is on for a scenario's `@with:checkout_v2` or
`@without:checkout_v2` tag (`references/verdicts.md`). `nuka run` without `--env` runs
every environment that declares `conditions`, or the ones a top-level
`defaultEnvironments` names, so a deployment target can declare its switches and stay out.
`url` in place of `serve` names a program that runs elsewhere, such as a staging server,
and starts nothing: it takes none of the top level's `build`, `prepare`, or `root`, so it
writes its own only to run one there, and it wants `policy: "read-only"` when the data
there belongs to someone else. Under `nuka run --base`, a `url` function receives `tree`
and branches on it: one that answers the base system with head's URL leaves that system
not run.

A tree with no program starts no system, which suits a command-line tool whose steps run
commands with `runCommand`. "Program" in docs/spec.md has every field.
