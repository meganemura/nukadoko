import { z } from "zod";
import { GROUP_FIELDS } from "../execution-events/counted.js";
import { MARKED_HOLDS, type MarkedHolds } from "../execution-events/tables.js";
import type { EventKindName } from "../execution-events/format.js";
import { isOwnKind, PATH_KIND_ORDER, PATH_KINDS, type PathKind } from "../execution-events/path.js";
import { GAP_WORDS } from "../execution-events/tally.js";
import { formatValidationIssues } from "../issues/format-issues.js";
import type { RunDocument } from "../record/run-result.js";
import { isGeneratedId } from "../record/record-id.js";
import { ENVELOPE_SCHEMA_VERSION } from "../record/schema-version.js";

// Responsibility: the check a run.json passes before `nuka report` reads
// it. A run directory copied off a CI machine is untrusted input, and a
// field cast rather than checked fails later as a TypeError that names no
// file and no field. So the version is tested first, then every field a
// report reads, and a document that fails either is refused with what is
// wrong. "A report" is all three formats: the Markdown summary reads
// run.json directly, and Allure and the messages stream read it through
// the scenario records src/report/load-run.ts rebuilds, so the schema is
// the union of what the three read, optional fields included, and no
// renderer reads a field this boundary has not checked. Fields no report
// reads are not checked: a later release may add fields, and an added
// field does not move the version.

const errorKind = z.enum([
  "args_invalid",
  "result_invalid",
  "binding_invalid",
  "world_invalid",
  "timeout",
  "unsupported",
  "claim_broken",
  "unobserved",
  "claim_unjudged",
  "step_error",
]);

// What the summary reads of one claim (src/report/summary/claim-line.ts).
const claimOutcome = z.enum(["held", "broken", "unobserved", "unjudged", "for-judgment"]);

const measuredChannel = z.looseObject({ step_record_id: z.string(), channel: z.string() });

const countRange = z.looseObject({ at_least: z.number().int(), at_most: z.number().int().nullable() });

const eventsGap = z.looseObject({ gap: z.enum(GAP_WORDS) });

const countedGroup = z.looseObject({
  kind: z.enum(Object.keys(GROUP_FIELDS) as [EventKindName, ...EventKindName[]]),
  fields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  lines: z.number().int(),
});

// A group a count left out, since the program marks its table
// (src/execution-events/tables.ts): the summary names what it holds.
const leftOutGroup = countedGroup.extend({ holds: z.enum(MARKED_HOLDS as [MarkedHolds, ...MarkedHolds[]]) });

const comparisonClaim = z.looseObject({
  actual: z.unknown().optional(),
  actual_range: countRange.optional(),
  counted: z.array(countedGroup).optional(),
  left_out: z.array(leftOutGroup).optional(),
  actual_from: z.string(),
  view: z.string().optional(),
  at: z.string().optional(),
  count: z.literal(true).optional(),
  compare: z.string(),
  expected: z.unknown().optional(),
  expected_from: z.string(),
  expected_measured: measuredChannel.nullable().optional(),
  outcome: claimOutcome,
  reason: z.string().optional(),
  measured: measuredChannel.nullable().optional(),
  after_system_stop: z
    .looseObject({ lines: z.number().int(), range: countRange, outcome: z.enum(["held", "broken", "unjudged"]), reason: z.string() })
    .optional(),
});

const itemDeclaration = z.looseObject({
  actual: z.string().optional(),
  view: z.string().optional(),
  at: z.string().optional(),
  count: z.literal(true).optional(),
  compare: z.string(),
  expected: z.unknown().optional(),
  expected_from: z.string(),
  expected_measured: measuredChannel.nullable().optional(),
});

const eachClaim = z.looseObject({
  actual_from: z.string(),
  view: z.string().optional(),
  at: z.string().optional(),
  each: z.looseObject({
    where: z.array(itemDeclaration).optional(),
    claims: z.array(itemDeclaration),
    items: z.number().int(),
    selected: z.number().int(),
    results: z.array(
      z.union([
        z.looseObject({
          index: z.number().int(),
          selected: z.literal(true),
          outcome: z.enum(["held", "broken", "unjudged"]),
          claims: z.array(comparisonClaim),
          identity: z.object({ field: z.string(), value: z.union([z.string(), z.number()]) }).optional(),
        }),
        z.looseObject({ index: z.number().int(), selected: z.literal(false), where: z.array(comparisonClaim) }),
      ]),
    ),
  }),
  outcome: claimOutcome,
  reason: z.string().optional(),
  measured: measuredChannel.nullable().optional(),
});

