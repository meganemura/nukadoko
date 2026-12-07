import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ListKind } from "../execution-events/lists.js";
import type { Finding } from "../finding/finding.js";
import { runDir } from "./run-exports.js";
import { runRelativeDir, runsRelativeDir } from "./state-layout.js";
import type { AfterStepEndCounts, ScenarioEvidence, ScenarioHookRecord, ScenarioStatus, ScenarioStepStatus, ScenarioStop } from "./scenario-record.js";
import type { CountRange } from "../execution-events/count.js";
import type { PathKey, StepPath } from "../execution-events/path.js";
import type { MarkedHolds } from "../execution-events/tables.js";
import type { TraceGap } from "../execution-events/tally.js";
import type { ClaimReadingValue, ClaimRecord, ErrorKind, EventsReadRecord, HttpVia, JsonValue, JudgedView, ObservedCounts, PageReadingRecord, PageRequestRecord, SettledRecord } from "./types.js";

// Responsibility: run.json, the one document a `nuka run` leaves in its
// own directory, `<stateDir>/runs/<run_id>/`, and what `nuka run --json`
// prints. It holds what
// an agent or an auditor needs without opening another file: the commit and
// condition the run ran under, every scenario with its steps, each failed
// step's message and the values it read, the command that reruns a failed
// scenario, and every finding the run raised. The run summary is rendered
// from this document alone (src/run/run-summary.ts), so the two cannot
// disagree, and a summary can be rendered again from a run.json copied off
// a CI machine. Step records sit beside it, under the same directory's
// `steps/`, for the detail: traces, screenshots, `http.jsonl`, and the full
// args and result of each step. Every path the document names is relative
// to the run directory, so a run directory reads the same after it is
// uploaded, downloaded, or moved.
//
// It is also the run's completion marker. Only the invocation that ran
// everything knows the run is over and how it ended (a run-scope hook can
// fail after every scenario passed), so it writes this file last, and
// retention and `nuka report` read its presence as proof that the run ended.
// A rename makes the write atomic, so retention in another process never
// reads half a file as "no marker".

export const RUN_RESULT_FILE_NAME = "run.json";

export interface RunUsed {
  readonly step: string;
  /** The producer's step record directory, relative to the run directory. */
  readonly record: string;
  /** The producer's result, or a bounded preview of it when `truncated`
   * (src/run/run-document.ts's `boundUsedResult`); `record` holds the
   * whole value. */
  readonly result: unknown;
  readonly truncated?: true;
  /** The whole result's JSON size in bytes, only when `truncated`. */
  readonly result_bytes?: number;
}

export interface RunStep {
  /** The step's line in its feature file; `null` when the pickle step names
   * no line in the document. */
  readonly line: number | null;
  readonly text: string;
  /** The step name the line matched, or `null` when it matched none or
   * more than one. */
  readonly step: string | null;
  readonly status: ScenarioStepStatus;
  /** The step record's id, the value `nuka do --use` takes; `null` when
   * none was written (the step never began). */
  readonly step_record_id: string | null;
  /** The step record's directory, relative to the run directory
   * (`steps/<step_record_id>`); `null` when none was written. */
  readonly record: string | null;
  /** The step's `mutates` declaration, present when it has a step record. */
  readonly mutates?: boolean | null;
  /** What the step record measured, present when it has one. */
  readonly observed?: ObservedCounts;
  /** `true` when the step wrote a step record that could not be read back,
   * so `mutates` and `observed` are missing for a reason, not because
   * nothing ran. */
  readonly record_unreadable?: true;
  /** Present when the step failed, or never began for a reason
   * (`undefined`, `ambiguous`). `kind` is the step record's `error.kind`,
   * and `null` when no step record says. */
  readonly error?: { readonly kind: ErrorKind | null; readonly message: string };
  /** For a failed step that read results from earlier steps: each one, and
   * the result it read. */
  readonly used?: readonly RunUsed[];
  /** The step record's scenario entry's `after_step_end`: actions the step
   * started after its record was written. */
  readonly after_step_end?: AfterStepEndCounts;
  /** The lines of each service's log that carry the step's trace id and
   * arrived after its record was written, found when the system stopped,
   * by service: only a service with such a line. Present only when there
   * is one. */
  readonly program_log_late?: Readonly<Record<string, RunProgramLogLate>>;
  /** The lines of each service's execution events that carry the step's
   * trace id and arrived after its record was written, found when the
   * system stopped, by service: only a service with such a line. Present
   * only when there is one. */
  readonly events_late?: Readonly<Record<string, RunEventsLate>>;
  /** What the program's execution events say the step did, counted by
   * what each line did, from every line of its trace: its slice and its
   * late lines alike, found when the system stopped. Absent when the
   * system has no events file, or the step read none. */
  readonly path?: StepPath;
  /** A claim step's claims, as its step record holds them, with each value
   * whose JSON is longer than `CLAIM_VALUE_MAX_BYTES` cut (`RunClaim`). */
  readonly claims?: readonly RunClaim[];
  /** A claim step's `observation`, copied from its step record. */
  readonly observation?: "observed" | "unobserved";
  /** A claim step's `attempts`, copied from its step record. */
  readonly attempts?: number;
  /** A polled claim step's `settled`, copied from its step record. */
  readonly settled?: SettledRecord;
  /** What the pages had received on the reading a claim step's claims
   * were judged on, and the requests it names, copied from its step
   * record. */
  readonly pages?: readonly PageReadingRecord[];
  readonly page_requests?: readonly PageRequestRecord[];
  /** A claim step's `judged_view`, copied from its step record with each
   * file named from the run directory, where summary.md is. */
  readonly judged_view?: JudgedView;
  /** A claim step's readings of execution events, copied from its step
   * record. */
  readonly events_read?: Readonly<Record<string, EventsReadRecord>>;
  /** What the step saw of the program failing underneath it, from its
   * record's page errors and its http.jsonl (docs/spec.md "Failures
   * underneath"). Present only when it holds something. */
  readonly underneath?: RunUnderneath;
}

/** A step's failures underneath, grouped by what an `@expects:` tag
 * names. An unhandled error the program reports is not copied here: it is
 * already an entry of the step's `path` (`kind: "error"`, `handled:
 * false`), and is read there. */