const process = z.looseObject({
  command: z.array(z.string()),
  cwd: z.string(),
  // Absent together for a process a system's `stepsReach: "url"` refused:
  // nothing ran to have either.
  exit_code: z.number().int().nullable().optional(),
  refused: z.literal("steps-reach-url").optional(),
  signal: z.string().optional(),
  timed_out: z.literal(true).optional(),
  duration_ms: z.number().optional(),
  traceparent: z.string().optional(),
  stdout: z.string().optional(),
  stderr: z.string().optional(),
  files: z
    .union([
      z.looseObject({
        added: z.array(z.string()),
        changed: z.array(z.string()),
        removed: z.array(z.string()),
        skipped: z.array(z.string()).optional(),
      }),
      z.looseObject({ unmeasured: z.string() }),
    ])
    .optional(),
});

const observed = z.looseObject({
  processes: z.array(process).nullable(),
  http: z.number().int().nullable(),
  page_http: z.number().int().optional(),
  mcp: z.number().int().optional(),
  websocket: z.number().int().optional(),
  files: z
    .array(z.looseObject({ path: z.string(), change: z.enum(["added", "changed", "removed"]), bytes: z.number().int().optional() }))
    .nullable(),
  unmeasured: z.array(z.looseObject({ kind: z.enum(["child_process", "worker_thread", "socket", "files", "page_request"]), detail: z.string() })),
  program_log: z
    .looseObject({
      trace_id: z.string(),
      stamped: z.number().int(),
      services: z.record(
        z.string(),
        z.looseObject({ lines: z.number().int(), file: z.string().nullable(), stamped: z.number().int(), truncated: z.literal(true).optional() }).nullable(),
      ),
    })
    .optional(),
  events: z
    .looseObject({
      trace_id: z.string(),
      stamped: z.number().int(),
      services: z.record(
        z.string(),
        z
          .looseObject({
            lines: z.number().int(),
            file: z.string().nullable(),
            kinds: z.record(z.string(), z.number().int()),
            stamped: z.number().int(),
            stamped_spans: z.array(z.string()).optional(),
            unreadable: z.number().int(),
            unowned: z.number().int(),
            process_requests: z.number().int().optional(),
          })
          .nullable(),
      ),
      process_spans: z.array(z.string()).optional(),
      mcp_spans: z.array(z.string()).optional(),
      whole: z.boolean(),
      open: z.array(eventsGap),
    })
    .nullable()
    .optional(),
});

const eventsRead = z.looseObject({
  of: z.looseObject({ step_record_id: z.string(), step: z.string(), line: z.number().int().nullable() }).nullable(),
  trace_id: z.string().nullable(),
  count: z.looseObject({ kind: z.string() }),
  range: countRange,
  whole: z.boolean(),
  open: z.array(eventsGap),
  maybe: z.record(z.string(), z.number().int()),
  left_out: z.array(leftOutGroup).optional(),
  lines: z.number().int(),
  unreadable: z.number().int(),
  unowned: z.number().int(),
  file: z.string().nullable(),
  waited_ms: z.number(),
  truncated: z.literal(true).optional(),
});

// A step's path (src/execution-events/path.ts): the summary counts by
// kind what a step that ran on one side only did there.
// A writer's own kind's fields hold any JSON value its line did.
const pathKind = z.union([z.enum(PATH_KIND_ORDER as unknown as [PathKind, ...PathKind[]]), z.string().refine(isOwnKind)]);
const pathValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const pathKey = z
  .looseObject({ kind: pathKind })
  .refine((key) => isOwnKind(key.kind) || PATH_KINDS[key.kind as PathKind].fields.every((field) => pathValue.safeParse((key as Record<string, unknown>)[field]).success), {
    message: "an entry of a path holds each field its kind keeps",
  });
const stepPath = z.looseObject({
  requests: z.array(z.looseObject({ method: z.string(), route: z.string().nullable(), status: z.number().int() })),
  entries: z.array(z.intersection(pathKey, z.looseObject({ count: z.number().int().min(1) }))),
  maybe: z.number().int().min(0),
  open: z.array(eventsGap),
});

// What the summary reads of the pages a claim step read (run-summary.ts's
// `inFlightText`): each index a page names is one of `page_requests`.
const pageReading = z.looseObject({
  as: z.string().nullable(),
  page: z.number().int().min(1),
  url: z.string(),
  last_response: z.number().int().min(0).nullable(),
  in_flight: z.array(z.number().int().min(0)),
});
// The ids go out whole in the messages stream's claims attachment
// (messages/map-scenario.ts), so they are checked too.
const pageRequest = z.looseObject({
  method: z.string(),
  url: z.string(),
  trace_id: z.string().nullable().optional(),
  span_id: z.string().nullable().optional(),
  sent_during: z.enum(["this-step", "earlier-step", "hook", "pause"]),
  step: z.looseObject({ line: z.number().int().nullable() }).optional(),
});

// The summary renders each file as a link, so a file is checked to be
// text before a summary is rendered from a run.json copied off a machine.
const judgedViewFile = z.looseObject({ file: z.string(), after_reading_ms: z.number() }).nullable();
const judgedView = z.looseObject({
  pages: z.array(
    z.looseObject({
      as: z.string().nullable(),
      page: z.number().int(),
      url: z.string(),
      title: z.string().nullable(),
      screenshot: judgedViewFile,
      aria: judgedViewFile,
    }),
  ),
  aria_in_claims: z.literal(true).optional(),
});

// What the summary and the judgment read of a step's failures underneath
// (src/run/underneath.ts): the summary judges a cell from run.json alone.
const underneath = z.looseObject({
  statuses: z
    .array(
      z.looseObject({
        status: z.number().int(),
        count: z.number().int().min(1),
        first: z.looseObject({
          method: z.string(),
          url: z.string(),
          via: z.enum(["request", "page", "fetch", "node:http", "node:https"]),
          http_line: z.number().int().min(0),
          as: z.string().optional(),
        }),
      }),
    )
    .optional(),
  page_errors: z
    .array(z.looseObject({ name: z.string().nullable(), count: z.number().int().min(1), first: z.looseObject({ message: z.string(), as: z.string().optional() }) }))
    .optional(),
  unseen: z
    .looseObject({ http_lines: z.number().int().min(0).nullable().optional(), http_omitted: z.number().int().min(1).optional(), page_errors: z.number().int().min(1).optional() })
    .optional(),
});

const step = z.looseObject({
  line: z.number().int().nullable(),
  text: z.string(),
  step: z.string().nullable(),
  status: z.enum(["passed", "failed", "skipped", "undefined", "ambiguous"]),
  step_record_id: z.string().nullable(),
  record: z.string().nullable(),
  mutates: z.boolean().nullable().optional(),
  observed: observed.optional(),
  record_unreadable: z.literal(true).optional(),
  error: z.looseObject({ kind: errorKind.nullable(), message: z.string() }).optional(),
  used: z.array(z.looseObject({ step: z.string(), record: z.string(), result: z.unknown() })).optional(),
  after_step_end: z
    .looseObject({ requests: z.number().int(), processes: z.number().int(), http: z.literal("http.jsonl").optional(), mcp: z.number().int().optional() })
    .optional(),
  program_log_late: z.record(z.string(), z.looseObject({ lines: z.number().int(), file: z.string().nullable(), truncated: z.literal(true).optional() })).optional(),
  events_late: z.record(z.string(), z.looseObject({ lines: z.number().int(), file: z.string().nullable(), truncated: z.literal(true).optional() })).optional(),
  claims: z.array(z.union([eachClaim, comparisonClaim])).optional(),
  observation: z.enum(["observed", "unobserved"]).optional(),
  attempts: z.number().int().optional(),
  settled: z.looseObject({ conditions: z.array(z.string()), stop: z.looseObject({ reading: z.number().int() }).optional() }).optional(),
  pages: z.array(pageReading).optional(),
  page_requests: z.array(pageRequest).optional(),
  judged_view: judgedView.optional(),
  events_read: z.record(z.string(), eventsRead).optional(),
  path: stepPath.optional(),
  underneath: underneath.optional(),
}).refine(
  (entry) => (entry.pages ?? []).every((page) => [page.last_response, ...page.in_flight].every((index) => index === null || index < (entry.page_requests?.length ?? 0))),
  { message: "each request a page names is one of page_requests" },
);