export interface RunUnderneath {
  /** The step's http.jsonl lines with a status from 500 to 599, by
   * status, ascending. */
  readonly statuses?: readonly RunStatusGroup[];
  /** The uncaught page errors on the step's record, by name, in the order
   * the first of each arrived. `name` is `null` for an error with no
   * name, which no tag can name. */
  readonly page_errors?: readonly RunPageErrorGroup[];
  /** What nukadoko could not see under the step, so cannot rule out:
   * http.jsonl lines that were not written (the record's
   * `http_log_failed`) or do not parse, `null` when the file could not
   * be read at all; the page's requests left out of http.jsonl, such as a
   * script or an image (the sum of the record's `http_omitted`), whose
   * status was not kept; and page errors past the record's cap of 100,
   * whose names were not kept. Never a reason to turn a cell broke. */
  readonly unseen?: { readonly http_lines?: number | null; readonly http_omitted?: number; readonly page_errors?: number };
}

export interface RunStatusGroup {
  readonly status: number;
  readonly count: number;
  /** The first such line, where a reader starts. `http_line` is its index
   * in the step's http.jsonl, counted from 0. */
  readonly first: { readonly method: string; readonly url: string; readonly via: HttpVia; readonly http_line: number; readonly as?: string };
}

export interface RunPageErrorGroup {
  readonly name: string | null;
  readonly count: number;
  /** The first such error: its message's first line, and the `pageAs`
   * context it came from when it is not the default one. */
  readonly first: { readonly message: string; readonly as?: string };
}

/** A step's late lines of the program's log. */
export interface RunProgramLogLate {
  readonly lines: number;
  /** `program-log-late.<service>.txt` in the step record's directory, or `null`
   * when it could not be written. */
  readonly file: string | null;
  /** The lines came to more than 16 MiB, so the file holds the first of
   * them. */
  readonly truncated?: true;
}

/** A step's late lines of one service's execution events. */
export interface RunEventsLate {
  readonly lines: number;
  /** `events-late.<service>.jsonl` in the step record's directory, or
   * `null` when it could not be written. */
  readonly file: string | null;
  /** The lines came to more than 16 MiB, so the file holds the first of
   * them. */
  readonly truncated?: true;
}

/** A claim as run.json carries it. A value whose JSON is longer than
 * `CLAIM_VALUE_MAX_BYTES` becomes the start of that JSON text, and
 * `actual_bytes` or `expected_bytes` holds the whole value's size; the
 * step record keeps the value whole. An item claim of `each` is cut the
 * same way. */
export type RunClaim = ClaimRecord & {
  readonly actual_bytes?: number;
  readonly expected_bytes?: number;
  readonly after_system_stop?: RunAfterSystemStop;
  /** On a `for-judgment` claim: the digest of the value the step record
   * holds whole (`sha256:` and the hex of its JSON with object keys
   * sorted), which a judgment cites (docs/spec.md "Judgments"). */
  readonly value_digest?: string;
};

/** A claim on a count of execution events, judged again once the system
 * stopped, over every line of the producer's trace the program wrote:
 * present only when lines of that trace arrived after the claim was
 * judged. When `outcome` is not the claim's own, the claim was judged on
 * lines that were still on their way, and the run marks the cell
 * `broke`. */
export interface RunAfterSystemStop {
  /** The readable lines of the trace, all of them. */
  readonly lines: number;
  readonly range: CountRange;
  readonly outcome: "held" | "broken" | "unjudged";
  /** How many lines arrived after the claim, and, for `unjudged`, why
   * the count still answers nothing. */
  readonly reason: string;
}

/** The longest claim value, as JSON, that run.json carries whole. */
export const CLAIM_VALUE_MAX_BYTES = 1024;

export interface RunScenario {
  readonly scenario_record_id: string;
  readonly feature: string;
  readonly line: number;
  readonly scenario: string;
  /** The environment this execution ran under, one of the run's
   * `environments`. */
  readonly environment: string;
  readonly status: ScenarioStatus;
  /** Present when a walk was stopped with steps still to run: the step it
   * was stopped after, and its line. `status` is then `stopped`, or
   * `failed` when an After hook failed after the stop. */
  readonly stopped?: ScenarioStop;
  readonly started_at: string;
  readonly finished_at: string;
  /** The browser this scenario launched, when it launched one. */
  readonly browser?: { readonly type: string; readonly version: string };
  readonly steps: readonly RunStep[];
  readonly hooks: readonly ScenarioHookRecord[];
  /** The scenario's own evidence directory (hook traces and attachments,
   * the final screenshot), relative to the run directory
   * (`scenarios/<scenario_record_id>`). Absent when the scenario left none
   * of them, since the directory is then removed. */
  readonly evidence?: ScenarioEvidence;
  readonly teardown_errors?: readonly { readonly fixture: string; readonly message: string }[];
  /** For a failed or stopped scenario: the command that runs it alone, in
   * its own environment. Absent for a control execution, whose failure is what the
   * table reads as proof, not a failure to rerun. */
  readonly do?: string;
  /** How this execution counts in the table (`table.rows[].cells[].role`):
   * `required` where the environment meets every condition the scenario's
   * tags name, `control` where it does not. Absent in a run.json an
   * earlier build wrote. */
  readonly role?: "required" | "control";
  /** The `@expects:` tags the execution ran under, as written, each once:
   * the failures underneath it (`steps[].underneath`, an unhandled error
   * on a step's `path`) its cell accepts. Absent when it ran under
   * none. */
  readonly expects?: readonly string[];
  /** The system this execution ran in, for an execution of the base or the
   * old system of `nuka run --base`; absent for head's. */
  readonly system?: "base" | "old";
  /** For an execution of the base or the old system: the row of the table
   * it is a cell of. `feature` and `line` above, and each step's
   * `line`, are where it ran, in that system's own feature file, which for
   * the old system is the ref's. */
  readonly row?: { readonly feature: string; readonly line: number };
  /** Present for an execution the base system ran for `paths` alone, which
   * is no cell of the table: what it came to, in a cell's words, since no
   * cell holds it. */
  readonly for_paths?: Pick<RunPathExecution, "outcome" | "line">;
  /** How the claims of the scenario's claim steps came out, counted once
   * per claim (an `each` is one claim). `unobserved` and `unjudged` are
   * present only above 0. A claim step that did not run counts nothing.
   * Absent in a run.json an earlier build wrote. */
  readonly claims?: RunScenarioClaims;
  /** Present only for a scenario in which no claim on a Then line was
   * judged (held, broken, or unjudged; a claim on another line does not
   * count): `compat` when a compat step is bound in Then position, so a
   * judgment nukadoko cannot see may have been made by a throw, and
   * `nothing` otherwise; `judgment` when every claim judged on a Then
   * line was a judged-as claim, so a judgment decides the criterion and
   * no compare does. */
  readonly judged_by?: "compat" | "nothing" | "judgment";
}