const declared = z.looseObject({
  attachments: z.array(z.string()).optional(),
  labels: z.array(z.looseObject({ name: z.string(), value: z.string() })).optional(),
  links: z.array(z.looseObject({ url: z.string(), name: z.string().optional(), type: z.string().optional() })).optional(),
  parameters: z.array(z.looseObject({ name: z.string(), value: z.string() })).optional(),
  logs: z.array(z.string()).optional(),
});

// An AfterStep hook names the step it ran after; the other two types
// have no step, and a label would otherwise read `step undefined`.
const hook = z
  .looseObject({
    type: z.enum(["before", "after", "after_step"]),
    status: z.enum(["passed", "failed"]),
    error: z.looseObject({ message: z.string(), kind: errorKind }).optional(),
    declared: declared.optional(),
    step_index: z.number().int().optional(),
    name: z.string().optional(),
    trace: z.string().optional(),
    named_traces: z.array(z.looseObject({ as: z.string(), file: z.string() })).optional(),
    requests_trace: z.string().optional(),
    actions: z.array(z.looseObject({ method: z.string(), ms: z.number(), outcome: z.enum(["passed", "failed"]) })).optional(),
    truncated: z.looseObject({ actions: z.number() }).optional(),
  })
  .refine((entry) => entry.type !== "after_step" || entry.step_index !== undefined, {
    message: "an after_step hook names its step_index",
    path: ["step_index"],
  });

const scenario = z.looseObject({
  scenario_record_id: z.string(),
  feature: z.string(),
  line: z.number().int(),
  scenario: z.string(),
  environment: z.string(),
  status: z.enum(["passed", "failed", "stopped"]),
  stopped: z.looseObject({ after_step: z.number().int().min(1), line: z.number().int().nullable() }).optional(),
  started_at: z.iso.datetime(),
  finished_at: z.iso.datetime(),
  browser: z.looseObject({ type: z.string(), version: z.string() }).optional(),
  steps: z.array(step),
  hooks: z.array(hook),
  evidence: z
    .looseObject({ dir: z.string(), screenshots: z.array(z.looseObject({ file: z.string(), at: z.iso.datetime(), as: z.string().optional() })) })
    .optional(),
  teardown_errors: z.array(z.looseObject({ fixture: z.string(), message: z.string() })).optional(),
  do: z.string().optional(),
  system: z.enum(["base", "old"]).optional(),
  row: z.looseObject({ feature: z.string(), line: z.number().int() }).optional(),
  claims: z
    .looseObject({
      held: z.number().int(),
      broken: z.number().int(),
      unobserved: z.number().int().optional(),
      unjudged: z.number().int().optional(),
      for_judgment: z.number().int().optional(),
    })
    .optional(),
  judged_by: z.enum(["compat", "nothing", "judgment"]).optional(),
  role: z.enum(["required", "control"]).optional(),
  expects: z.array(z.string()).optional(),
}).refine((entry) => entry.status !== "stopped" || entry.stopped !== undefined, {
  message: "a stopped scenario names the step it was stopped after",
  path: ["stopped"],
});

// The verdict table (src/run/verdict-table.ts), which the summary leads
// with and the Allure results and the messages stream carry per scenario.
const systemName = z.enum(["head", "base", "old"]);

// A fail, broke, or flaky cell is read as `<outcome>@<line>`, so one with
// no line would render as `fail@undefined` rather than be refused.
const tableCell = z
  .looseObject({
    system: systemName,
    environment: z.string(),
    role: z.enum(["required", "control"]),
    conditions: z.record(z.string(), z.union([z.boolean(), z.string(), z.null()])),
    outcome: z.enum(["pass", "fail", "broke", "stopped", "flaky", "not-run"]),
    line: z.number().int().optional(),
    runs: z.number().int(),
    claim: z.number().int().min(0).optional(),
    actuals: z
      .array(z.union([z.looseObject({ value: z.unknown() }), z.looseObject({ json_start: z.string(), json_bytes: z.number().int() }), z.looseObject({ reason: z.string() })]))
      .optional(),
    reason: z.string().optional(),
  })
  .refine((cell) => cell.outcome === "pass" || cell.outcome === "not-run" || cell.line !== undefined, {
    message: "a fail, broke, stopped, or flaky cell names the line it stopped at",
    path: ["line"],
  })
  .refine((cell) => (cell.outcome === "fail" ? cell.claim !== undefined && cell.actuals?.length === cell.runs : cell.claim === undefined && cell.actuals === undefined), {
    message: "a fail cell, and only a fail cell, names the claim that broke and the actual value of each of its runs",
    path: ["claim"],
  });

// A row's judgment (src/run/judgments.ts): the summary reads its state
// and reason, and each value's line, state, and the judgment it cites.
const judgmentState = z.enum(["judged", "misses", "stale", "pending", "uncitable"]);
const rowJudgment = z.looseObject({
  state: judgmentState,
  reason: z.string(),
  reads: z.array(
    z.looseObject({
      line: z.number().int(),
      step: z.string(),
      claim: z.number().int().min(0),
      environment: z.string(),
      quality: z.string().nullable(),
      value_from: z.string(),
      value_digest: z.string(),
      measured: z.string().nullable(),
      record: z.string().nullable(),
      state: judgmentState,
      judgment: z
        .looseObject({ value_digest: z.string(), verdict: z.enum(["meets", "misses"]), by: z.string(), because: z.string(), run_id: z.string(), at: z.string(), in_base: z.boolean().optional() })
        .optional(),
    }),
  ),
});

const table = z.looseObject({
  base: z.looseObject({ ref: z.string(), commit: z.string() }).nullable(),
  mapping_changed: z.boolean().nullable(),
  mapping_changes: z
    .looseObject({ files: z.array(z.string()), config: z.boolean(), conditions: z.array(z.string()), default_environments: z.boolean(), unseen: z.array(z.string()) })
    .nullable(),
  judgments_changed: z.array(z.string()).optional(),
  systems: z.array(z.looseObject({ system: systemName, environment: z.string() })),
  rows: z.array(
    z.looseObject({
      feature: z.string(),
      line: z.number().int(),
      name: z.string(),
      change: z.enum(["unchanged", "changed", "new", "removed"]).nullable(),
      renamed_from: z.looseObject({ feature: z.string(), name: z.string() }).optional(),
      retagged: z.literal(true).optional(),
      conditions: z.array(z.string()),
      expects: z.array(z.string()).optional(),
      cells: z.array(tableCell),
      verdict: z.enum(["held", "proven", "removed", "failed", "unproven", "moved"]),
      reason: z.string(),
      judgment: rowJudgment.optional(),
      lines: z.array(z.string()).optional(),
    }),
  ),
  left_out: z.number().int(),
  proof_runs: z.number().int().min(1),
});

// run.json's `flags` (src/run/flag-rows.ts): the summary reads each row's
// service, flag, and side, its counts, how many criteria it holds, the
// gates of their cells, and, when a flags list was read, where its side is
// listed and whether it is the only side evaluated.
const count = z.number().int().min(0);
const flagRow = z.looseObject({
  service: z.string().optional(),
  name: z.string(),
  side: z.string(),
  criteria: z.array(z.looseObject({ cells: z.array(z.looseObject({ gates: z.array(z.string().nullable()) })) })),
  counts: z.looseObject({ held: count, proven: count, failed: count, unproven: count, moved: count, controls: count }),
  listed_in: z.array(z.string()).optional(),
  only_side_evaluated: z.literal(true).optional(),
});

// run.json's `routes` (src/run/route-rows.ts): the summary reads each
// entry's method and route, its handlers, where it is listed, its
// requests, and the requests of each cell, by environment.
const route = z.looseObject({
  method: z.string(),
  route: z.string().nullable(),
  handlers: z.array(z.string()),
  listed_in: z.array(z.string()),
  requests: count,
  criteria: z.array(z.looseObject({ cells: z.array(z.looseObject({ environment: z.string(), requests: count })) })),
});