/** A scenario's claim counts by outcome. */
export interface RunScenarioClaims {
  readonly held: number;
  readonly broken: number;
  readonly unobserved?: number;
  readonly unjudged?: number;
  /** judged-as claims that read their value: a judgment decides each, so
   * none is counted as `held`. */
  readonly for_judgment?: number;
}

/** What one cell of the table holds after its executions: `pass` when
 * every one passed; `fail` when every one broke the same claim of a Then
 * at `line`; `broke` when every one stopped at `line` before a claim there
 * was judged (a Given or When error, an undefined line, a claim nukadoko
 * could not judge, a hook); `stopped` when a walk (`nuka run --step`) was
 * stopped after the step at `line`, so the steps after it did not run;
 * `flaky` when they disagree, `line` naming the first that did not pass;
 * `not-run` when none ran, with the reason. */
export type RunCellOutcome = "pass" | "fail" | "broke" | "stopped" | "flaky" | "not-run";

/** A system of the run (docs/spec.md "Verdicts"): `head`, the tree the run
 * was started in; `base`, the ref's code under head's criteria and
 * mapping; `old`, head's code under the ref's criteria and mapping. */
export type RunSystemName = "head" | "base" | "old";

/** One criterion in one system and environment (src/run/verdict-table.ts). */
export interface RunTableCell {
  readonly system: RunSystemName;
  readonly environment: string;
  readonly role: "required" | "control";
  /** What the role came from: for each condition the row's tags name, the
   * value the environment declares, or `null` when it declares none,
   * which counts as off. The environment's word, not a measurement:
   * nukadoko does not check it against the program (docs/spec.md
   * "Verdicts"). */
  readonly conditions: Readonly<Record<string, boolean | string | null>>;
  readonly outcome: RunCellOutcome;
  /** The feature file line `fail`, `broke`, and `flaky` name. */
  readonly line?: number;
  /** The executions the cell holds: more than 1 under `--repeat`, and for
   * a control whose Then failed, the proof runs (`--proof-runs`). */
  readonly runs: number;
  /** For `fail`: the claim every run broke, by its position among its
   * step's claims, counted from 0. Runs agree when they broke the same
   * claim at the same line, whatever value each saw. */
  readonly claim?: number;
  /** For `fail`: the actual value the broken claim saw in each run, in
   * run order, as a polled reading names a value. */
  readonly actuals?: readonly ClaimReadingValue[];
  /** Why a `not-run` cell did not run; for a `broke` cell at the
   * scenario's line, the hook every run failed in; for a control `broke`
   * whose proof round could not finish, why it could not. */
  readonly reason?: string;
}

/** What the table says of one criterion: green `held`, `proven`, or
 * `removed`; red `failed`, `unproven`, or `moved`. */
export type RunRowVerdict = "held" | "proven" | "removed" | "failed" | "unproven" | "moved";

/** The verdicts that turn the gate red. */
export const RED_VERDICTS: ReadonlySet<RunRowVerdict> = new Set(["failed", "unproven", "moved"]);

/** Where a judged value stands against the committed judgments: one
 * cites it and says it meets the sentence (`judged`) or misses it
 * (`misses`); one cites another value of the same claim (`stale`); none
 * cites the claim (`pending`); or the value is in no channel nukadoko
 * recorded, so no judgment can cite it (`uncitable`). Only `judged`
 * leaves the gate green. */
export type RunJudgmentState = "judged" | "misses" | "stale" | "pending" | "uncitable";

/** The judgment a judged value is read against: the one that cites it,
 * or, for a `stale` value, the latest one of the same claim. */
export interface RunCitedJudgment {
  readonly value_digest: string;
  readonly verdict: "meets" | "misses";
  readonly by: string;
  readonly because: string;
  readonly run_id: string;
  readonly at: string;
  /** For a `stale` value: the value that judgment cited, as its file
   * holds it, and where it first differs from the value read now. */
  readonly value?: unknown;
  readonly difference?: string;
  /** Under `--base`: whether the base's judgment file already held this
   * judgment (`false` when the change brought it). Absent without a base,
   * and when the base's file could not be read. */
  readonly in_base?: boolean;
}

/** One value a run read for a judgment: which Then and claim read it, in
 * which environment, its digest, and where it stands. */
export interface RunJudgedRead {
  readonly line: number;
  readonly step: string;
  readonly claim: number;
  readonly environment: string;
  /** The quality the sentence names: the claim's `expected_text`. */
  readonly quality: string | null;
  readonly value_from: string;
  readonly value_digest: string;
  /** The channel the value was measured on, `aria-snapshot` for a tree
   * nukadoko took, or `null` when nukadoko recorded no channel that
   * holds it. */
  readonly measured: string | null;
  /** The step record, relative to the run directory. */
  readonly record: string | null;
  readonly state: RunJudgmentState;
  readonly judgment?: RunCitedJudgment;
}

/** run.json's `judgment` on a row: the state that decides the gate (the
 * first of `misses`, `uncitable`, `stale`, `pending` that a value is
 * in, else `judged`), why, and each value read. */
export interface RunRowJudgment {
  readonly state: RunJudgmentState;
  readonly reason: string;
  readonly reads: readonly RunJudgedRead[];
}

/** How a criterion compares with `nuka run --base`'s ref. */
export type RunRowChange = "unchanged" | "changed" | "new" | "removed";