// A system's `lists` (docs/spec.md "Lists"): the summary reads whether
// its routes list was read.
const systemList = z.union([z.looseObject({ entries: count, error: z.null() }), z.looseObject({ entries: z.null(), error: z.string() })]);

// One service of run.json's `systems[]`: the summary reads its log, where
// its code is and the commit a checkout had, and what its program log,
// its events, and its lists came to.
const systemService = z.looseObject({
  name: z.string(),
  code: z.string().optional(),
  root: z.string().optional(),
  commit: z.string().nullable().optional(),
  dirty: z.boolean().nullable().optional(),
  log: z.string().nullable().optional(),
  error: z.string().nullable().optional(),
  program_log: z
    .looseObject({ stamped: z.number().int(), lines: z.number().int(), late: z.number().int(), tagged: z.number().int() })
    .nullable()
    .optional(),
  events: z
    .looseObject({
      file: z.string().nullable(),
      lines: z.number().int(),
      owned: z.number().int(),
      late: z.number().int(),
      unowned: z.number().int(),
      unreadable: z.number().int(),
      undefined_kinds: z.record(z.string(), z.number().int()),
    })
    .nullable()
    .optional(),
  lists: z.looseObject({ routes: systemList.optional(), flags: systemList.optional(), tables: systemList.optional() }).optional(),
});

// run.json's `paths` (src/run/path-view.ts): the summary reads each
// pair's sides and counts, and each criterion's steps and differences.
const pathSide = z.looseObject({ system: systemName, environment: z.string() });
const pathExecution = z
  .looseObject({ scenario_record_id: z.string(), outcome: z.enum(["pass", "fail", "broke", "stopped", "flaky", "not-run"]), line: z.number().int().optional() })
  .refine((side) => side.outcome === "pass" || side.outcome === "not-run" || side.line !== undefined, { message: "a side that did not pass names the line it stopped at", path: ["line"] });
const pathDifference = z.intersection(pathKey, z.looseObject({ intent: z.number().int().min(1).optional(), a: countRange, b: countRange }));
const pathStep = z.union([
  z.looseObject({
    line: z.number().int().nullable(),
    text: z.string(),
    ran: z.literal("both"),
    changed: z.array(pathDifference),
    open: z.array(pathDifference),
    gaps: z.looseObject({ a: z.array(eventsGap), b: z.array(eventsGap) }),
  }),
  z.looseObject({ line: z.number().int().nullable(), text: z.string(), ran: z.enum(["a", "b"]) }),
]);
const pathComparison = z.looseObject({
  between: z.union([
    z.looseObject({ kind: z.literal("base") }),
    z.looseObject({ kind: z.literal("condition"), name: z.string(), a: z.union([z.boolean(), z.string(), z.null()]), b: z.union([z.boolean(), z.string(), z.null()]) }),
  ]),
  a: pathSide,
  b: pathSide,
  unread: z.string().nullable(),
  // A run.json an earlier build wrote has no `marked_only`.
  counts: z.looseObject({ changed: count, open: count, same_so_far: count, marked_only: count.optional(), same: count, not_compared: count }),
  criteria: z.array(
    z.looseObject({
      feature: z.string(),
      line: z.number().int(),
      name: z.string(),
      result: z.enum(["changed", "open", "same_so_far", "marked_only", "same"]),
      // A run.json an earlier build wrote has no `explained_by`.
      explained_by: z.enum(["intent", "criterion_change"]).nullable().optional(),
      a: pathExecution,
      b: pathExecution,
      steps: z.array(pathStep).optional(),
    }),
  ),
  not_compared: z.array(z.looseObject({ feature: z.string(), line: z.number().int(), reason: z.string() })),
});

const document = z.looseObject({
  command: z.literal("run"),
  nukadoko: z.string(),
  // A run id is joined into paths (the run's own records, its exports
  // manifest, and whether it is this project's run), so it has to be the
  // one path segment nuka run generates.
  run_id: z.string().refine((value) => isGeneratedId("run", value), { message: "expected a run id nuka run generates, run-YYYYMMDD-HHMMSS-xxxx" }),
  verdict: z.enum(["passed", "failed"]),
  started_at: z.iso.datetime(),
  finished_at: z.iso.datetime(),
  commit: z.looseObject({ sha: z.string(), dirty: z.boolean() }).nullable(),
  environments: z.array(
    z.looseObject({
      name: z.string(),
      target_version: z.string().nullable(),
      base_url: z.string().nullable().optional(),
      conditions: z.record(z.string(), z.union([z.boolean(), z.string()])).optional(),
    }),
  ),
  systems: z
    .array(
      z.looseObject({
        name: z.string(),
        tree: systemName.optional(),
        primary: z.string(),
        url: z.string().nullable(),
        services: z.array(systemService),
      }),
    )
    .optional(),
  selection: z.enum(["full", "partial"]),
  tag_selection: z.looseObject({ expressions: z.array(z.string()), left_out: z.number().int() }).optional(),
  headed: z.literal(true).optional(),
  check: z.enum(["ran", "skipped"]).optional(),
  counts: z.looseObject({
    scenarios: z.number().int(),
    passed: z.number().int(),
    failed: z.number().int(),
    stopped: z.number().int().optional(),
    controls: z.number().int(),
    not_run: z.number().int(),
    controls_not_run: z.number().int(),
  }),
  scenarios: z.array(scenario),
  table,
  flags: z.array(flagRow).optional(),
  routes: z.array(route).optional(),
  paths: z.array(pathComparison).optional(),
  // The change's intent (src/run/intent-file.ts): the summary reads how
  // it was declared and what each row came to.
  intent: z
    .looseObject({
      file: z.string(),
      declared_in: z.looseObject({ commit: z.string(), subject: z.string(), first: z.boolean() }).nullable(),
      changed_after: z.array(z.looseObject({ commit: z.string(), subject: z.string() })),
      uncommitted: z.boolean(),
      problems: z.array(z.looseObject({ line: z.number().int().nullable(), message: z.string() })),
      rows: z.array(
        z.looseObject({
          row: z.number().int().min(1),
          line: z.number().int().min(1),
          target: z.string(),
          observation: z.string(),
          before: z.string(),
          after: z.string(),
          result: z.enum(["as_intended", "not_happening", "not_reached"]),
          as_intended: z.array(z.looseObject({ feature: z.string(), line: z.number().int() })),
          not_happening: z.array(z.looseObject({ feature: z.string(), line: z.number().int() })),
        }),
      ),
    })
    .optional(),
  walk: z
    .looseObject({
      pauses: z.array(
        z.looseObject({
          pause: z.number().int().min(1),
          line: z.number().int().nullable(),
          step_record_id: z.string(),
          paused_at: z.iso.datetime(),
          answered_at: z.iso.datetime(),
          answer: z.enum(["next", "stop"]),
          views: z.array(
            z.looseObject({
              as: z.string().nullable(),
              page: z.number().int(),
              url: z.string(),
              title: z.string().nullable(),
              screenshot: z.string().nullable(),
              aria: z.string().nullable(),
            }),
          ),
          http: z.string().optional(),
        }),
      ),
    })
    .optional(),
  findings: z.array(
    z.looseObject({
      severity: z.string(),
      code: z.string(),
      message: z.string(),
      file: z.string().optional(),
      line: z.number().int().optional(),
      step: z.string().optional(),
    }),
  ),
});

/** The run.json text as a document a report can read, or why not. */
export function parseRunDocument(text: string): { readonly document: RunDocument } | { readonly problem: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { problem: `does not parse as JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  const version = parsed !== null && typeof parsed === "object" ? (parsed as { schema_version?: unknown }).schema_version : undefined;
  if (version !== ENVELOPE_SCHEMA_VERSION) {
    return { problem: `has schema_version ${JSON.stringify(version ?? null)}, and this release reads ${ENVELOPE_SCHEMA_VERSION}` };
  }
  const result = document.safeParse(parsed);
  if (!result.success) return { problem: `does not have the fields nuka report reads: ${formatValidationIssues(result.error.issues)}` };
  return { document: parsed as RunDocument };
}