/** One criterion: one scenario, or one Examples row of an outline. */
export interface RunTableRow {
  readonly feature: string;
  readonly line: number;
  readonly name: string;
  /** How the criterion compares with `--base`'s ref, `null` without
   * one. */
  readonly change: RunRowChange | null;
  /** For an `unchanged` criterion the ref holds under another name or in
   * another file: where. Its row runs in the old system, as a retagged
   * one does. */
  readonly renamed_from?: { readonly feature: string; readonly name: string };
  /** For an `unchanged` criterion whose tags differ from the ref's: `true`.
   * Its row runs in the old system, as one under a changed mapping does. */
  readonly retagged?: true;
  /** The criterion's condition tags and `@held`, as written, each once. */
  readonly conditions: readonly string[];
  /** The criterion's `@expects:` tags that read, as written, each once.
   * Absent when it has none. */
  readonly expects?: readonly string[];
  /** One cell per system and environment the criterion runs in, in the
   * order of `systems`. A `removed` criterion has none. */
  readonly cells: readonly RunTableCell[];
  readonly verdict: RunRowVerdict;
  /** Why the row has its verdict, in one sentence. */
  readonly reason: string;
  /** For a criterion whose Then asks for a judgment and whose required
   * head cells passed: what the judgments say of the values this run
   * read, beside the verdict and never folded into it (docs/spec.md
   * "Judgments"). */
  readonly judgment?: RunRowJudgment;
  /** For a `removed` criterion: its sentences at the ref, as a person
   * reads them, since head no longer holds them. */
  readonly lines?: readonly string[];
}

/** What changed in the mapping since `nuka run --base`'s ref. */
export interface RunMappingChanges {
  readonly files: readonly string[];
  readonly config: boolean;
  readonly conditions: readonly string[];
  readonly default_environments: boolean;
  /** Why the comparison could not see the mapping whole, each a reason
   * that makes `mapping_changed` true (src/run/system-obstacles.ts). */
  readonly unseen: readonly string[];
}

/** run.json's `table`: one row per criterion, one cell per system and
 * environment (docs/spec.md "Verdicts"). */
export interface RunTable {
  /** The ref `nuka run --base` compared against, and the commit it named
   * when the run started; `null` without `--base`. */
  readonly base: { readonly ref: string; readonly commit: string } | null;
  /** Whether the mapping (every file under the features directory but the
   * `.feature` files, and the config's mapping part) changed since the
   * base; `null` without one. */
  readonly mapping_changed: boolean | null;
  /** What changed in the mapping since the base, `null` without one:
   * each file under the features directory but a `.feature` file that was
   * added, removed, or edited, relative to the project root; whether the
   * config's mapping part changed; each environment whose `conditions`
   * changed; whether `defaultEnvironments` changed; and what the
   * comparison could not see. */
  readonly mapping_changes: RunMappingChanges | null;
  /** Under `--base`: each judgment file added, removed, or edited since
   * the ref, relative to the project root. Judgments are not mapping (a
   * judgment changes no step), so a reviewer reads them here. Absent
   * without `--base`. */
  readonly judgments_changed?: readonly string[];
  /** The table's columns, in order: each system and environment. */
  readonly systems: readonly { readonly system: RunSystemName; readonly environment: string }[];
  readonly rows: readonly RunTableRow[];
  /** How many selected criteria the run left out because `--env` named
   * no environment that meets their conditions: each would have had no
   * required cell, so nothing it showed would count. 0 without `--env`,
   * where `nuka check` reports such a criterion as `condition-unmet`. */
  readonly left_out: number;
  /** `--proof-runs`: how many runs that broke the same claim a control
   * needs before it proves its row, so a reader of the table knows what
   * `proven` took. */
  readonly proof_runs: number;
}

/** run.json's `flags`: one row per service, flag, and side that a `flag`
 * line of a head step names (docs/spec.md "Execution events"), the side as
 * the line names it, never as an environment's conditions declare it
 * (src/run/flag-rows.ts). Evidence for a reader's decision, not a
 * verdict. */
export interface RunFlagRow {
  /** The service whose events file held the lines: the one that evaluated
   * the flag. Each service of the system evaluates its own, so a row is
   * one (service, name, side). Absent on a run.json written before a
   * system could hold several services, and on a row of a system that
   * read no service's events. */
  readonly service?: string;
  readonly name: string;
  readonly side: string;
  /** Each criterion with a head execution whose steps evaluated the flag
   * on this side, in the table's row order. */
  readonly criteria: readonly RunFlagCriterion[];
  readonly counts: RunPlaceCounts;
  /** Present when a head system's flags list was read: each environment
   * whose list declares this side of the flag, in the run's order; empty
   * for a side the lines named and no list declares. A row whose
   * `criteria` is empty is a declared side no criterion evaluated. */
  readonly listed_in?: readonly string[];
  /** Present on the one side of a flag that any criterion's steps
   * evaluated, when they evaluated no other side of it. */
  readonly only_side_evaluated?: true;
}

/** A criterion of a row of run.json's `flags` or `routes`: the table
 * row's identity and verdict, and the head cells whose executions reached
 * the row's place (src/run/place-criteria.ts). */
export interface RunPlaceCriterion<Cell extends RunPlaceCell> {
  readonly feature: string;
  readonly line: number;
  readonly name: string;
  /** The table row's verdict, over all its cells, at every place. */
  readonly verdict: Exclude<RunRowVerdict, "removed">;
  /** In the table's column order. */
  readonly cells: readonly Cell[];
}

/** A head cell of a place's criterion, as the table holds it. */
export interface RunPlaceCell {
  readonly environment: string;
  readonly role: "required" | "control";
  readonly outcome: RunCellOutcome;
  /** The line `fail`, `broke`, `stopped`, and `flaky` name. */
  readonly line?: number;
}

export type RunFlagCriterion = RunPlaceCriterion<RunFlagCell>;

/** A head cell of a flag row's criterion, with the gates of its flag
 * lines on the row's side. */
export interface RunFlagCell extends RunPlaceCell {
  /** Each gate the cell's flag lines on this side name, once: the
   * format's gates in its order, then any other word, then `null` for a
   * line that named none. */
  readonly gates: readonly (string | null)[];
}

/** A place's criteria by the verdict of their table row, counted where
 * the criterion has a required cell at the place. A criterion whose cells
 * there are all controls is counted under `controls` alone: its row's
 * verdict rests on cells elsewhere, and a control that broke is never
 * proof (docs/spec.md "Verdicts"). The six counts sum to the criteria. */
export interface RunPlaceCounts {
  readonly held: number;
  readonly proven: number;
  readonly failed: number;
  readonly unproven: number;
  readonly moved: number;
  readonly controls: number;
}

/** run.json's `routes`: one entry per method and route that a routes
 * list of a head system names or a `request` line of a head step names
 * (docs/spec.md "Lists"), so a route no step requested stands beside the
 * ones that were (src/run/route-rows.ts). A request line says which route
 * the program matched, never that a step checked what it answered, so an
 * entry claims requests and nothing more. */
export interface RunRoute {
  /** As the list and the lines name it, uppercase. */
  readonly method: string;
  /** The route's template; `null` for requests the program matched to
   * no route. */
  readonly route: string | null;
  /** Each handler a list named for the route, once, in text order. */
  readonly handlers: readonly string[];
  /** Each environment whose routes list names the route, in the run's
   * order; empty for a route no list that was read names. */
  readonly listed_in: readonly string[];
  /** How many `request` lines of head steps name the method and route,
   * in every environment; 0 for a route no step requested. */
  readonly requests: number;
  /** Each status those lines name, once, ascending. */
  readonly statuses: readonly number[];
  /** Each criterion with a head execution whose steps sent such a
   * request, in the table's row order. */
  readonly criteria: readonly RunRouteCriterion[];
  readonly counts: RunPlaceCounts;
}

export type RunRouteCriterion = RunPlaceCriterion<RunRouteCell>;

/** A head cell of a route's criterion, with the requests its executions'
 * steps sent to the route. */
export interface RunRouteCell extends RunPlaceCell {
  readonly requests: number;
  /** Each status those requests got, once, ascending. */
  readonly statuses: readonly number[];
}

/** run.json's `paths`: one entry per pair of sides whose steps' paths
 * the run compared (src/run/path-view.ts), so a reader about to turn a
 * change on for everyone reads what the program did differently on one
 * side than on the other. Evidence, not a verdict. */
export interface RunPathComparison {
  /** What the two sides differ in: `base`, an environment's base system
   * (side `a`) against its head system under `nuka run --base`; or
   * `condition`, two environments of the run whose declared
   * `conditions` differ in `name` alone, `a` holding the value where it
   * is `false` or not declared (`null`). */
  readonly between:
    | { readonly kind: "base" }
    | { readonly kind: "condition"; readonly name: string; readonly a: boolean | string | null; readonly b: boolean | string | null };
  readonly a: RunPathSide;
  readonly b: RunPathSide;
  /** Why no criterion of the pair was compared, such as a side whose
   * system wrote no execution events; `null` when they were. */
  readonly unread: string | null;
  /** The criteria by `result`, and those not compared. */
  readonly counts: {
    readonly changed: number;
    readonly open: number;
    readonly same_so_far: number;
    readonly marked_only: number;
    readonly same: number;
    readonly not_compared: number;
  };
  /** Each criterion compared, in the table's row order. */
  readonly criteria: readonly RunPathCriterion[];
  /** Each criterion not compared, with why, in the table's row order. */
  readonly not_compared: readonly { readonly feature: string; readonly line: number; readonly reason: string }[];
}

/** What the change declares it means to do differently (docs/intent.md),
 * read from the intent file at the repository's top, and how each row
 * came out against the base pairs of `paths` (src/run/intent-view.ts). */
export interface RunIntent {
  /** The file at the repository's top, relative to the project. */
  readonly file: string;
  /** The first commit since the base that wrote the file, and whether it
   * is the change's first commit; `null` when only the working tree
   * holds it. */
  readonly declared_in: { readonly commit: string; readonly subject: string; readonly first: boolean } | null;
  /** Each later commit since the base that changed the file, in order. */
  readonly changed_after: readonly { readonly commit: string; readonly subject: string }[];
  /** `true` when the working tree's file differs from the one at HEAD. */
  readonly uncommitted: boolean;
  /** What in the file could not be read, by the file's line. */
  readonly problems: readonly { readonly line: number | null; readonly message: string }[];
  readonly rows: readonly RunIntentRow[];
}

/** One row of the intent, as written, and what it came to. */
export interface RunIntentRow {
  /** Its number among the table's rows, from 1. */
  readonly row: number;
  /** Its line in the file. */
  readonly line: number;
  readonly target: string;
  readonly observation: string;
  readonly before: string;
  readonly after: string;
  /** `as_intended`: each criterion the row reached did what it says.
   * `not_happening`: a criterion it reached did not. `not_reached`: no
   * compared criterion is one its target names. */
  readonly result: "as_intended" | "not_happening" | "not_reached";
  /** The criteria where it happened, and where it was reached and did
   * not, in the table's order. */
  readonly as_intended: readonly { readonly feature: string; readonly line: number }[];
  readonly not_happening: readonly { readonly feature: string; readonly line: number }[];
}

/** One side of a comparison: a system and an environment. */
export interface RunPathSide {
  readonly system: RunSystemName;
  readonly environment: string;
}

/** A criterion whose two sides' executions were compared step by step. */
export interface RunPathCriterion {
  readonly feature: string;
  readonly line: number;
  readonly name: string;
  /** Over every difference not on a table the program marks as
   * bookkeeping or infrastructure: `changed` when a step has a decided
   * difference or ran on one side only, `open` when every difference is
   * one a side's missing lines could still close, `same_so_far` when each
   * of those reads the same on both sides under the same gap words.
   * `marked_only` when every difference is on a marked table, and `same`
   * when there is none. */
  readonly result: "changed" | "open" | "same_so_far" | "marked_only" | "same";
  /** Only for a `changed` criterion of a base pair: what accounts for
   * its difference. `intent`: a row of the change's intent declares each
   * of its differences (`RunIntent`). `criterion_change`: the criterion
   * is new or changed, so a person approves new sentences for it with the
   * change. `null`: neither, so nothing the change declares asked for
   * what it did differently. */
  readonly explained_by?: "intent" | "criterion_change" | null;
  /** The execution each side is read from, its cell's first, with the
   * cell's outcome. */
  readonly a: RunPathExecution;
  readonly b: RunPathExecution;
  /** The steps with a difference, in the scenario's order; absent for a
   * `same` criterion. */
  readonly steps?: readonly RunPathStep[];
}

export interface RunPathExecution {
  readonly scenario_record_id: string;
  readonly outcome: RunCellOutcome;
  /** The line `fail`, `broke`, `stopped`, and `flaky` name. */
  readonly line?: number;
}

/** A step of a compared criterion, aligned by its line in head's feature
 * file. */
export type RunPathStep =
  | {
      readonly line: number | null;
      readonly text: string;
      readonly ran: "both";
      /** Entries whose two counts cannot be equal. */
      readonly changed: readonly RunPathDifference[];
      /** Entries whose counts differ or may, where a side's missing lines
       * could still make them equal. */
      readonly open: readonly RunPathDifference[];
      /** The gaps that leave each side's counts unbounded. */
      readonly gaps: { readonly a: readonly TraceGap[]; readonly b: readonly TraceGap[] };
    }
  /** The step ran on this side only, since the other side's execution
   * stopped before it. What it did is the step's own `path`. */
  | { readonly line: number | null; readonly text: string; readonly ran: "a" | "b" };

/** One entry of a step's path, with the range of its count on each side,
 * and what its table holds when either side's tables list marks it.
 * Against the base, `intent` is the number of the intent row that
 * declares the difference (`RunIntent`). */
export type RunPathDifference = PathKey & { readonly holds?: MarkedHolds; readonly intent?: number; readonly a: CountRange; readonly b: CountRange };

/** A condition the run ran under: an environment from the program in nukadoko.config.ts, or `default`. */
export interface RunEnvironment {
  readonly name: string;
  /** What the environment's version probe answered, `null` without one. */
  readonly target_version: string | null;
  /** The URL of the environment's system (`systems[].url`), `null` without
   * one, so the run names the instance it judged and not only the commit.
   * Absent in a run.json an earlier build wrote. */
  readonly base_url?: string | null;
  /** What the environment declares under `conditions` in
   * the program in nukadoko.config.ts; present only when it declares them. */
  readonly conditions?: Readonly<Record<string, boolean | string>>;
}

/** One command a system ran, in the order it ran. */
export interface RunSystemCommand {
  readonly phase: "build" | "prepare" | "serve" | "lists";
  readonly argv: readonly string[];
}

/** One pass of the run against one program (docs/spec.md "Program"): one
 * per environment of each tree the run builds. What belongs to one
 * service of the program (its commands, its log, its events) is under
 * `services`; what the system holds once (its trace ids, its `{token}`,
 * `setup`) is here. */
export interface RunSystem {
  /** The environment the system ran, the `environment` of its scenarios. */
  readonly name: string;
  /** Which tree the program was built from (`RunSystemName`). */
  readonly tree: RunSystemName;
  /** `true` on a base system whose ref holds no program, so it was
   * built and started from head's. */
  readonly program_from_head?: true;
  /** The service every page and request of a step resolves against, a
   * name in `services`: `main` for a program that writes no
   * `services`. */
  readonly primary: string;
  /** The primary service's URL, the base URL every page and request
   * resolved against. `null` for a system whose primary has neither
   * `serve` nor `url`. */
  readonly url: string | null;
  /** Why the program did not start, or `null` when it did. In a system
   * of more than one service it starts `service <name>: `, and that
   * service's own `error` holds the same reason. */
  readonly error: string | null;
  /** Milliseconds of the phases the whole system runs once, for those that ran. */
  readonly timings: Readonly<Partial<Record<"setup_ms" | "stop_ms", number>>>;
  /** What the system's `setup` gave back, redacted: which test tenant, or
   * whatever else it made, the system's scenarios ran against. Absent for
   * a system whose program declares no `setup`, or whose `setup` gave
   * nothing back. */
  readonly setup_result?: JsonValue;
  /** Every service of the program, in the order the program writes them. */
  readonly services: readonly RunService[];
}

/** One service of a system (docs/spec.md "Services"). */
export interface RunService {
  readonly name: string;
  /** Where its code is: in the tree (`nuka run --base` builds it again
   * from the base's tree), in a checkout outside the repository (the same
   * directory for every tree), or unknown to nukadoko (a service it only
   * reaches at a `url`). */
  readonly code: "tree" | "checkout" | "external";
  /** The directory its commands run in: relative to the tree's root for
   * `tree` (`.` for the root), as the program names it for
   * `checkout`. Absent for `external`. */
  readonly root?: string;
  /** For `checkout` only: the commit its directory had checked out when
   * the system started (`git rev-parse HEAD` there), or `null` when the
   * directory is in no git repository or has no commit yet. A run with
   * `--base` reads it from both systems, which run the same directory. */
  readonly commit?: string | null;
  /** For `checkout` only: whether its repository had an uncommitted
   * change, an untracked file included, when the system started; `null`
   * with `commit`. A dirty checkout fails nothing: the summary says so. */
  readonly dirty?: boolean | null;
  /** Where it answered: the port nukadoko gave `serve`, or its `url`.
   * `null` for a service with neither. */
  readonly url: string | null;
  /** What the service ran: build commands appear in the first system that
   * needed them, since a build runs once per run. */
  readonly commands: readonly RunSystemCommand[];
  /** Milliseconds per phase, for the phases that ran. */
  readonly timings: Readonly<Partial<Record<"build_ms" | "prepare_ms" | "serve_ms" | "lists_ms", number>>>;
  /** Its `program.log`, relative to the run directory, or `null` when it
   * ran no command. */
  readonly log: string | null;
  /** Why this service kept the system from starting, or `null`. */
  readonly error: string | null;
  /** What the service's log held of the steps' requests (docs/spec.md
   * "Trace context and the program's log"). `null` for a service at a
   * `url`, whose log nukadoko does not read. Absent for a service with
   * no URL, a system that did not start, and in a run.json an earlier
   * build wrote. */
  readonly program_log?: RunSystemProgramLog | null;
  /** What the service wrote to the file `{events}` names (docs/spec.md
   * "Execution events"). `null` for a service at a `url`, which
   * nukadoko does not start. Absent for a service that names no
   * `{events}`, one with no URL, a system that did not start, and in a
   * run.json an earlier build wrote. */
  readonly events?: RunSystemEvents | null;
  /** Each list of the service's `lists` the system read (docs/spec.md
   * "Lists"), by kind. Present only for a service of a head system that
   * nukadoko served with an events file, whose program names `lists`. */
  readonly lists?: Readonly<Partial<Record<ListKind, RunSystemList>>>;
}

/** One list a system read: how many entries it holds, or why it was not
 * read, and then nothing of it counts. */
export type RunSystemList = { readonly entries: number; readonly error: null } | { readonly entries: null; readonly error: string };

/** A served service's execution events, counted when the system stopped. */
export interface RunSystemEvents {
  /** The system's copy of the file, every line redacted, relative to the
   * run directory; `null` when the copy could not be written. */
  readonly file: string | null;
  /** Every line the program wrote. */
  readonly lines: number;
  /** The readable lines that carry a trace id of the system, whichever
   * step or hook it belongs to. */
  readonly owned: number;
  /** The owned lines that arrived after their step's record was written:
   * each step's `events-late.<service>.jsonl`. */
  readonly late: number;
  /** The readable lines whose trace is none of the system's. */
  readonly unowned: number;
  /** The lines that are not one readable line of the format. */
  readonly unreadable: number;
  /** Readable lines whose kind the format does not define and that do
   * not start with `x_`, by kind: a misspelled kind, or a later
   * version's. */
  readonly undefined_kinds: Readonly<Record<string, number>>;
}

/** A served service's program log, counted when the system stopped. */
export interface RunSystemProgramLog {
  /** The requests the steps sent to the system with a `traceparent`. */
  readonly stamped: number;
  /** The lines that went into a step's slice. */
  readonly lines: number;
  /** The lines that carry a step's trace id and arrived after its record
   * was written: each step's `program-log-late.<service>.txt`. */
  readonly late: number;
  /** Every line that carries a trace id of the system, whichever step or
   * hook it belongs to. 0 when the program does not tag its lines. */
  readonly tagged: number;
}

/** The order a run's passes ran their scenarios in: the order the targets
 * select, or one a seed shuffled, which `--order shuffled:<seed>` runs
 * again. */
export type RunOrder = { readonly kind: "file" } | { readonly kind: "shuffled"; readonly seed: number };

/** The fields `nuka run` puts beside the envelope's `findings`. */
export type RunFields = {
  readonly run_id: string;
  /** The run directory, relative to the project root with `/`
   * separators, so a script passes it to `nuka report` without knowing
   * the state directory's layout. Absent in a run.json an earlier build
   * wrote. */
  readonly run_dir?: string;
  readonly started_at: string;
  readonly finished_at: string;
  /** The commit and whether the working tree had uncommitted changes when
   * the run started; `null` outside git or before the first commit. */
  readonly commit: {
    readonly sha: string;
    readonly dirty: boolean;
    /** The working tree as one git tree id when the run started, untracked
     * files included and ignored files and the state directory left out
     * (src/run/probe-git.ts), so `nuka verdict` can tell whether the run
     * judged the tree there is now. Absent when git could not give it, and
     * in a run.json an earlier build wrote. */
    readonly working_tree?: string;
  } | null;
  /** Every environment the run ran under, in the order `--env` named
   * them, or without `--env`, the ones that declare conditions in the
   * program's order, or `default` alone when none does. Each
   * selected scenario ran once per environment. */
  readonly environments: readonly RunEnvironment[];
  /** One per system the run started, in the order it started them; empty
   * when the tree has no program. Absent in a run.json an earlier
   * build wrote. */
  readonly systems?: readonly RunSystem[];
  /** `partial` when a `:line` target left out some scenarios of its file,
   * or `--tag` left out a scenario, so the run covers less than the
   * files it names. */
  readonly selection: "full" | "partial";
  /** Under `--tag`: its expressions in the order given, and how many
   * scenarios of the targeted files they left out. Absent without it. */
  readonly tag_selection?: { readonly expressions: readonly string[]; readonly left_out: number };
  /** The order each pass ran its scenarios in (`nuka run --order`).
   * Absent in a run.json an earlier build wrote, which ran in file
   * order. */
  readonly order?: RunOrder;
  /** `true` for a run started with `nuka run --headed`: the browser
   * nukadoko launched had a window, whatever the config's
   * `browser.headless` says. Absent otherwise. */
  readonly headed?: true;
  /** `skipped` for a run started with `--no-check`, so no static finding
   * held it back; `ran` otherwise. Absent in a run.json an earlier build
   * wrote. */
  readonly check?: "ran" | "skipped";
  /** `scenarios`, `passed`, and `failed` count the executions of
   * required cells, and `not_run` the required cells that never ran;
   * `controls` counts the executions of control cells, whatever they
   * ended in, and `controls_not_run` the control cells that never ran.
   * A control is evidence, not a test that gates, so it is counted apart. */
  readonly counts: {
    readonly scenarios: number;
    readonly passed: number;
    readonly failed: number;
    /** Required executions a walk stopped before their last step
     * (`nuka run --step`); 0 outside a walk. Not in `failed`. Absent in a
     * run.json an earlier build wrote. */
    readonly stopped?: number;
    readonly not_run: number;
    readonly controls: number;
    readonly controls_not_run: number;
  };
  /** One entry per scenario execution, in the order they finished. */
  readonly scenarios: readonly RunScenario[];
  /** The verdict table: what each criterion's cells came to, and the
   * verdict the exit code follows. */
  readonly table: RunTable;
  /** Present only when a `flag` line of a head step names a flag: one row
   * per flag and side (`RunFlagRow`). */
  readonly flags?: readonly RunFlagRow[];
  /** Present only when a routes list of a head system was read: one entry
   * per method and route (`RunRoute`). */
  readonly routes?: readonly RunRoute[];
  /** Present only when the run compared the steps' paths of a pair of
   * sides (`RunPathComparison`). */
  readonly paths?: readonly RunPathComparison[];
  /** Present only under `nuka run --base` when the change wrote the
   * intent file (`RunIntent`). */
  readonly intent?: RunIntent;
  /** Present only for a run started with `nuka run --step`: each pause,
   * and how it was answered. Between steps the system and the browser were
   * open to anything, so a reader or a gate tells such a run apart by
   * this field. */
  readonly walk?: RunWalk;
  /** What the run does not show (src/run/run-limits.ts): each gap a
   * green verdict does not cover, restated from the fields above so one
   * list holds them, under a kind a reader counts across runs. Written
   * for a reader of run.json; the summary computes the same list from
   * the other fields and never reads this one. Absent in a run.json an
   * earlier build wrote. */
  readonly limits?: readonly RunLimit[];
};

/** What one entry of run.json's `limits` is about. The kinds, not the
 * wording, are what a reader counts across runs, so a kind is renamed
 * only as a breaking change. */
export type RunLimitKind =
  | "left-out"
  | "check-skipped"
  | "control-not-proving"
  | "no-claim"
  | "judgment"
  | "unmeasured"
  | "after-record"
  | "unrecorded-log"
  | "unrecorded-events";

/** One entry of run.json's `limits`. */
export interface RunLimit {
  readonly kind: RunLimitKind;
  /** The criterion, or the step's line in its feature file, the entry is
   * about; absent for an entry about the whole run or about a system. */
  readonly feature?: string;
  readonly line?: number;
  /** The criterion's name, or the step's text, as its line reads. */
  readonly text?: string;
  /** The environment: the scenario's for a step, the system's for a
   * system. */
  readonly environment?: string;
  /** For an entry about a system: which tree it was built from. */
  readonly system?: RunSystemName;
  /** For an entry about one service of a system of more than one: its
   * name. */
  readonly service?: string;
  /** The step record that holds what the entry is about, relative to the
   * run directory. */
  readonly record?: string;
  /** What is not shown, in one sentence of Markdown, with the program's
   * and the step's own words in code spans. */
  readonly detail: string;
  /** A command that closes the gap, given only when one is known to. */
  readonly do?: string;
  /** An edit that closes the gap, when no command does. */
  readonly fix?: string;
}

/** One open page as a walk's pause saw it, after its step ended. */
export interface PageView {
  /** The `pageAs(name)` context the page belongs to; `null` for the
   * default context. */
  readonly as: string | null;
  /** The page's place among its context's pages, from 1. */
  readonly page: number;
  /** Redacted, as the title and the ARIA snapshot are. */
  readonly url: string;
  /** `null` when the page did not give it in time. */
  readonly title: string | null;
  /** A viewport screenshot and an ARIA snapshot, relative to the run
   * directory; `null` when that capture failed or ran out of time. */
  readonly screenshot: string | null;
  readonly aria: string | null;
}

/** One pause of a walk: the step it came after, and its answer. */
export interface RunWalkPause {
  /** The step the run paused after, counted from 1 in its scenario. */
  readonly pause: number;
  readonly line: number | null;
  readonly step_record_id: string;
  readonly paused_at: string;
  readonly answered_at: string;
  readonly answer: "next" | "stop";
  /** The open pages, looked at after the step's record was written. */
  readonly views: readonly PageView[];
  /** Requests the open pages sent while the run waited at this pause,
   * relative to the run directory; present when they sent any. They are
   * not in the step's own `http.jsonl`. */
  readonly http?: string;
}

/** run.json's `walk`. */
export interface RunWalk {
  readonly pauses: readonly RunWalkPause[];
}

/** run.json as a reader gets it: the envelope every `--json` shares, and
 * the run's own fields. */
export interface RunDocument extends RunFields {
  readonly schema_version: number;
  readonly nukadoko: string;
  readonly command: "run";
  readonly verdict: "passed" | "failed";
  readonly findings: readonly Finding[];
}

/** The counts of `scenarios` and `table`, of head's executions and
 * cells: the base and the old system are the table's to read. An entry
 * without a `role` counts as required. */
export function countScenarios(scenarios: readonly Pick<RunScenario, "status" | "role" | "system">[], table: Pick<RunTable, "rows">): RunFields["counts"] {
  const head = scenarios.filter((scenario) => scenario.system === undefined);
  const required = head.filter((scenario) => scenario.role !== "control");
  const passed = required.filter((scenario) => scenario.status === "passed").length;
  const stopped = required.filter((scenario) => scenario.status === "stopped").length;
  return {
    scenarios: required.length,
    passed,
    failed: required.length - passed - stopped,
    stopped,
    not_run: notRunCells(table, "required"),
    controls: head.length - required.length,
    controls_not_run: notRunCells(table, "control"),
  };
}

function notRunCells(table: Pick<RunTable, "rows">, role: RunTableCell["role"]): number {
  return table.rows.reduce((total, row) => total + row.cells.filter((cell) => cell.system === "head" && cell.role === role && cell.outcome === "not-run").length, 0);
}

export function runResultPath(rootDir: string, stateDir: string, runId: string): string {
  return path.join(runDir(rootDir, stateDir, runId), RUN_RESULT_FILE_NAME);
}

/** The run.json path relative to the project root, as stderr names it. */
export function runResultRelativePath(stateDir: string, runId: string): string {
  return path.join(runRelativeDir(stateDir, runId), RUN_RESULT_FILE_NAME);
}

/** Writes the document text as it is, so the file and `--json` stdout are
 * the same bytes. */
export function writeRunResult(rootDir: string, stateDir: string, runId: string, text: string): void {
  const filePath = runResultPath(rootDir, stateDir, runId);
  mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  try {
    renameSync(temporary, filePath);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

/** The document at `filePath` when it reads as a run.json: an object for
 * `nuka run` with a verdict, a parsable `started_at`, and a `scenarios`
 * list. `null` for anything else, so a damaged file never dates a run. */
export function readRunResult(filePath: string): RunDocument | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
    if (parsed === null || typeof parsed !== "object") return null;
    const document = parsed as Record<string, unknown>;
    if (document.command !== "run") return null;
    if (document.verdict !== "passed" && document.verdict !== "failed") return null;
    if (typeof document.run_id !== "string" || typeof document.started_at !== "string") return null;
    if (Number.isNaN(Date.parse(document.started_at)) || !Array.isArray(document.scenarios)) return null;
    return parsed as RunDocument;
  } catch {
    return null;
  }
}

/** Every run that ended, read from its run.json, in no particular order. */
export function readEndedRuns(rootDir: string, stateDir: string): RunDocument[] {
  const runsDir = path.join(rootDir, runsRelativeDir(stateDir));
  let ids: string[];
  try {
    ids = readdirSync(runsDir).sort();
  } catch {
    return [];
  }
  return ids.flatMap((id) => {
    const document = readRunResult(path.join(runsDir, id, RUN_RESULT_FILE_NAME));
    return document === null || document.run_id !== id ? [] : [document];
  });
}
